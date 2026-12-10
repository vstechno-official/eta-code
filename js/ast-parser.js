/* ============================================================
   ast-parser.js — the brain of EtaWeb v2
   A single JSON tree is the source of truth. The canvas and the
   text editor are both just *views* that subscribe to it.
   ============================================================ */

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr']);
const TEXT_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'button', 'a', 'span', 'li', 'label', 'strong', 'em', 'code', 'small', 'blockquote']);
const CONTAINER_TAGS = new Set(['body', 'div', 'section', 'header', 'footer', 'nav', 'main', 'article', 'aside', 'form', 'ul', 'ol']);

class ASTNode {
    constructor(tag, id = null) {
        this.tag = tag;
        this.id = id; // ids get assigned by renumber() on every notify
        this.classes = [];
        this.styles = {};   // kebab-case css props, e.g. { 'flex-direction': 'row' }
        this.attrs = {};    // href, src, alt, placeholder, type, target...
        this.text = '';
        this.children = [];
    }

    // revive a plain JSON object back into a node tree
    static from(json) {
        const node = new ASTNode(json.tag, json.id || null);
        node.classes = Array.isArray(json.classes) ? json.classes.slice() : [];
        node.styles = (json.styles && typeof json.styles === 'object') ? { ...json.styles } : {};
        node.attrs = (json.attrs && typeof json.attrs === 'object') ? { ...json.attrs } : {};
        node.text = typeof json.text === 'string' ? json.text : '';
        node.children = (Array.isArray(json.children) ? json.children : []).map(child => ASTNode.from(child));
        return node;
    }

    isContainer() {
        return this.children.length > 0;
    }
}

class VirtualDOM {
    constructor() {
        // the root IS the <body> of the generated page. semantic from line one.
        this.root = new ASTNode('body', 'eta-root');
        this.title = 'EtaWeb — Page';
        this.subscribers = [];
        this.lastUpdateSource = null;
    }

    /* ---------- pub/sub ---------- */

    subscribe(fn) {
        this.subscribers.push(fn);
    }

    // every mutation funnels through here. `source` tells views who spoke,
    // so nobody re-renders the thing that just caused the change.
    notify(source = 'unknown') {
        this.lastUpdateSource = source;
        this.renumber();
        this.subscribers.forEach(fn => fn(this.root, this.lastUpdateSource));
    }

    /* ---------- tree walking ---------- */

    findNode(node = this.root, id = null) {
        if (typeof node === 'string' && id === null) return this.findNode(this.root, node);
        if (node.id === id) return node;
        for (const child of node.children) {
            const found = this.findNode(child, id);
            if (found) return found;
        }
        return null;
    }

    findParentOf(id, node = this.root) {
        for (const child of node.children) {
            if (child.id === id) return node;
            const found = this.findParentOf(id, child);
            if (found) return found;
        }
        return null;
    }

    contains(ancestor, node) {
        if (ancestor === node) return true;
        for (const child of ancestor.children) {
            if (this.contains(child, node)) return true;
        }
        return false;
    }

    // deterministic ids: root is eta-root, then eta-1..N in DFS order.
    // renumbering mutates nodes in place so object references stay valid.
    renumber(node = this.root, counter = { i: 0 }) {
        node.id = (node === this.root) ? 'eta-root' : 'eta-' + (++counter.i);
        node.children.forEach(child => this.renumber(child, counter));
    }

    /* ---------- mutations (called by canvas / inspector / layers) ---------- */

    insertNode(node, parentId, index = Infinity) {
        const parent = this.findNode(parentId);
        if (!parent) return null;
        index = Math.max(0, Math.min(index, parent.children.length));
        parent.children.splice(index, 0, node);
        return node;
    }

    moveNode(id, parentId, index = Infinity) {
        const node = this.findNode(id);
        const parent = this.findNode(parentId);
        if (!node || !parent) return false;
        // never drop a node into itself or its own subtree
        if (node === parent || this.contains(node, parent)) return false;

        const oldParent = this.findParentOf(id);
        const oldIndex = oldParent.children.indexOf(node);
        oldParent.children.splice(oldIndex, 1);

        index = Math.max(0, Math.min(index, parent.children.length));
        // same-parent move: removing the node shifted everything left by one
        if (oldParent === parent && oldIndex < index) index -= 1;
        parent.children.splice(index, 0, node);
        return true;
    }

    moveWithinParent(id, delta) {
        const parent = this.findParentOf(id);
        if (!parent) return false;
        const index = parent.children.findIndex(c => c.id === id);
        const target = index + delta;
        if (target < 0 || target >= parent.children.length) return false;
        const [node] = parent.children.splice(index, 1);
        parent.children.splice(target, 0, node);
        return true;
    }

    deleteNode(id) {
        const parent = this.findParentOf(id);
        if (!parent) return false;
        const index = parent.children.findIndex(c => c.id === id);
        if (index === -1) return false;
        parent.children.splice(index, 1);
        return true;
    }

    duplicateNode(id) {
        const node = this.findNode(id);
        const parent = this.findParentOf(id);
        if (!node || !parent) return null;
        const clone = ASTNode.from(JSON.parse(JSON.stringify(this.stripIds(node))));
        const index = parent.children.indexOf(node);
        parent.children.splice(index + 1, 0, clone);
        return clone;
    }

    // clone helper: strip ids so renumber() hands out fresh ones
    stripIds(node) {
        const copy = { tag: node.tag, classes: node.classes, styles: node.styles, attrs: node.attrs, text: node.text, children: [] };
        copy.children = node.children.map(c => this.stripIds(c));
        return copy;
    }

    setText(id, text) {
        const node = this.findNode(id);
        if (node) node.text = text;
        return node;
    }

    setStyle(id, prop, value) {
        const node = this.findNode(id);
        if (!node) return null;
        prop = String(prop).trim().toLowerCase();
        if (!prop) return node;
        if (value === '' || value === null || value === undefined) {
            delete node.styles[prop];
        } else {
            node.styles[prop] = String(value).trim();
        }
        return node;
    }

    setAttr(id, name, value) {
        const node = this.findNode(id);
        if (!node) return null;
        name = String(name).trim().toLowerCase();
        if (value === '' || value === null || value === undefined) {
            delete node.attrs[name];
        } else {
            node.attrs[name] = String(value);
        }
        return node;
    }

    setClasses(id, classStr) {
        const node = this.findNode(id);
        if (!node) return null;
        node.classes = String(classStr || '')
            .split(/\s+/)
            .map(c => c.trim())
            .filter(c => c && !c.startsWith('eta-'));
        return node;
    }

    setTag(id, newTag) {
        const node = this.findNode(id);
        if (!node || node.tag === 'body') return false;
        const clean = String(newTag || '').trim().toLowerCase();
        if (!/^[a-z][a-z0-9-]*$/.test(clean) || clean === 'body') return false;
        if (VOID_TAGS.has(clean) && node.children.length > 0) return false;
        node.tag = clean;
        if (VOID_TAGS.has(clean)) node.text = '';
        return true;
    }

    getPathTo(id, node = this.root, trail = []) {
        const next = trail.concat(node);
        if (node.id === id) return next;
        for (const child of node.children) {
            const found = this.getPathTo(id, child, next);
            if (found.length) return found;
        }
        return [];
    }

    countNodes(node = this.root) {
        let count = 1;
        for (const child of node.children) count += this.countNodes(child);
        return count;
    }

    /* ---------- serialization (share links + autosave) ---------- */

    serialize() {
        return JSON.stringify({ v: 2, title: this.title, root: this.root });
    }

    deserialize(json) {
        try {
            const data = typeof json === 'string' ? JSON.parse(json) : json;
            if (!data || !data.root || !data.root.tag) return false;
            this.root = ASTNode.from(data.root);
            this.title = data.title || 'EtaWeb — Page';
            return true;
        } catch (e) {
            console.warn('deserialize failed', e);
            return false;
        }
    }

    /* ============================================================
       AST  ->  HTML document string (what the code editor shows)
       Styles are NOT inlined. They compile into clean id-scoped
       CSS rules in a single <style> block, so the generated page
       reads like something a human would actually write.
       ============================================================ */

    stringifyDocument() {
        // ids are always fresh and DFS-ordered before we compile
        this.renumber();
        const css = this.compileCss();
        const body = this.root.children.map(child => this.stringifyNode(child, 1)).join('').replace(/\n$/, '');

        return [
            '<!DOCTYPE html>',
            '<html lang="en">',
            '<head>',
            '  <meta charset="UTF-8">',
            '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
            `  <title>${escapeHtml(this.title)}</title>`,
            '  <style>',
            css,
            '  </style>',
            '</head>',
            '<body id="eta-root">',
            body || '',
            '</body>',
            '</html>',
            ''
        ].join('\n');
    }

    stringifyNode(node, indent) {
        const pad = '  '.repeat(indent);
        let html = pad + '<' + node.tag;
        html += ` id="${node.id}"`;
        if (node.classes.length > 0) html += ` class="${escapeHtml(node.classes.join(' '))}"`;
        for (const [name, value] of Object.entries(node.attrs)) {
            html += ` ${name}="${escapeHtml(value)}"`;
        }

        if (VOID_TAGS.has(node.tag)) {
            return html + '>\n';
        }

        if (node.text) {
            // leaf with text stays on one line, like a human would write it
            return html + '>' + escapeHtml(node.text) + `</${node.tag}>\n`;
        }

        if (node.children.length === 0) {
            return html + `></${node.tag}>\n`;
        }

        html += '>\n';
        for (const child of node.children) {
            html += this.stringifyNode(child, indent + 1);
        }
        return html + pad + `</${node.tag}>\n`;
    }

    _buildCssRules(indent = 0) {
        const pad = '  '.repeat(indent);
        const rules = [];
        const rootEntries = Object.entries(this.root.styles);
        if (rootEntries.length > 0) rules.push({ selector: '#eta-root', entries: rootEntries });

        const walk = (node) => {
            if (node !== this.root) {
                const entries = Object.entries(node.styles);
                if (entries.length > 0) rules.push({ selector: `#${node.id}`, entries });
            }
            node.children.forEach(walk);
        };
        walk(this.root);

        if (rules.length === 0) {
            return `${pad}/* no styles yet — select a node and edit it in the inspector */`;
        }

        return rules.map(rule =>
            `${pad}${rule.selector} {\n` +
            rule.entries.map(([k, v]) => `${pad}  ${k}: ${v};`).join('\n') +
            `\n${pad}}`
        ).join('\n\n');
    }

    compileCss() { return this._buildCssRules(2); }

    compileCssFull() {
        this.renumber();
        return this._buildCssRules(0);
    }

    compileJsx(componentName = 'EtaPage') {
        this.renumber();
        const safeName = /^[A-Z][A-Za-z0-9_]*$/.test(componentName) ? componentName : 'EtaPage';
        const jsxBody = this._stringifyJsxNode(this.root, 2, true).replace(/\n$/, '');
        return [
            `export default function ${safeName}() {`,
            '  return (',
            jsxBody,
            '  );',
            '}',
            ''
        ].join('\n');
    }

    _stringifyJsxNode(node, indent, isRoot = false) {
        const pad = '  '.repeat(indent);
        const tag = isRoot ? 'div' : node.tag;
        const props = [`id="${node.id}"`];

        if (node.classes.length > 0) {
            props.push(`className="${escapeHtml(node.classes.join(' '))}"`);
        }

        const attrMap = {
            for: 'htmlFor',
            tabindex: 'tabIndex',
            readonly: 'readOnly',
            maxlength: 'maxLength'
        };
        for (const [name, value] of Object.entries(node.attrs)) {
            if (name === 'class') continue;
            const jsxName = attrMap[name] || name;
            props.push(`${jsxName}="${escapeHtml(value)}"`);
        }

        const styleEntries = Object.entries(node.styles || {});
        if (styleEntries.length > 0) {
            const styleStr = styleEntries.map(([k, v]) => {
                const key = k.startsWith('--')
                    ? JSON.stringify(k)
                    : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
                return `${key}: ${JSON.stringify(v)}`;
            }).join(', ');
            props.push(`style={{ ${styleStr} }}`);
        }

        const open = `${pad}<${tag} ${props.join(' ')}`;

        if (VOID_TAGS.has(tag)) {
            return `${open} />\n`;
        }

        if (node.text) {
            return `${open}>${escapeJsxText(node.text)}</${tag}>\n`;
        }

        if (node.children.length === 0) {
            return `${open} />\n`;
        }

        let out = `${open}>\n`;
        for (const child of node.children) {
            out += this._stringifyJsxNode(child, indent + 1, false);
        }
        return out + `${pad}</${tag}>\n`;
    }

    /* ============================================================
       HTML document string  ->  AST   (the code -> canvas direction)
       Uses DOMParser, so no regex soup and no script execution.
       ============================================================ */

    updateFromCode(html) {
        try {
            const doc = new DOMParser().parseFromString(html, 'text/html');

            const styleEl = doc.querySelector('style');
            const rules = parseCssRules(styleEl ? styleEl.textContent : '');
            const parsedTitle = doc.querySelector('title');

            // elements living in body, minus editor plumbing the user may have kept
            const bodyEls = Array.from(doc.body.children).filter(el =>
                !['STYLE', 'SCRIPT', 'TEMPLATE', 'LINK', 'META'].includes(el.tagName)
            );

            if (bodyEls.length === 0) {
                return { ok: false, error: 'No elements found in <body>.' };
            }

            const newRoot = new ASTNode('body', 'eta-root');
            // stylesheet rules + inline styles written on <body> itself belong to the root
            newRoot.styles = {
                ...(rules['eta-root'] || {}),
                ...parseInlineStyle(doc.body.getAttribute('style'))
            };
            const bodyClass = doc.body.getAttribute('class');
            if (bodyClass) newRoot.classes = bodyClass.split(/\s+/).filter(Boolean);

            if (bodyEls.length === 1) {
                newRoot.children.push(domToAST(bodyEls[0], rules));
            } else {
                // several top-level elements? wrap them, that is what body is for
                bodyEls.forEach(el => newRoot.children.push(domToAST(el, rules)));
            }

            this.root = newRoot;
            if (parsedTitle && parsedTitle.textContent.trim()) this.title = parsedTitle.textContent.trim();
            this.notify('code');
            return { ok: true };
        } catch (e) {
            return { ok: false, error: e.message || 'Parse failed.' };
        }
    }

    updateFromCss(cssText) {
        try {
            const rules = parseCssRules(cssText);
            const apply = (node) => {
                node.styles = rules[node.id] ? { ...rules[node.id] } : {};
                for (const child of node.children) apply(child);
            };
            apply(this.root);
            this.notify('code');
            return { ok: true };
        } catch (e) {
            return { ok: false, error: e.message || 'CSS parse failed.' };
        }
    }
}

/* ---------- parsing helpers ---------- */

// rules["eta-3"] = { 'flex-direction': 'row', ... }
function parseCssRules(cssText) {
    const rules = {};
    if (!cssText) return rules;
    const cleaned = String(cssText).replace(/\/\*[\s\S]*?\*\//g, '');
    const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
    let match;
    while ((match = ruleRe.exec(cleaned)) !== null) {
        const selectors = match[1].split(',');
        const body = match[2];
        for (let selector of selectors) {
            selector = selector.trim();
            let key = null;
            if (/^#[\w-]+$/.test(selector)) key = selector.slice(1);
            else if (selector === 'body') key = 'eta-root';
            if (!key) continue;

            const styles = {};
            body.split(';').forEach(decl => {
                const idx = decl.indexOf(':');
                if (idx === -1) return;
                const prop = decl.slice(0, idx).trim().toLowerCase();
                const value = decl.slice(idx + 1).trim();
                if (prop && value) styles[prop] = value;
            });
            rules[key] = { ...(rules[key] || {}), ...styles };
        }
    }
    return rules;
}

function parseInlineStyle(styleText) {
    const styles = {};
    if (!styleText) return styles;
    styleText.split(';').forEach(decl => {
        const idx = decl.indexOf(':');
        if (idx === -1) return;
        const prop = decl.slice(0, idx).trim().toLowerCase();
        const value = decl.slice(idx + 1).trim();
        if (prop && value) styles[prop] = value;
    });
    return styles;
}

function domToAST(el, rules = {}) {
    const tag = el.tagName.toLowerCase();
    const idAttr = el.getAttribute('id');
    const node = new ASTNode(tag, idAttr || null);

    const classAttr = el.getAttribute('class');
    if (classAttr) node.classes = classAttr.split(/\s+/).filter(Boolean);

    // stylesheet rules first, inline styles win on top of them
    node.styles = { ...(rules[idAttr] || {}), ...parseInlineStyle(el.getAttribute('style')) };

    for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name === 'id' || name === 'class' || name === 'style') continue;
        if (name.startsWith('on')) continue; // no inline handlers in my canvas, sorry
        const value = attr.value;
        if (value.trim().toLowerCase().startsWith('javascript:')) continue;
        node.attrs[name] = value;
    }

    // text only belongs to leaf nodes — keeps the tree deterministic
    const hasElementChild = Array.from(el.childNodes).some(n => n.nodeType === Node.ELEMENT_NODE);
    if (!hasElementChild) {
        const text = el.textContent.trim();
        if (text) node.text = text;
    }

    Array.from(el.children).forEach(child => node.children.push(domToAST(child, rules)));
    return node;
}

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function escapeJsxText(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\{/g, '&#123;')
        .replace(/\}/g, '&#125;');
}
