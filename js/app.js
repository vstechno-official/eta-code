/* ============================================================
   app.js — bootstraps everything and wires the toolbar.
   Rectangular, human-built design. Crystal UI, Victor Mono code.
   Owns: history (undo/redo), selection, inspector, layers,
   share links, download, preview, autosave, shortcuts, toasts.
   ============================================================ */

const STORAGE_KEY = 'etaweb-v2:project';

/* ---------- toasts ---------- */
const Toast = {
    show(message, kind = 'info') {
        const host = document.getElementById('toasts');
        const el = document.createElement('div');
        el.className = 'toast ' + kind;
        el.textContent = message;
        host.appendChild(el);
        requestAnimationFrame(() => el.classList.add('show'));
        setTimeout(() => {
            el.classList.remove('show');
            setTimeout(() => el.remove(), 300);
        }, 2600);
    }
};

/* ---------- modal ---------- */
const Modal = {
    backdrop: null,
    titleEl: null,
    bodyEl: null,

    init() {
        this.backdrop = document.getElementById('app-modal');
        this.titleEl = document.getElementById('app-modal-title');
        this.bodyEl = document.getElementById('app-modal-body');
        if (!this.backdrop) return;
        const closeBtn = document.getElementById('app-modal-close');
        if (closeBtn) closeBtn.addEventListener('click', () => this.close());
        this.backdrop.addEventListener('click', (e) => {
            if (e.target === this.backdrop) this.close();
        });
    },

    open(title, content) {
        if (!this.backdrop) return;
        this.titleEl.textContent = title;
        this.bodyEl.innerHTML = '';
        if (typeof content === 'string') {
            this.bodyEl.innerHTML = content;
        } else if (content) {
            this.bodyEl.appendChild(content);
        }
        this.backdrop.classList.add('open');
    },

    close() {
        if (!this.backdrop) return;
        this.backdrop.classList.remove('open');
    }
};

/* ---------- history: snapshot AFTER each mutation, capped at 100 ---------- */
const History = {
    stack: [],
    index: -1,
    max: 100,
    lastKey: null,
    lastTime: 0,

    init(snapshot) {
        this.stack = [snapshot];
        this.index = 0;
        this.syncButtons();
    },

    commit(key) {
        const snap = App.vdom.serialize();
        const now = Date.now();
        // coalesce rapid bursts (typing in an inspector field) into one snapshot
        if (key && key === this.lastKey && now - this.lastTime < 1000 && this.index >= 0) {
            this.stack[this.index] = snap;
            this.lastTime = now;
            return;
        }
        this.lastKey = key;
        this.lastTime = now;

        this.stack = this.stack.slice(0, this.index + 1);
        this.stack.push(snap);
        if (this.stack.length > this.max) this.stack.shift();
        this.index = this.stack.length - 1;
        this.syncButtons();
    },

    undo() {
        if (this.index <= 0) return;
        this.index--;
        this.lastKey = null;
        App.loadSnapshot(this.stack[this.index]);
        this.syncButtons();
    },

    redo() {
        if (this.index >= this.stack.length - 1) return;
        this.index++;
        this.lastKey = null;
        App.loadSnapshot(this.stack[this.index]);
        this.syncButtons();
    },

    syncButtons() {
        document.getElementById('btn-undo').disabled = this.index <= 0;
        document.getElementById('btn-redo').disabled = this.index >= this.stack.length - 1;
    }
};

/* ---------- inspector ---------- */
const Inspector = {
    host: null,

    init() {
        this.host = document.getElementById('panel-inspect');
    },

    render(node) {
        this.currentNode = node;
        if (!node) {
            this.host.innerHTML = '<p class="inspector-empty">Nothing selected.<br><br>Click a node on the canvas, or pick one from Layers.</p>';
            return;
        }
        const isRoot = node.tag === 'body';
        const isText = TEXT_TAGS.has(node.tag);
        const f = [];

        // header: tag + actions
        f.push(`<div class="insp-header">
            <span class="insp-tag">&lt;${node.tag}&gt;</span>
            <span class="insp-id">${node.id}</span>
        </div>`);
        f.push('<div class="insp-actions">');
        if (!isRoot) f.push('<button class="mini-btn" data-act="parent">⤴ Select parent</button>');
        f.push('<button class="mini-btn" data-act="duplicate">⧉ Duplicate</button>');
        f.push('<button class="mini-btn danger" data-act="delete">✕ Delete</button>');
        f.push('</div>');

        // identity & content
        if (isRoot) {
            f.push(this.field('Page title', `<input data-root-title value="${escapeAttr(App.vdom.title)}" placeholder="EtaWeb — Page">`));
        } else {
            const tagChoices = ['div', 'section', 'header', 'footer', 'nav', 'main', 'article', 'aside', 'h1', 'h2', 'h3', 'h4', 'p', 'span', 'button', 'a', 'ul', 'ol', 'li', 'label', 'strong', 'em', 'code', 'img', 'input', 'textarea', 'hr'];
            if (!tagChoices.includes(node.tag)) tagChoices.unshift(node.tag);
            const canSwitchTag = !VOID_TAGS.has(node.tag) || node.children.length === 0;
            if (canSwitchTag) {
                f.push(this.field('Tag', `<select data-node-tag>
                    ${tagChoices.filter(t => node.children.length === 0 || !VOID_TAGS.has(t)).map(t =>
                        `<option value="${t}" ${node.tag === t ? 'selected' : ''}>&lt;${t}&gt;</option>`).join('')}
                </select>`));
            }
            f.push(this.field('Classes', `<input data-path="classes" value="${escapeAttr(node.classes.join(' '))}" placeholder="card hero-btn">`));
        }
        if (isText && !isRoot) {
            f.push(this.field('Text', `<input data-path="text" value="${escapeAttr(node.text)}" placeholder="Visible text…">`));
        }
        if (node.tag === 'img') {
            f.push(this.field('Source (src)', `<input data-attr="src" value="${escapeAttr(node.attrs.src || '')}" placeholder="https://… or upload">`));
            f.push('<div class="field"><label>Upload image</label><button class="mini-btn" data-act="upload">📁 Choose file…</button></div>');
            f.push(this.field('Alt text', `<input data-attr="alt" value="${escapeAttr(node.attrs.alt || '')}">`));
        }
        if (node.tag === 'a') {
            f.push(this.field('Href', `<input data-attr="href" value="${escapeAttr(node.attrs.href || '')}" placeholder="https://…">`));
            f.push(this.field('Target', `<select data-attr="target">
                <option value="" ${!node.attrs.target ? 'selected' : ''}>Same tab</option>
                <option value="_blank" ${node.attrs.target === '_blank' ? 'selected' : ''}>New tab</option>
            </select>`));
        }
        if (node.tag === 'input') {
            f.push(this.field('Type', `<select data-attr="type">
                ${['text', 'email', 'password', 'number', 'date', 'checkbox'].map(t =>
                    `<option value="${t}" ${node.attrs.type === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>`));
            f.push(this.field('Placeholder', `<input data-attr="placeholder" value="${escapeAttr(node.attrs.placeholder || '')}">`));
        }

        // layout
        f.push('<h4 class="insp-section">Layout</h4>');
        f.push(this.field('Display', `<select data-style="display">
            <option value="" ${!node.styles['display'] ? 'selected' : ''}>auto</option>
            ${['flex', 'grid', 'block', 'inline-flex'].map(v =>
                `<option value="${v}" ${node.styles['display'] === v ? 'selected' : ''}>${v}</option>`).join('')}
        </select>`));
        f.push(this.field('Direction', `<select data-style="flex-direction">
            <option value="" ${!node.styles['flex-direction'] ? 'selected' : ''}>auto</option>
            <option value="row" ${node.styles['flex-direction'] === 'row' ? 'selected' : ''}>row →</option>
            <option value="column" ${node.styles['flex-direction'] === 'column' ? 'selected' : ''}>column ↓</option>
        </select>`));
        f.push(this.field('Wrap', `<select data-style="flex-wrap">
            <option value="" ${!node.styles['flex-wrap'] ? 'selected' : ''}>auto</option>
            <option value="nowrap" ${node.styles['flex-wrap'] === 'nowrap' ? 'selected' : ''}>nowrap</option>
            <option value="wrap" ${node.styles['flex-wrap'] === 'wrap' ? 'selected' : ''}>wrap</option>
        </select>`));
        f.push(this.field('Justify', `<select data-style="justify-content">
            <option value="" ${!node.styles['justify-content'] ? 'selected' : ''}>auto</option>
            ${['flex-start', 'center', 'flex-end', 'space-between', 'space-around'].map(v =>
                `<option value="${v}" ${node.styles['justify-content'] === v ? 'selected' : ''}>${v}</option>`).join('')}
        </select>`));
        f.push(this.field('Align items', `<select data-style="align-items">
            <option value="" ${!node.styles['align-items'] ? 'selected' : ''}>auto</option>
            ${['flex-start', 'center', 'flex-end', 'stretch'].map(v =>
                `<option value="${v}" ${node.styles['align-items'] === v ? 'selected' : ''}>${v}</option>`).join('')}
        </select>`));
        f.push(this.field('Gap', `<input data-style="gap" value="${escapeAttr(node.styles['gap'] || '')}" placeholder="12px">`));
        f.push(this.field('Grid cols', `<input data-style="grid-template-columns" value="${escapeAttr(node.styles['grid-template-columns'] || '')}" placeholder="repeat(2, 1fr)">`));

        // spacing + size
        f.push('<h4 class="insp-section">Spacing &amp; Size</h4>');
        f.push(this.field('Padding', `<input data-style="padding" value="${escapeAttr(node.styles['padding'] || '')}" placeholder="12px">`));
        f.push(this.field('Margin', `<input data-style="margin" value="${escapeAttr(node.styles['margin'] || '')}" placeholder="0">`));
        f.push(this.field('Width', `<input data-style="width" value="${escapeAttr(node.styles['width'] || '')}" placeholder="auto">`));
        f.push(this.field('Height', `<input data-style="height" value="${escapeAttr(node.styles['height'] || '')}" placeholder="auto">`));

        // paint
        f.push('<h4 class="insp-section">Appearance</h4>');
        f.push(this.colorField('Background', 'background'));
        f.push(this.field('Font family', `<select data-style="font-family">
            <option value="" ${!node.styles['font-family'] ? 'selected' : ''}>inherit</option>
            <option value="'Victor Mono', monospace" ${node.styles['font-family']?.includes('Victor Mono') ? 'selected' : ''}>Victor Mono</option>
            <option value="'Crystal', sans-serif" ${node.styles['font-family']?.includes('Crystal') ? 'selected' : ''}>Crystal</option>
            <option value="system-ui, sans-serif" ${node.styles['font-family']?.includes('system-ui') ? 'selected' : ''}>System UI</option>
            <option value="Georgia, serif" ${node.styles['font-family']?.includes('Georgia') ? 'selected' : ''}>Georgia</option>
        </select>`));
        f.push(this.field('Font weight', `<select data-style="font-weight">
            <option value="" ${!node.styles['font-weight'] ? 'selected' : ''}>auto</option>
            ${['400', '500', '600', '700'].map(v =>
                `<option value="${v}" ${node.styles['font-weight'] === v ? 'selected' : ''}>${v}</option>`).join('')}
        </select>`));
        f.push(this.field('Font size', `<input data-style="font-size" value="${escapeAttr(node.styles['font-size'] || '')}" placeholder="16px">`));
        f.push(this.field('Text align', `<select data-style="text-align">
            <option value="" ${!node.styles['text-align'] ? 'selected' : ''}>auto</option>
            ${['left', 'center', 'right'].map(v =>
                `<option value="${v}" ${node.styles['text-align'] === v ? 'selected' : ''}>${v}</option>`).join('')}
        </select>`));
        f.push(this.colorField('Text color', 'color'));
        f.push(this.field('Border', `<input data-style="border" value="${escapeAttr(node.styles['border'] || '')}" placeholder="1px solid #3a3a3a">`));
        f.push(this.field('Radius', `<input data-style="border-radius" value="${escapeAttr(node.styles['border-radius'] || '')}" placeholder="0">`));
        f.push(this.field('Opacity', `<input data-style="opacity" value="${escapeAttr(node.styles['opacity'] || '')}" placeholder="1">`));

        // custom props
        const handledProps = [
            'display', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap', 'grid-template-columns',
            'padding', 'margin', 'width', 'height',
            'background', 'font-family', 'font-weight', 'font-size', 'text-align', 'color', 'border', 'border-radius', 'opacity'
        ];
        const customEntries = Object.entries(node.styles).filter(([k]) => !handledProps.includes(k));
        f.push('<h4 class="insp-section">Custom CSS</h4>');
        customEntries.forEach(([k, v]) => {
            f.push(`<div class="custom-row">
                <input class="custom-key" value="${escapeAttr(k)}" readonly>
                <input class="custom-val" data-custom="${escapeAttr(k)}" value="${escapeAttr(v)}">
                <button class="mini-btn danger" data-del-style="${escapeAttr(k)}">×</button>
            </div>`);
        });
        f.push(`<div class="custom-row">
            <input class="custom-key" id="new-style-key" placeholder="property">
            <input class="custom-val" id="new-style-val" placeholder="value">
            <button class="mini-btn" data-act="add-style">+</button>
        </div>`);

        this.host.innerHTML = f.join('');

        // wire everything (delegated per render — inspector is small)
        this.host.querySelectorAll('[data-style]').forEach(input => {
            input.addEventListener('input', () => {
                const prop = input.dataset.style;
                App.vdom.setStyle(node.id, prop, input.value);
                if (prop === 'flex-direction' && input.value) App.vdom.setStyle(node.id, 'display', 'flex');
                this.push(node, 'ins:' + node.id + ':' + prop);
                if (['background', 'color'].includes(prop)) {
                    const sibling = this.host.querySelector(`[data-color-style="${prop}"]`);
                    if (sibling && isHex(input.value)) sibling.value = input.value;
                }
            });
        });
        this.host.querySelectorAll('[data-color-style]').forEach(input => {
            input.addEventListener('input', () => {
                const prop = input.dataset.colorStyle;
                App.vdom.setStyle(node.id, prop, input.value);
                const text = this.host.querySelector(`[data-style="${prop}"]`);
                if (text) text.value = input.value;
                this.push(node, 'ins:' + node.id + ':' + prop);
            });
        });
        this.host.querySelectorAll('[data-attr]').forEach(input => {
            input.addEventListener('input', () => {
                App.vdom.setAttr(node.id, input.dataset.attr, input.value);
                this.push(node, 'attr:' + node.id + ':' + input.dataset.attr);
            });
        });
        const titleInput = this.host.querySelector('[data-root-title]');
        if (titleInput) {
            titleInput.addEventListener('input', () => {
                App.vdom.title = titleInput.value || 'EtaWeb — Page';
                this.push(node, 'title');
            });
        }
        const tagSelect = this.host.querySelector('[data-node-tag]');
        if (tagSelect) {
            tagSelect.addEventListener('change', () => {
                if (App.vdom.setTag(node.id, tagSelect.value)) {
                    this.push(node, 'tag:' + node.id);
                    this.render(node);
                }
            });
        }
        const classInput = this.host.querySelector('[data-path="classes"]');
        if (classInput) {
            classInput.addEventListener('input', () => {
                App.vdom.setClasses(node.id, classInput.value);
                this.push(node, 'classes:' + node.id);
            });
        }
        const textInput = this.host.querySelector('[data-path="text"]');
        if (textInput) {
            textInput.addEventListener('input', () => {
                App.vdom.setText(node.id, textInput.value);
                this.push(node, 'text:' + node.id);
            });
        }
        this.host.querySelectorAll('[data-custom]').forEach(input => {
            input.addEventListener('input', () => {
                App.vdom.setStyle(node.id, input.dataset.custom, input.value);
                this.push(node, 'ins:' + node.id + ':' + input.dataset.custom);
            });
        });
        this.host.querySelectorAll('[data-del-style]').forEach(btn => {
            btn.addEventListener('click', () => {
                App.vdom.setStyle(node.id, btn.dataset.delStyle, '');
                this.push(node, 'ins:' + node.id + ':del');
            });
        });
        this.host.querySelectorAll('[data-act]').forEach(btn => {
            btn.addEventListener('click', () => this.action(btn.dataset.act, node));
        });
    },

    push(node, key) {
        History.commit(key);
        App.vdom.notify('inspector');
    },

    action(act, node) {
        switch (act) {
            case 'parent': {
                const parent = App.vdom.findParentOf(node.id);
                if (parent) App.select(parent);
                break;
            }
            case 'duplicate': {
                const clone = App.vdom.duplicateNode(node.id);
                if (clone) {
                    History.commit('dup:' + node.id);
                    App.vdom.notify('canvas-dup');
                    App.select(clone);
                    Toast.show('Duplicated ' + node.tag);
                }
                break;
            }
            case 'delete': {
                if (node.tag === 'body') { Toast.show('The body is eternal.', 'warn'); return; }
                App.vdom.deleteNode(node.id);
                History.commit('del:' + node.id);
                App.select(null);
                App.vdom.notify('canvas-del');
                Toast.show('Deleted ' + node.tag);
                break;
            }
            case 'upload': {
                const fileInput = document.getElementById('file-input');
                fileInput.value = '';
                fileInput.onchange = () => {
                    const file = fileInput.files[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                        App.vdom.setAttr(node.id, 'src', reader.result);
                        this.push(node, 'img:' + node.id);
                        Toast.show('Image embedded as data-URL (still zero server ✨)');
                    };
                    reader.readAsDataURL(file);
                };
                fileInput.click();
                break;
            }
            case 'add-style': {
                const key = document.getElementById('new-style-key');
                const val = document.getElementById('new-style-val');
                if (!key.value.trim()) return;
                App.vdom.setStyle(node.id, key.value.trim(), val.value);
                this.push(node, 'ins:' + node.id + ':add');
                break;
            }
        }
    },

    field(label, inputHtml) {
        return `<div class="field"><label>${label}</label>${inputHtml}</div>`;
    },

    colorField(label, prop) {
        const value = this.currentNode.styles[prop] || '';
        const fallbackHex = prop === 'background' ? '#181818' : '#3b82f6';
        const hex = isHex(value) ? value : fallbackHex;
        return `<div class="field"><label>${label}</label><div class="color-wrap">
            <input type="color" data-color-style="${prop}" value="${escapeAttr(hex)}">
            <input type="text" data-style="${prop}" value="${escapeAttr(value)}" placeholder="${fallbackHex}">
        </div></div>`;
    }
};

function isHex(v) {
    return typeof v === 'string' && /^#([0-9a-fA-F]{3}){1,2}$/.test(v.trim());
}

function escapeAttr(text) {
    return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ---------- layers panel ---------- */
const Layers = {
    host: null,

    init() {
        this.host = document.getElementById('panel-layers');
    },

    render(root) {
        let html = '';
        const walk = (node, depth) => {
            const selected = App.selection && App.selection.id === node.id;
            const isRoot = node.tag === 'body';
            html += `<div class="layer-row ${selected ? 'selected' : ''}" data-id="${node.id}" style="padding-left:${8 + depth * 14}px">
                <span class="layer-tag">&lt;${node.tag}&gt;</span>
                <span class="layer-btns">
                    ${!isRoot ? `<button title="Move up" data-up>↑</button>
                    <button title="Move down" data-down>↓</button>
                    <button title="Delete" data-del class="danger">×</button>` : ''}
                </span>
            </div>`;
            node.children.forEach(c => walk(c, depth + 1));
        };
        walk(root, 0);
        this.host.innerHTML = html || '<p class="inspector-empty">Empty page.</p>';

        this.host.querySelectorAll('.layer-row').forEach(row => {
            row.addEventListener('click', (e) => {
                if (e.target.closest('button')) return;
                App.select(App.vdom.findNode(row.dataset.id));
            });
            const up = row.querySelector('[data-up]');
            const down = row.querySelector('[data-down]');
            const del = row.querySelector('[data-del]');
            if (up) up.addEventListener('click', () => this.mutate(() => App.vdom.moveWithinParent(row.dataset.id, -1), 'layer:' + row.dataset.id));
            if (down) down.addEventListener('click', () => this.mutate(() => App.vdom.moveWithinParent(row.dataset.id, 1), 'layer:' + row.dataset.id));
            if (del) del.addEventListener('click', () => {
                if (App.selection && App.selection.id === row.dataset.id) App.select(null);
                this.mutate(() => App.vdom.deleteNode(row.dataset.id), 'dellayer:' + row.dataset.id);
            });
        });
    },

    mutate(fn, key) {
        if (fn()) {
            History.commit(key);
            App.vdom.notify('layers');
        }
    }
};

/* ---------- the app ---------- */
const App = {
    vdom: null,
    selection: null,
    saveTimer: null,
    view: 'design',
    viewport: 'desktop',

    init() {
        if (this._initialized) return;
        this._initialized = true;

        this.vdom = new VirtualDOM();

        Modal.init();
        Canvas.bind(this.vdom);
        Canvas.init({
            onSelect: (node) => this.select(node),
            onMutate: (key) => History.commit(key)
        });
        Editor.init();
        Editor.bind(this.vdom);
        Inspector.init();
        Layers.init();

        this.vdom.subscribe((root, source) => {
            if (source !== 'canvas') Canvas.render(root);
            if (source !== 'inspector') Inspector.render(this.selection);
            Layers.render(root);
            History.syncButtons();
            this.scheduleSave();
            this.renderBreadcrumb();
            this.updateSelectionChrome();
        });

        this.loadInitial();
        this.vdom.notify('init');
        History.init(this.vdom.serialize());
        this.wirePalette();
        this.wireToolbar();
        this.wireSidebarTabs();
        this.wireViewToggle();
        this.wireViewportToggle();
        this.wireContextToolbar();
        this.wireResizeHandles();
        this.wireCustomModal();
        this.wireShortcuts();
        this.wireBeforeUnload();
    },

    /* ---------- boot state: share link > autosave > demo ---------- */
    loadInitial() {
        const params = new URLSearchParams(location.search);
        const data = params.get('data');
        if (data && this.importData(data)) {
            Toast.show('Shared project loaded from link ✨');
            return;
        }
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && this.vdom.deserialize(saved)) {
            Toast.show('Restored your last session');
            return;
        }
        this.seedDemo();
    },

    /* ---------- selection ---------- */
    select(node) {
        this.selection = node;
        Canvas.paintSelection();
        Inspector.render(node);
        Layers.render(this.vdom.root);
        this.renderBreadcrumb();
        this.updateSelectionChrome();
    },

    renderBreadcrumb() {
        const host = document.getElementById('breadcrumb');
        const countEl = document.getElementById('node-count');
        if (countEl && this.vdom) {
            const total = this.vdom.countNodes();
            countEl.textContent = total === 1 ? '1 node' : `${total} nodes`;
        }
        if (!host || !this.vdom) return;

        const path = this.selection ? this.vdom.getPathTo(this.selection.id) : [this.vdom.root];
        const trail = path.length ? path : [this.vdom.root];
        host.innerHTML = '';
        trail.forEach((node, idx) => {
            if (idx > 0) {
                const sep = document.createElement('span');
                sep.className = 'crumb-sep';
                sep.textContent = '/';
                host.appendChild(sep);
            }
            const btn = document.createElement('button');
            btn.className = 'crumb' + (idx === trail.length - 1 && this.selection ? ' active' : '');
            btn.textContent = node.tag;
            btn.title = `#${node.id}`;
            btn.addEventListener('click', () => this.select(node));
            host.appendChild(btn);
        });
    },

    /* ---------- history ---------- */
    loadSnapshot(json) {
        if (this.vdom.deserialize(json)) {
            // re-resolve selection against the restored tree
            const id = this.selection ? this.selection.id : null;
            this.selection = id ? this.vdom.findNode(id) : null;
            this.vdom.notify('history');
        }
    },

    /* ---------- autosave ---------- */
    scheduleSave() {
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
            try {
                localStorage.setItem(STORAGE_KEY, this.vdom.serialize());
            } catch (e) {
                console.warn('autosave failed (storage full?)', e);
            }
        }, 500);
    },

    /* ---------- toolbar ---------- */
    wireToolbar() {
        document.getElementById('btn-undo').addEventListener('click', () => History.undo());
        document.getElementById('btn-redo').addEventListener('click', () => History.redo());
        document.getElementById('btn-templates').addEventListener('click', () => this.openTemplatesModal());
        document.getElementById('btn-share').addEventListener('click', () => this.share());
        document.getElementById('btn-import').addEventListener('click', () => this.openImportModal());
        document.getElementById('btn-export').addEventListener('click', () => this.openExportModal());
        document.getElementById('btn-preview').addEventListener('click', () => this.previewTab());
        document.getElementById('btn-help').addEventListener('click', () => this.openHelpModal());
        document.getElementById('btn-format').addEventListener('click', () => Editor.format());
        document.getElementById('btn-copy-code').addEventListener('click', () => Editor.copyActive());
        const menuBtn = document.getElementById('btn-menu');
        if (menuBtn) {
            menuBtn.addEventListener('click', () => {
                document.getElementById('sidebar').classList.toggle('open');
            });
        }
        document.getElementById('btn-chrome').addEventListener('click', (e) => {
            document.body.classList.toggle('hide-chrome');
            e.currentTarget.classList.toggle('active');
            Toast.show(document.body.classList.contains('hide-chrome') ? 'Outlines hidden' : 'Outlines visible');
        });
        document.getElementById('btn-reset').addEventListener('click', () => {
            if (!confirm('Start a fresh page? Your current work stays in undo history.')) return;
            localStorage.removeItem(STORAGE_KEY);
            this.vdom.root = new ASTNode('body', 'eta-root');
            this.seedDemo();
            History.commit('reset');
            this.select(null);
            this.vdom.notify('reset');
            Toast.show('Fresh page ready');
        });
        document.getElementById('btn-add-custom').addEventListener('click', () => {
            this.openCustomModal();
        });
    },

    /* ---------- sidebar tabs (components / layers / inspect) ---------- */
    wireSidebarTabs() {
        const tabs = document.querySelectorAll('.side-tab');
        const panels = { components: 'panel-components', layers: 'panel-layers', inspect: 'panel-inspect' };
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                Object.values(panels).forEach(id => document.getElementById(id).classList.remove('active'));
                document.getElementById(panels[tab.dataset.tab]).classList.add('active');
            });
        });
    },

    /* ---------- view toggle: DESIGN / SPLIT / CODE ---------- */
    wireViewToggle() {
        document.getElementById('btn-view-design').addEventListener('click', () => this.setView('design'));
        document.getElementById('btn-view-split').addEventListener('click', () => this.setView('split'));
        document.getElementById('btn-view-code').addEventListener('click', () => this.setView('code'));
    },

    setView(view) {
        this.view = view;
        const workspace = document.getElementById('workspace');
        workspace.classList.toggle('view-code', view === 'code');
        workspace.classList.toggle('view-split', view === 'split');
        workspace.classList.toggle('view-design', view === 'design');
        document.getElementById('btn-view-design').classList.toggle('active', view === 'design');
        document.getElementById('btn-view-split').classList.toggle('active', view === 'split');
        document.getElementById('btn-view-code').classList.toggle('active', view === 'code');
        document.getElementById('design-pane').classList.toggle('active', view === 'design' || view === 'split');
        document.getElementById('code-pane').classList.toggle('active', view === 'code' || view === 'split');
        if (view === 'code' || view === 'split') {
            Editor.updateFromAST();
        }
        this.updateSelectionChrome();
    },

    /* ---------- responsive canvas viewport ---------- */
    wireViewportToggle() {
        document.querySelectorAll('.vp-btn').forEach(btn => {
            btn.addEventListener('click', () => this.setViewport(btn.dataset.viewport));
        });
    },

    setViewport(vp) {
        this.viewport = vp;
        const canvas = document.getElementById('canvas');
        canvas.classList.remove('vp-desktop', 'vp-tablet', 'vp-mobile');
        canvas.classList.add('vp-' + vp);
        document.querySelectorAll('.vp-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.viewport === vp);
        });
        this.updateSelectionChrome();
    },

    /* ---------- context toolbar ---------- */
    wireContextToolbar() {
        const toolbar = document.getElementById('context-toolbar');
        toolbar.addEventListener('click', (e) => {
            const btn = e.target.closest('button');
            if (!btn || !this.selection) return;
            const action = btn.dataset.action;
            const node = this.selection;
            const id = node.id;
            switch (action) {
                case 'edit':
                    if (TEXT_TAGS.has(node.tag) && !node.children.length) Canvas.startInlineEditById(id);
                    else Toast.show('Only leaf text nodes can be edited inline', 'warn');
                    break;
                case 'duplicate':
                    if (node.tag === 'body') return;
                    Inspector.action('duplicate', node);
                    break;
                case 'up':
                    if (this.vdom.moveWithinParent(id, -1)) {
                        History.commit('move:' + id);
                        this.vdom.notify('layers');
                    }
                    break;
                case 'down':
                    if (this.vdom.moveWithinParent(id, 1)) {
                        History.commit('move:' + id);
                        this.vdom.notify('layers');
                    }
                    break;
                case 'delete':
                    Inspector.action('delete', node);
                    break;
            }
        });
    },

    showContextToolbar(rect) {
        const toolbar = document.getElementById('context-toolbar');
        if (!this.selection || this.view === 'code') {
            toolbar.classList.add('hidden');
            return;
        }
        toolbar.classList.remove('hidden');
        const trect = toolbar.getBoundingClientRect();
        let top = rect.top - trect.height - 10;
        if (top < 52) top = rect.bottom + 10;
        let left = rect.left + rect.width / 2 - trect.width / 2;
        const maxLeft = Math.max(8, window.innerWidth - trect.width - 8);
        if (left < 8) left = 8;
        if (left > maxLeft) left = maxLeft;
        toolbar.style.top = top + 'px';
        toolbar.style.left = left + 'px';
    },

    hideContextToolbar() {
        document.getElementById('context-toolbar').classList.add('hidden');
    },

    /* ---------- resize handles ---------- */
    wireResizeHandles() {
        const overlay = document.getElementById('resize-handles');
        const canvas = document.getElementById('canvas');
        let startX, startY, startW, startH, dir, nodeId;

        overlay.addEventListener('pointerdown', (e) => {
            const handle = e.target.closest('.resize-handle');
            if (!handle || !this.selection) return;
            e.preventDefault();
            e.stopPropagation();
            dir = handle.dataset.dir;
            nodeId = this.selection.id;
            const el = canvas.querySelector(`[data-id="${nodeId}"]`);
            if (!el) return;
            const rect = el.getBoundingClientRect();
            startX = e.clientX;
            startY = e.clientY;
            startW = rect.width;
            startH = rect.height;
            overlay.setPointerCapture(e.pointerId);
        });

        overlay.addEventListener('pointermove', (e) => {
            if (!dir) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            let w = startW;
            let h = startH;
            if (dir.includes('e')) w = Math.max(24, startW + dx);
            if (dir.includes('s')) h = Math.max(24, startH + dy);
            if (dir.includes('w')) w = Math.max(24, startW - dx);
            if (dir.includes('n')) h = Math.max(24, startH - dy);
            this.vdom.setStyle(nodeId, 'width', w + 'px');
            this.vdom.setStyle(nodeId, 'height', h + 'px');
            this.vdom.notify('inspector');
            this.updateSelectionChrome();
        });

        overlay.addEventListener('pointerup', (e) => {
            if (!dir) return;
            History.commit('resize:' + nodeId);
            dir = null;
            nodeId = null;
            overlay.releasePointerCapture(e.pointerId);
        });

        overlay.addEventListener('pointercancel', () => { dir = null; nodeId = null; });
    },

    updateSelectionChrome() {
        const overlay = document.getElementById('resize-handles');
        const toolbar = document.getElementById('context-toolbar');
        if (!this.selection || this.view === 'code') {
            overlay.classList.add('hidden');
            toolbar.classList.add('hidden');
            return;
        }
        const canvas = document.getElementById('canvas');
        const el = canvas.querySelector(`[data-id="${this.selection.id}"]`);
        if (!el) {
            overlay.classList.add('hidden');
            toolbar.classList.add('hidden');
            return;
        }
        const canvasRect = canvas.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        if (r.bottom < canvasRect.top || r.top > canvasRect.bottom || r.right < canvasRect.left || r.left > canvasRect.right) {
            overlay.classList.add('hidden');
            toolbar.classList.add('hidden');
            return;
        }
        const pad = 6;
        overlay.classList.remove('hidden');
        overlay.style.top = (r.top - pad) + 'px';
        overlay.style.left = (r.left - pad) + 'px';
        overlay.style.width = (r.width + pad * 2) + 'px';
        overlay.style.height = (r.height + pad * 2) + 'px';
        this.showContextToolbar(r);
    },

    /* ---------- custom component modal ---------- */
    wireCustomModal() {
        const modal = document.getElementById('custom-modal');
        const closeBtn = document.getElementById('custom-modal-close');
        const addBtn = document.getElementById('custom-modal-add');
        const tagInput = document.getElementById('custom-tag-input');
        const textInput = document.getElementById('custom-text-input');

        const open = () => {
            tagInput.value = '';
            textInput.value = '';
            modal.classList.add('open');
            tagInput.focus();
        };
        const close = () => modal.classList.remove('open');
        const add = () => {
            const tag = tagInput.value.trim().toLowerCase();
            if (!tag) { Toast.show('Enter a tag name', 'warn'); return; }
            if (!/^[a-z][a-z0-9]*$/.test(tag)) { Toast.show('Invalid tag name', 'error'); return; }
            const text = textInput.value.trim();
            let parentId = 'eta-root';
            let index = this.vdom.root.children.length;
            const target = this.selection;
            if (target && target.tag !== 'body') {
                if (target.children.length > 0 || target.tag === 'div' || target.tag === 'section') {
                    parentId = target.id;
                    index = target.children.length;
                } else {
                    const parent = this.vdom.findParentOf(target.id);
                    if (parent) { parentId = parent.id; index = parent.children.indexOf(target) + 1; }
                }
            }
            const node = new ASTNode(tag);
            node.styles = defaultStylesFor(tag);
            if (text && TEXT_TAGS.has(tag)) node.text = text;
            else if (text) node.text = text;
            this.vdom.insertNode(node, parentId, index);
            History.commit('custom');
            this.vdom.notify('canvas');
            Canvas.render(this.vdom.root);
            this.select(node);
            close();
            Toast.show('Added custom <' + tag + '>');
        };

        addBtn.addEventListener('click', add);
        closeBtn.addEventListener('click', close);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        tagInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });

        this.openCustomModal = open;
        this.closeCustomModal = close;
    },

    /* ---------- keyboard shortcuts ---------- */
    wireShortcuts() {
        window.addEventListener('keydown', (e) => {
            const t = e.target;
            const typing = t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'checkbox') || t.isContentEditable;
            const mod = e.ctrlKey || e.metaKey;
            const key = e.key.toLowerCase();

            if (typing) {
                if (e.key === 'Escape') t.blur();
                return;
            }

            if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? History.redo() : History.undo(); }
            else if (mod && key === 'y') { e.preventDefault(); History.redo(); }
            else if (mod && key === 's') { e.preventDefault(); this.share(); }
            else if (mod && key === '1') { e.preventDefault(); this.setView('design'); }
            else if (mod && key === '2') { e.preventDefault(); this.setView('split'); }
            else if (mod && key === '3') { e.preventDefault(); this.setView('code'); }
            else if (mod && key === 'd') {
                e.preventDefault();
                if (this.selection && this.selection.tag !== 'body') Inspector.action('duplicate', this.selection);
            }
            else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection) {
                e.preventDefault();
                Inspector.action('delete', this.selection);
            }
            else if (e.key === '?' && !mod) {
                e.preventDefault();
                this.openHelpModal();
            }
            else if (e.key === 'Escape') {
                this.select(null);
                this.closeCustomModal && this.closeCustomModal();
                Modal.close();
            }
        });
    },

    wireBeforeUnload() {
        window.addEventListener('beforeunload', () => {
            clearTimeout(this.saveTimer);
            try { localStorage.setItem(STORAGE_KEY, this.vdom.serialize()); } catch (e) { /* storage full */ }
        });
        window.addEventListener('resize', () => this.updateSelectionChrome());
    },

    /* ---------- palette: click = drop into selection (touch friendly) ---------- */
    wirePalette() {
        const search = document.getElementById('component-search');
        if (search) {
            search.addEventListener('input', () => {
                const q = search.value.trim().toLowerCase();
                document.querySelectorAll('.component').forEach(item => {
                    const hay = (item.textContent + ' ' + item.dataset.tag).toLowerCase();
                    item.style.display = !q || hay.includes(q) ? '' : 'none';
                });
            });
        }

        document.querySelectorAll('.component').forEach(item => {
            item.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/eta-tag', item.dataset.tag);
                e.dataTransfer.setData('text/plain', item.dataset.tag);
                e.dataTransfer.effectAllowed = 'copy';
            });
            // tap-to-add: mobile browsers don't do HTML5 drag events
            item.addEventListener('click', () => {
                const target = this.selection;
                const node = makeNode(item.dataset.tag);
                let parentId = 'eta-root';
                let index = this.vdom.root.children.length;

                if (target && target.tag !== 'body') {
                    if (target.children.length > 0 || target.tag === 'div' || target.tag === 'section') {
                        parentId = target.id;
                        index = target.children.length;
                    } else {
                        const parent = this.vdom.findParentOf(target.id);
                        if (parent) {
                            parentId = parent.id;
                            index = parent.children.indexOf(target) + 1;
                        }
                    }
                }
                this.vdom.insertNode(node, parentId, index);
                this.vdom.notify('canvas');
                Canvas.render(this.vdom.root);
                this.select(node);
                Canvas.afterFlex(parentId);
                History.commit('palette');
                Toast.show('Added ' + item.dataset.tag + ' (tap items to add on mobile)');
            });
        });
    },

    /* ---------- share / import / download / preview ---------- */

    compress(json) {
        if (window.LZString) return LZString.compressToBase64(json);
        return encodeURIComponent(json); // offline fallback: bigger, but works
    },

    decompress(str) {
        if (window.LZString) {
            const out = LZString.decompressFromBase64(str);
            if (out) return out;
        }
        try { return decodeURIComponent(str); } catch (e) { /* not uri-encoded */ }
        try { return decodeURIComponent(escape(atob(str))); } catch (e) { /* not base64 either */ }
        return null;
    },

    share() {
        const url = new URL('editor.html', location.href);
        url.searchParams.set('data', this.compress(this.vdom.serialize()));
        const link = url.toString();

        const copyFallback = () => {
            const ta = document.createElement('textarea');
            ta.value = link;
            document.body.appendChild(ta);
            ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { /* give up */ }
            ta.remove();
            if (ok) Toast.show('Share link copied — anyone can open it, no server involved');
            else this.showLinkModal(link);
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(link).then(
                () => Toast.show('Share link copied — anyone can open it, no server involved'),
                copyFallback
            );
        } else {
            copyFallback();
        }

        if (link.length > 6000) {
            Toast.show('Heads up: this link is long (' + Math.round(link.length / 1024) + ' KB). "Download" may be tidier.', 'warn');
        }
    },

    showLinkModal(link) {
        const wrap = document.createElement('div');
        wrap.innerHTML = '<p class="modal-note">Clipboard is blocked here — copy your link manually:</p>';
        const ta = document.createElement('textarea');
        ta.value = link;
        ta.className = 'modal-textarea';
        ta.readOnly = true;
        wrap.appendChild(ta);
        Modal.open('Your EtaWeb share link', wrap);
    },

    openImportModal() {
        const wrap = document.createElement('div');
        wrap.innerHTML = '<p class="modal-note">Paste an EtaWeb share link (or a raw data string):</p>';
        const ta = document.createElement('textarea');
        ta.className = 'modal-textarea';
        ta.placeholder = 'editor.html?data=…';
        wrap.appendChild(ta);
        const btn = document.createElement('button');
        btn.className = 'btn btn-primary';
        btn.textContent = 'Load project';
        btn.addEventListener('click', () => {
            if (this.importData(ta.value.trim())) {
                Modal.close();
                Toast.show('Project imported');
            } else {
                Toast.show('That data could not be read 😕', 'warn');
            }
        });
        wrap.appendChild(btn);
        Modal.open('Import project', wrap);
    },

    importData(raw) {
        if (!raw) return false;
        try {
            let data = raw;
            if (raw.includes('data=')) {
                data = new URL(raw, location.href).searchParams.get('data');
            }
            const json = this.decompress(data);
            if (!json) return false;
            if (this.vdom.deserialize(json)) {
                History.commit('import');
                this.select(null);
                this.vdom.notify('import');
                return true;
            }
        } catch (e) {
            console.warn('import failed', e);
        }
        return false;
    },

    downloadFile(filename, content, mime = 'text/plain') {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        Toast.show(`Downloaded ${filename}`);
    },

    copyText(text, label) {
        const fallback = () => {
            const ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { /* ignore */ }
            ta.remove();
            Toast.show(ok ? `Copied ${label}` : 'Clipboard blocked', ok ? 'info' : 'warn');
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => Toast.show(`Copied ${label}`), fallback);
        } else {
            fallback();
        }
    },

    download() {
        this.downloadFile('etaweb-page.html', this.vdom.stringifyDocument(), 'text/html');
    },

    openExportModal() {
        const wrap = document.createElement('div');
        wrap.className = 'export-list';
        const items = [
            {
                name: 'etaweb-page.html',
                desc: 'Standalone HTML document with compiled <style> block',
                get: () => this.vdom.stringifyDocument(),
                mime: 'text/html',
                label: 'HTML'
            },
            {
                name: 'styles.css',
                desc: 'Clean id-scoped CSS stylesheet',
                get: () => this.vdom.compileCssFull(),
                mime: 'text/css',
                label: 'CSS'
            },
            {
                name: 'EtaPage.jsx',
                desc: 'React functional component with inline camelCase styles',
                get: () => this.vdom.compileJsx('EtaPage'),
                mime: 'text/plain',
                label: 'React JSX'
            }
        ];
        items.forEach(item => {
            const row = document.createElement('div');
            row.className = 'export-row';
            row.innerHTML = `<div><strong>${item.name}</strong><span>${item.desc}</span></div><div class="export-btns"></div>`;
            const btns = row.querySelector('.export-btns');

            const copyBtn = document.createElement('button');
            copyBtn.className = 'btn';
            copyBtn.textContent = 'Copy';
            copyBtn.addEventListener('click', () => this.copyText(item.get(), item.label));

            const dlBtn = document.createElement('button');
            dlBtn.className = 'btn btn-primary';
            dlBtn.textContent = 'Download';
            dlBtn.addEventListener('click', () => this.downloadFile(item.name, item.get(), item.mime));

            btns.append(copyBtn, dlBtn);
            wrap.appendChild(row);
        });
        Modal.open('Export Project', wrap);
    },

    openTemplatesModal() {
        const wrap = document.createElement('div');
        wrap.className = 'template-grid';
        TEMPLATES.forEach(tpl => {
            const card = document.createElement('button');
            card.className = 'template-card';
            card.innerHTML = `<strong>${escapeAttr(tpl.name)}</strong><span>${escapeAttr(tpl.desc)}</span>`;
            card.addEventListener('click', () => {
                this.applyTemplate(tpl.id);
                Modal.close();
            });
            wrap.appendChild(card);
        });
        Modal.open('Starter Templates', wrap);
    },

    applyTemplate(id) {
        const tpl = TEMPLATES.find(t => t.id === id);
        if (!tpl) return;
        this.vdom.root = new ASTNode('body', 'eta-root');
        tpl.build(this.vdom);
        History.commit('template:' + id);
        this.select(null);
        this.vdom.notify('template');
        Toast.show(`Loaded "${tpl.name}" template`);
    },

    openHelpModal() {
        const rows = [
            ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / Redo'],
            ['Ctrl+1 / Ctrl+2 / Ctrl+3', 'Design / Split / Code view'],
            ['Ctrl+D', 'Duplicate selected node'],
            ['Ctrl+S', 'Copy share link'],
            ['Delete / Backspace', 'Delete selected node'],
            ['Double-click', 'Inline edit text on canvas'],
            ['Esc', 'Deselect or close modal'],
            ['?', 'Open this shortcuts sheet']
        ];
        const html = `<table class="shortcut-table">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;
        Modal.open('Keyboard Shortcuts', html);
    },

    previewTab() {
        const blob = new Blob([this.vdom.stringifyDocument()], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    },

    /* ---------- the demo page you start with ---------- */
    seedDemo() {
        const root = this.vdom.root;
        Object.assign(root.styles, {
            'display': 'flex',
            'flex-direction': 'column',
            'gap': '16px',
            'padding': '24px',
            'min-height': '100vh',
            'background': '#181818',
            'color': '#e8e8e8',
            'font-family': "'Victor Mono', 'Fira Code', monospace"
        });

        const hero = new ASTNode('section');
        hero.styles = {
            display: 'flex', 'flex-direction': 'row', gap: '24px', 'align-items': 'center',
            padding: '32px', background: '#222222', 'border-radius': '0'
        };

        const heroText = new ASTNode('div');
        heroText.styles = { display: 'flex', 'flex-direction': 'column', gap: '12px', flex: '1' };

        const h1 = new ASTNode('h1');
        h1.text = 'Ship interfaces at the speed of thought';
        h1.styles = { margin: '0', color: '#3b82f6', 'font-size': '30px' };

        const p = new ASTNode('p');
        p.text = 'This page was never written — it was dragged into existence. Every element below is a flex row or column inferred from where it landed. Double-click any text to edit it.';
        p.styles = { margin: '0', 'line-height': '1.6', color: '#9a9a9a' };

        const btnRow = new ASTNode('div');
        btnRow.styles = { display: 'flex', 'flex-direction': 'row', gap: '12px', padding: '0' };
        const btn = new ASTNode('button');
        btn.text = 'Get started';
        const link = new ASTNode('a');
        link.text = 'Read the docs';
        btnRow.children.push(btn, link);

        heroText.children.push(h1, p, btnRow);

        const heroArt = new ASTNode('div');
        heroArt.styles = {
            flex: '1', display: 'flex', 'align-items': 'center', 'justify-content': 'center',
            'min-height': '160px', background: '#2d2d2d', 'border-radius': '0'
        };
        const art = new ASTNode('img');
        heroArt.children.push(art);

        hero.children.push(heroText, heroArt);

        const cards = new ASTNode('section');
        cards.styles = { display: 'flex', 'flex-direction': 'row', gap: '16px' };
        const cardData = [
            ['Virtual AST', 'One JSON tree drives the canvas and the code. Neither owns the state.'],
            ['Flex inference', 'Drops become rows and columns. No absolute positions, ever.'],
            ['Zero server', 'Serialize the tree into a link. Sharing is just… a URL.']
        ];
        cardData.forEach(([title, body]) => {
            const card = new ASTNode('div');
            card.styles = { flex: '1', display: 'flex', 'flex-direction': 'column', gap: '8px', padding: '16px', background: '#222222', 'border-radius': '0' };
            const h3 = new ASTNode('h3');
            h3.text = title;
            h3.styles = { margin: '0', color: '#60a5fa' };
            const cp = new ASTNode('p');
            cp.text = body;
            card.children.push(h3, cp);
            cards.children.push(card);
        });

        root.children.push(hero, cards);
    }
};

/* ---------- starter templates ---------- */
const TEMPLATES = [
    {
        id: 'landing',
        name: 'Landing Page',
        desc: 'Hero section, CTA buttons, and a 3-card feature row.',
        build(vdom) {
            vdom.title = 'EtaWeb — Landing';
            App.seedDemo();
        }
    },
    {
        id: 'links',
        name: 'Link in Bio',
        desc: 'Centered profile header with stacked action links.',
        build(vdom) {
            vdom.title = 'Links — EtaWeb';
            const r = vdom.root;
            r.styles = {
                display: 'flex', 'flex-direction': 'column', 'align-items': 'center',
                gap: '14px', padding: '48px 20px', 'min-height': '100vh',
                background: '#181818', color: '#e8e8e8', 'font-family': "'Victor Mono', monospace"
            };
            const col = new ASTNode('section');
            col.styles = { display: 'flex', 'flex-direction': 'column', 'align-items': 'center', gap: '12px', width: '100%', 'max-width': '420px' };
            const tag = new ASTNode('span');
            tag.text = '@vedant';
            tag.styles = { padding: '3px 10px', background: '#1e3a5f', color: '#60a5fa', 'font-size': '12px' };
            const h1 = new ASTNode('h1');
            h1.text = 'Building tiny tools';
            h1.styles = { margin: '0', 'font-size': '26px', 'text-align': 'center' };
            const bio = new ASTNode('p');
            bio.text = 'Zero-server experiments, compilers, and weird side projects.';
            bio.styles = { margin: '0 0 8px', color: '#9a9a9a', 'text-align': 'center', 'line-height': '1.5' };
            col.children.push(tag, h1, bio);

            ['GitHub', 'Latest Project', 'Read Notes', 'Say Hi'].forEach(label => {
                const a = new ASTNode('a');
                a.text = label;
                a.attrs.href = '#';
                a.styles = {
                    display: 'block', width: '100%', padding: '12px 16px',
                    background: '#222222', border: '1px solid #3a3a3a', color: '#e8e8e8',
                    'text-decoration': 'none', 'text-align': 'center'
                };
                col.children.push(a);
            });
            r.children.push(col);
        }
    },
    {
        id: 'portfolio',
        name: 'Portfolio',
        desc: 'Navbar, intro block, and a 2-column CSS grid of projects.',
        build(vdom) {
            vdom.title = 'Portfolio — EtaWeb';
            const r = vdom.root;
            r.styles = {
                display: 'flex', 'flex-direction': 'column', gap: '24px',
                padding: '24px', 'min-height': '100vh',
                background: '#181818', color: '#e8e8e8', 'font-family': "'Crystal', system-ui, sans-serif"
            };
            const header = makeNode('header');
            const intro = new ASTNode('section');
            intro.styles = { display: 'flex', 'flex-direction': 'column', gap: '8px', padding: '24px', background: '#222222' };
            const h1 = new ASTNode('h1');
            h1.text = 'Selected Work';
            h1.styles = { margin: '0', 'font-size': '34px', color: '#60a5fa' };
            const p = new ASTNode('p');
            p.text = 'Interfaces and developer tools built from first principles.';
            p.styles = { margin: '0', color: '#9a9a9a' };
            intro.children.push(h1, p);

            const grid = makeNode('grid');
            grid.styles.padding = '0';
            [['EtaWeb', 'Deterministic AST visual compiler.'], ['Axiom', 'Concept dependency debugger.'], ['Lifeline', 'Local-first cashflow engine.'], ['VoxLuxe', 'Browser mic-to-speaker toy.']].forEach(([title, desc]) => {
                const card = makeNode('card');
                card.children[0].text = title;
                card.children[1].text = desc;
                grid.children.push(card);
            });
            r.children.push(header, intro, grid, makeNode('footer'));
        }
    },
    {
        id: 'pricing',
        name: 'Pricing Table',
        desc: 'Three-column tier comparison with highlighted primary plan.',
        build(vdom) {
            vdom.title = 'Pricing — EtaWeb';
            const r = vdom.root;
            r.styles = {
                display: 'flex', 'flex-direction': 'column', 'align-items': 'center',
                gap: '24px', padding: '40px 24px', 'min-height': '100vh',
                background: '#181818', color: '#e8e8e8', 'font-family': "'Crystal', system-ui, sans-serif"
            };
            const h1 = new ASTNode('h1');
            h1.text = 'Simple Pricing';
            h1.styles = { margin: '0', 'font-size': '32px' };
            const row = new ASTNode('section');
            row.styles = { display: 'flex', 'flex-direction': 'row', gap: '16px', width: '100%', 'max-width': '900px' };

            [
                ['Hobby', '$0', 'Local storage + shareable links', false],
                ['Pro', '$12', 'Everything + React JSX export', true],
                ['Team', '$39', 'Shared presets + custom tags', false]
            ].forEach(([tier, price, desc, featured]) => {
                const card = new ASTNode('div');
                card.styles = {
                    flex: '1', display: 'flex', 'flex-direction': 'column', gap: '10px',
                    padding: '24px', background: '#222222',
                    border: featured ? '1px solid #3b82f6' : '1px solid #3a3a3a'
                };
                const h3 = new ASTNode('h3');
                h3.text = tier;
                h3.styles = { margin: '0', color: featured ? '#60a5fa' : '#e8e8e8' };
                const pr = new ASTNode('p');
                pr.text = price;
                pr.styles = { margin: '0', 'font-size': '28px', 'font-weight': '700', color: '#ffffff' };
                const d = new ASTNode('p');
                d.text = desc;
                d.styles = { margin: '0', color: '#9a9a9a' };
                const btn = new ASTNode('button');
                btn.text = 'Choose ' + tier;
                btn.styles = defaultStylesFor('button');
                card.children.push(h3, pr, d, btn);
                row.children.push(card);
            });
            r.children.push(h1, row);
        }
    },
    {
        id: 'blank',
        name: 'Blank Canvas',
        desc: 'Clean slate — just an empty flex-column body.',
        build(vdom) {
            vdom.title = 'Untitled — EtaWeb';
            vdom.root.styles = {
                display: 'flex', 'flex-direction': 'column', gap: '16px',
                padding: '24px', 'min-height': '100vh',
                background: '#181818', color: '#e8e8e8', 'font-family': "'Crystal', system-ui, sans-serif"
            };
        }
    }
];

window.addEventListener('DOMContentLoaded', () => App.init());
