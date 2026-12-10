/* ============================================================
   canvas.js — the visual editor surface
   1. Renders the AST into a live, hoverable, draggable DOM.
   2. The BoundingBox module: translates raw X/Y drops into
      relative flex rows/columns inside the AST. Coordinates are
      never saved — spatial relationships are *inferred*.
   ============================================================ */

/* ---------- component presets (palette -> ASTNode) ---------- */

function makeNode(kind) {
    let node;
    switch (kind) {
        case 'row':
            node = new ASTNode('div');
            node.styles = { display: 'flex', 'flex-direction': 'row', gap: '12px', padding: '12px' };
            break;
        case 'column':
            node = new ASTNode('div');
            node.styles = { display: 'flex', 'flex-direction': 'column', gap: '12px', padding: '12px' };
            break;
        case 'grid':
            node = new ASTNode('div');
            node.styles = { display: 'grid', 'grid-template-columns': 'repeat(2, 1fr)', gap: '16px', padding: '12px' };
            break;
        case 'header': {
            node = new ASTNode('header');
            node.styles = {
                display: 'flex', 'flex-direction': 'row', 'justify-content': 'space-between',
                'align-items': 'center', padding: '16px 24px', background: '#222222', gap: '16px'
            };
            const brand = new ASTNode('span');
            brand.text = 'Brand';
            brand.styles = { 'font-weight': '700', 'font-size': '16px' };
            const nav = new ASTNode('nav');
            nav.styles = { display: 'flex', 'flex-direction': 'row', gap: '16px', 'align-items': 'center' };
            ['Home', 'About'].forEach(label => {
                const link = new ASTNode('a');
                link.text = label;
                link.attrs.href = '#';
                link.styles = defaultStylesFor('a');
                nav.children.push(link);
            });
            node.children.push(brand, nav);
            break;
        }
        case 'footer': {
            node = new ASTNode('footer');
            node.styles = {
                display: 'flex', 'flex-direction': 'row', 'justify-content': 'center',
                padding: '20px', color: '#9a9a9a', 'border-top': '1px solid #3a3a3a'
            };
            const copy = new ASTNode('p');
            copy.text = 'Built with EtaWeb';
            copy.styles = { margin: '0', color: '#9a9a9a' };
            node.children.push(copy);
            break;
        }
        case 'nav': {
            node = new ASTNode('nav');
            node.styles = { display: 'flex', 'flex-direction': 'row', gap: '16px', 'align-items': 'center' };
            ['Home', 'Work', 'Contact'].forEach(label => {
                const link = new ASTNode('a');
                link.text = label;
                link.attrs.href = '#';
                link.styles = defaultStylesFor('a');
                node.children.push(link);
            });
            break;
        }
        case 'card': {
            node = new ASTNode('div');
            node.styles = {
                display: 'flex', 'flex-direction': 'column', gap: '8px',
                padding: '20px', background: '#222222', border: '1px solid #3a3a3a'
            };
            const h3 = new ASTNode('h3');
            h3.text = 'Card title';
            h3.styles = { margin: '0', color: '#60a5fa' };
            const body = new ASTNode('p');
            body.text = 'Short description goes here.';
            body.styles = defaultStylesFor('p');
            node.children.push(h3, body);
            break;
        }
        case 'badge':
            node = new ASTNode('span');
            node.text = 'Badge';
            node.styles = { display: 'inline-block', padding: '3px 8px', background: '#1e3a5f', color: '#60a5fa', 'font-size': '12px' };
            break;
        case 'hr':
            node = new ASTNode('hr');
            node.styles = { border: 'none', 'border-top': '1px solid #3a3a3a', width: '100%', margin: '8px 0' };
            break;
        case 'list':
            node = new ASTNode('ul');
            node.styles = { display: 'flex', 'flex-direction': 'column', gap: '8px', padding: '8px 8px 8px 24px', margin: '0' };
            for (let i = 0; i < 3; i++) {
                const li = new ASTNode('li');
                li.text = 'List item';
                node.children.push(li);
            }
            break;
        case 'section':
            node = new ASTNode('section');
            node.styles = { display: 'flex', 'flex-direction': 'column', gap: '12px', padding: '24px' };
            break;
        default:
            node = new ASTNode(kind);
            node.styles = defaultStylesFor(kind);
    }
    return node;
}

function defaultStylesFor(tag) {
    const map = {
        button: { padding: '10px 18px', background: '#3b82f6', color: '#ffffff', border: 'none', 'border-radius': '0', cursor: 'pointer', 'font-size': '15px' },
        input: { padding: '10px', border: '1px solid #3b82f6', 'border-radius': '0', background: '#181818', color: '#f0f0f0', 'font-size': '15px' },
        textarea: { padding: '10px', border: '1px solid #3b82f6', 'border-radius': '0', background: '#181818', color: '#f0f0f0', 'font-size': '15px', 'min-height': '80px' },
        img: { 'max-width': '100%', 'border-radius': '0', width: '320px', height: '180px' },
        h1: { margin: '0', 'font-size': '32px' },
        h2: { margin: '0', 'font-size': '24px' },
        h3: { margin: '0', 'font-size': '18px' },
        p: { margin: '0', 'line-height': '1.6', color: '#aaaaaa' },
        a: { color: '#3b82f6', 'text-decoration': 'none' },
        div: { padding: '12px' },
        section: { padding: '24px' },
        header: { padding: '16px 24px', background: '#222222' },
        footer: { padding: '20px', color: '#9a9a9a', 'border-top': '1px solid #3a3a3a' },
        nav: { display: 'flex', 'flex-direction': 'row', gap: '16px' },
        hr: { border: 'none', 'border-top': '1px solid #3a3a3a', width: '100%', margin: '8px 0' }
    };
    return { ...(map[tag] || {}) };
}

function placeholderText(tag) {
    const map = {
        h1: 'Heading', h2: 'Subheading', h3: 'Subheading', h4: 'Heading 4', p: 'Paragraph text',
        button: 'Button', a: 'Link', div: 'Container', section: 'Section',
        header: 'Header', footer: 'Footer', nav: 'Nav', article: 'Article', main: 'Main',
        span: 'Text', li: 'List item', label: 'Label', strong: 'Bold text', em: 'Italic text',
        code: 'code', blockquote: 'Quote'
    };
    return map[tag] || '';
}

/* ---------- the IMG placeholder (tiny inline plum svg) ---------- */
const IMG_PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180">
       <rect width="100%" height="100%" fill="#222222"/>
       <path d="M60 122 L104 78 L134 108 L162 84 L204 122 Z" fill="#3b82f6"/>
       <circle cx="176" cy="76" r="12" fill="#0ea5e9"/>
       <text x="160" y="148" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#888888">image</text>
     </svg>`
);

/* ============================================================
   BoundingBox — the deterministic drop resolver.
   Given a raw drop point it answers: which container? which index?
   The answer is always relative (parent + order), never absolute.
   ============================================================ */
const BoundingBox = {
    // returns { parentEl, parentId, index, axis } or null
    resolve(canvasEl, x, y, excludeId) {
        const excludeEl = excludeId ? canvasEl.querySelector(`[data-id="${excludeId}"]`) : null;

        // 1. hit test: deepest node whose rect contains the point,
        //    skipping the dragged subtree (you cannot drop into yourself)
        //    include the root wrapper as a valid drop target
        const allEls = Array.from(canvasEl.querySelectorAll('.eta-node, .eta-root-node'));
        const hits = allEls.filter(el => {
            if (excludeEl && (excludeEl === el || excludeEl.contains(el))) return false;
            const r = el.getBoundingClientRect();
            return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        });
        if (hits.length === 0) return null;

        const depthOf = (el) => { let d = 0, n = el; while (n && n !== canvasEl) { d++; n = n.parentElement; } return d; };
        hits.sort((a, b) => depthOf(b) - depthOf(a));
        const hitEl = hits[0];

        // 2. which container receives the drop? if we hit a leaf, its parent does
        const hitId = hitEl.dataset.id;
        const hitNode = App.vdom.findNode(hitId);
        if (!hitNode) return null;

        let parentNode, parentEl;
        if (hitNode.tag === 'body' || hitNode.children.length > 0 || CONTAINER_TAGS.has(hitNode.tag)) {
            parentNode = hitNode;
            parentEl = hitEl;
        } else {
            parentNode = App.vdom.findParentOf(hitId);
            parentEl = hitEl.parentElement;
        }

        // never drop into a leaf input/img/textarea: treat as sibling of it
        if (['img', 'input', 'textarea', 'br', 'hr'].includes(hitNode.tag) && hitNode.children.length === 0) {
            parentNode = App.vdom.findParentOf(hitId);
            parentEl = hitEl.parentElement;
        }
        if (!parentNode || !parentEl) return null;

        // 3. insertion index along the container's inferred main axis
        const childEls = Array.from(parentEl.children).filter(c =>
            c.classList && c.classList.contains('eta-node') && c.dataset.id !== excludeId
        );
        const axis = BoundingBox.inferAxis(childEls.map(c => c.getBoundingClientRect()))
            || (parentNode.styles['flex-direction'])
            || (parentNode.tag === 'body' ? 'column' : 'row');

        const childRects = childEls.map(c => c.getBoundingClientRect());
        let index = childRects.length;
        for (let i = 0; i < childRects.length; i++) {
            const r = childRects[i];
            const center = axis === 'row' ? r.left + r.width / 2 : r.top + r.height / 2;
            const point = axis === 'row' ? x : y;
            if (point < center) { index = i; break; }
        }

        return { parentEl, parentId: parentNode.id, parentNode, index, axis, childEls, childRects };
    },

    // geometric flex inference: if siblings sit side by side -> row,
    // if they stack -> column. ambiguity keeps the current direction.
    inferAxis(rects) {
        if (!rects || rects.length < 2) return null;
        const overlap = (a1, a2, b1, b2) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
        const row = rects.every((r, i) => {
            if (i === 0) return true;
            const p = rects[i - 1];
            return overlap(r.top, r.bottom, p.top, p.bottom) >= 0.5 * Math.min(r.height, p.height, 1);
        });
        const col = rects.every((r, i) => {
            if (i === 0) return true;
            const p = rects[i - 1];
            return overlap(r.left, r.right, p.left, p.right) >= 0.5 * Math.min(r.width, p.width, 1);
        });
        if (row && !col) return 'row';
        if (col && !row) return 'column';
        return null;
    },

    // after a mutation, re-derive the container's flex layout from real rects
    inferFlexFor(parentId) {
        const node = App.vdom.findNode(parentId);
        if (!node || node.styles.display === 'grid') return false;
        const el = Canvas.el.querySelector(`[data-id="${parentId}"]`);
        if (!el) return false;

        const rects = Array.from(el.children)
            .filter(c => c.classList && c.classList.contains('eta-node'))
            .map(c => c.getBoundingClientRect());

        let changed = false;
        const setProp = (prop, value) => {
            if (node.styles[prop] !== value) { node.styles[prop] = value; changed = true; }
        };

        if (rects.length >= 2) {
            const axis = BoundingBox.inferAxis(rects) || node.styles['flex-direction'] || (node.tag === 'body' ? 'column' : 'row');
            setProp('display', 'flex');
            setProp('flex-direction', axis);
            if (!node.styles['gap']) setProp('gap', '12px');
            if (!node.styles['align-items']) setProp('align-items', 'flex-start');
        } else if (node.tag === 'body') {
            // the root always stacks, even when empty
            setProp('display', 'flex');
            setProp('flex-direction', node.styles['flex-direction'] || 'column');
        }

        return changed;
    }
};

/* ============================================================
   Canvas — rendering + interactions
   ============================================================ */
const Canvas = {
    el: null,
    indicator: null,
    editing: false,
    dragCounter: 0,
    lastDrop: null,
    onSelect: null,   // callback(nodeOrNull)
    onMutate: null,   // callback(historyKey)

    init(callbacks) {
        this.onSelect = callbacks.onSelect || null;
        this.onMutate = callbacks.onMutate || null;
        this.el = document.getElementById('canvas');

        // drop indicator line, absolutely positioned inside the canvas
        this.indicator = document.createElement('div');
        this.indicator.className = 'drop-indicator';
        this.indicator.style.display = 'none';
        this.el.appendChild(this.indicator);

        // one delegated listener set — survives every re-render
        this.el.addEventListener('click', (e) => {
            const nodeEl = e.target.closest('.eta-node');
            if (nodeEl) {
                // clicking an input/textarea/img should not select the editor node
                // but still set the selection so the inspector shows it
                const tag = nodeEl.dataset.tag;
                if (tag === 'input' || tag === 'textarea' || tag === 'img') {
                    this.select(nodeEl.dataset.id);
                    return;
                }
            }
            e.preventDefault();
            this.select(nodeEl ? nodeEl.dataset.id : null);
        });

        this.el.addEventListener('dblclick', (e) => {
            const nodeEl = e.target.closest('.eta-node');
            if (nodeEl) this.startInlineEdit(nodeEl);
        });

        this.el.addEventListener('dragstart', (e) => {
            const nodeEl = e.target.closest('.eta-node');
            if (!nodeEl || this.editing) { e.preventDefault(); return; }
            // inputs / textareas / images are intentionally non-draggable so they remain usable
            if (['input', 'textarea', 'img'].includes(nodeEl.dataset.tag)) { e.preventDefault(); return; }
            e.dataTransfer.setData('text/eta-move', nodeEl.dataset.id);
            e.dataTransfer.setData('text/plain', nodeEl.dataset.id);
            e.dataTransfer.effectAllowed = 'move';
            this.dragCounter = 0;
        });

        this.el.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            this.dragCounter++;
            if (this.dragCounter % 4 !== 1) return; // throttle the hit-testing
            this.showIndicatorFor(e.clientX, e.clientY, e.dataTransfer);
        });

        this.el.addEventListener('dragleave', (e) => {
            if (!this.el.contains(e.relatedTarget)) this.clearIndicator();
        });

        this.el.addEventListener('drop', (e) => {
            e.preventDefault();
            // allow dropping images from the file system / finder
            const files = e.dataTransfer.files;
            if (files.length && files[0].type.startsWith('image/')) {
                this.handleDropImage(files[0], e.clientX, e.clientY);
                this.clearIndicator();
                return;
            }
            const tag = e.dataTransfer.getData('text/eta-tag');
            const moveId = e.dataTransfer.getData('text/eta-move');
            this.clearIndicator();
            if (tag) this.handleDropNew(tag, e.clientX, e.clientY);
            else if (moveId) this.handleDropMove(moveId, e.clientX, e.clientY);
        });

        this.el.addEventListener('dragend', () => this.clearIndicator());
        this.el.addEventListener('scroll', () => App.updateSelectionChrome());
    },

    bind(vdom) {
        this.vdom = vdom;
    },

    /* ---------- rendering ---------- */

    render(root) {
        if (this.editing) return; // never rip the caret out of someone typing
        const scroll = { top: this.el.scrollTop, left: this.el.scrollLeft };
        this.el.replaceChildren(this.build(root, true), this.indicator);
        this.el.scrollTop = scroll.top;
        this.el.scrollLeft = scroll.left;
        this.paintSelection();
    },

    build(node, isRoot = false) {
        const el = document.createElement(node.tag === 'body' ? 'div' : node.tag);
        el.dataset.id = node.id;
        el.dataset.tag = node.tag;
        el.classList.add('eta-node');
        if (isRoot) el.classList.add('eta-root-node');
        // user classes render too, but the eta-* namespace belongs to the editor
        node.classes.filter(c => !c.startsWith('eta-')).forEach(c => el.classList.add(c));
        el.draggable = true;

        // apply styles as author CSS (low specificity) so computed inspector values are real
        for (const [k, v] of Object.entries(node.styles)) {
            el.style.setProperty(k, v);
        }
        if (isRoot) {
            el.style.minHeight = el.style.minHeight || '100%';
        }

        for (const [name, value] of Object.entries(node.attrs)) {
            el.setAttribute(name, value);
        }

        // interactive elements need to stay interactive inside the editor
        if (node.tag === 'input' || node.tag === 'textarea') {
            el.style.pointerEvents = 'auto';
        }
        if (node.tag === 'img') {
            el.style.display = 'block';
            el.style.userSelect = 'none';
            el.draggable = false;
        }

        if (VOID_TAGS.has(node.tag)) {
            if (node.tag === 'img' && !node.attrs.src) {
                el.src = IMG_PLACEHOLDER;
                el.alt = node.attrs.alt || 'image';
            }
            if (node.tag === 'input' && !node.attrs.placeholder) {
                el.placeholder = 'Input';
            }
            return el;
        }

        if (node.text) {
            el.textContent = node.text;
        } else if (node.children.length === 0) {
            el.dataset.ph = placeholderText(node.tag) || ' '; // ghost text via CSS
        }

        node.children.forEach(child => el.appendChild(this.build(child)));
        return el;
    },

    /* ---------- selection ---------- */

    select(id) {
        App.select(id ? App.vdom.findNode(id) : null);
    },

    paintSelection() {
        const id = App.selection ? App.selection.id : null;
        this.el.querySelectorAll('.eta-selected').forEach(el => el.classList.remove('eta-selected'));
        if (id) {
            const el = this.el.querySelector(`[data-id="${id}"]`);
            if (el) el.classList.add('eta-selected');
        }
    },

    /* ---------- drops ---------- */

    commitMutation(key) {
        if (this.onMutate) this.onMutate(key);
    },

    handleDropNew(kind, x, y) {
        const target = BoundingBox.resolve(this.el, x, y, null);
        const parentId = target ? target.parentId : 'eta-root';
        const index = target ? target.index : App.vdom.root.children.length;

        const node = makeNode(kind);
        App.vdom.insertNode(node, parentId, index);
        App.vdom.notify('canvas');       // editor updates + ids assigned
        this.render(App.vdom.root);      // explicit render with fresh ids
        App.select(node);
        this.afterFlex(parentId);
        this.commitMutation('drop');     // commit last, so history includes the inferred flex layout
    },

    handleDropMove(id, x, y) {
        const target = BoundingBox.resolve(this.el, x, y, id);
        if (!target) return;
        const node = App.vdom.findNode(id);
        if (!node) return;

        const oldParent = App.vdom.findParentOf(id);
        const ok = App.vdom.moveNode(id, target.parentId, target.index);
        if (!ok) return;

        App.vdom.notify('canvas');
        this.render(App.vdom.root);
        App.select(node);
        this.afterFlex(oldParent ? oldParent.id : null);
        this.afterFlex(target.parentId);
        this.commitMutation('move:' + id);
    },

    handleDropImage(file, x, y) {
        const reader = new FileReader();
        reader.onload = () => {
            const node = new ASTNode('img');
            node.styles = defaultStylesFor('img');
            node.attrs.src = reader.result;
            node.attrs.alt = file.name || 'image';
            const target = BoundingBox.resolve(this.el, x, y, null);
            const parentId = target ? target.parentId : 'eta-root';
            const index = target ? target.index : App.vdom.root.children.length;
            App.vdom.insertNode(node, parentId, index);
            App.vdom.notify('canvas');
            this.render(App.vdom.root);
            App.select(node);
            this.afterFlex(parentId);
            this.commitMutation('image-drop');
            Toast.show('Image dropped onto canvas');
        };
        reader.readAsDataURL(file);
    },

    afterFlex(parentId) {
        if (!parentId) return;
        if (BoundingBox.inferFlexFor(parentId)) {
            App.vdom.notify('canvas-infer'); // style changed, views re-render
        }
    },

    /* ---------- drop indicator ---------- */

    showIndicatorFor(clientX, clientY, dataTransfer) {
        // for moves the dragged id lives on Canvas (stashed at dragstart);
        // new components exclude nothing
        const target = BoundingBox.resolve(this.el, clientX, clientY, this.draggedId);
        if (!target) { this.clearIndicator(); return; }
        this.lastDrop = { parentId: target.parentId, index: target.index };
        this.drawIndicator(target);
    },

    drawIndicator(target) {
        const canvasRect = this.el.getBoundingClientRect();
        const ind = this.indicator;
        ind.style.display = 'block';

        const toCanvas = (r) => ({
            left: r.left - canvasRect.left + this.el.scrollLeft,
            top: r.top - canvasRect.top + this.el.scrollTop,
            width: r.width,
            height: r.height
        });

        const parentRect = toCanvas(target.parentEl.getBoundingClientRect());
        let pos;

        if (target.index < target.childRects.length) {
            const r = toCanvas(target.childRects[target.index]);
            pos = target.axis === 'row'
                ? { left: r.left - 1, top: parentRect.top, width: 2, height: parentRect.height }
                : { left: parentRect.left, top: r.top - 1, width: parentRect.width, height: 2 };
        } else {
            const last = target.childRects.length ? toCanvas(target.childRects[target.childRects.length - 1]) : null;
            pos = target.axis === 'row'
                ? { left: (last ? last.left + last.width : parentRect.left) + 1, top: parentRect.top, width: 2, height: parentRect.height }
                : { left: parentRect.left, top: (last ? last.top + last.height : parentRect.top) + 1, width: parentRect.width, height: 2 };
        }

        ind.style.left = pos.left + 'px';
        ind.style.top = pos.top + 'px';
        ind.style.width = pos.width + 'px';
        ind.style.height = pos.height + 'px';
        ind.classList.toggle('horizontal', target.axis !== 'row');
    },

    clearIndicator() {
        this.indicator.style.display = 'none';
        this.lastDrop = null;
        this.dragCounter = 0;
    },

    /* ---------- inline text editing (double click) ---------- */

    startInlineEdit(nodeEl) {
        const node = App.vdom.findNode(nodeEl.dataset.id);
        if (!node || node.children.length > 0) return;
        if (VOID_TAGS.has(node.tag) || !TEXT_TAGS.has(node.tag)) {
            App.select(node);
            return;
        }

        this.editing = true;
        nodeEl.draggable = false;
        nodeEl.classList.add('eta-editing');
        nodeEl.setAttribute('contenteditable', 'plaintext-only');
        if (!nodeEl.isContentEditable) nodeEl.setAttribute('contenteditable', 'true');
        nodeEl.focus();

        const range = document.createRange();
        range.selectNodeContents(nodeEl);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);

        nodeEl.addEventListener('keydown', function onKey(e) {
            if (e.key === 'Enter') { e.preventDefault(); this.blur(); }
        });
        nodeEl.addEventListener('blur', () => this.commitInlineEdit(nodeEl, node), { once: true });
    },

    commitInlineEdit(nodeEl, node) {
        nodeEl.removeAttribute('contenteditable');
        nodeEl.classList.remove('eta-editing');
        nodeEl.draggable = true;
        this.editing = false;

        const text = nodeEl.textContent.trim();
        if (text !== node.text) {
            App.vdom.setText(node.id, text);
            this.commitMutation('text:' + node.id);
            App.vdom.notify('canvas-edit');
            App.select(node);
        } else {
            this.render(App.vdom.root);
        }
    },

    startInlineEditById(id) {
        const el = this.el.querySelector(`[data-id="${id}"]`);
        if (el) this.startInlineEdit(el);
    }
};

// stash the dragged id on dragstart so dragover can exclude the right subtree
document.addEventListener('dragstart', (e) => {
    const nodeEl = e.target && e.target.closest ? e.target.closest('.eta-node') : null;
    Canvas.draggedId = nodeEl ? nodeEl.dataset.id : null;
});
document.addEventListener('dragend', () => { Canvas.draggedId = null; Canvas.clearIndicator(); });