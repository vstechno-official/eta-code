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

        // content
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
        f.push(this.field('Direction', `<select data-style="flex-direction">
            <option value="" ${!node.styles['flex-direction'] ? 'selected' : ''}>auto</option>
            <option value="row" ${node.styles['flex-direction'] === 'row' ? 'selected' : ''}>row →</option>
            <option value="column" ${node.styles['flex-direction'] === 'column' ? 'selected' : ''}>column ↓</option>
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

        // spacing + size
        f.push('<h4 class="insp-section">Spacing &amp; Size</h4>');
        f.push(this.field('Padding', `<input data-style="padding" value="${escapeAttr(node.styles['padding'] || '')}" placeholder="12px">`));
        f.push(this.field('Margin', `<input data-style="margin" value="${escapeAttr(node.styles['margin'] || '')}" placeholder="0">`));
        f.push(this.field('Width', `<input data-style="width" value="${escapeAttr(node.styles['width'] || '')}" placeholder="auto">`));
        f.push(this.field('Height', `<input data-style="height" value="${escapeAttr(node.styles['height'] || '')}" placeholder="auto">`));

        // paint
        f.push('<h4 class="insp-section">Appearance</h4>');
        f.push(this.field('Background', `<input data-style="background" value="${escapeAttr(node.styles['background'] || '')}" placeholder="#181818 or url(...)">`));
        f.push(this.field('Font family', `<select data-style="font-family">
            <option value="" ${!node.styles['font-family'] ? 'selected' : ''}>inherit</option>
            <option value="'Victor Mono', monospace" ${node.styles['font-family']?.includes('Victor Mono') ? 'selected' : ''}>Victor Mono</option>
            <option value="'Crystal', sans-serif" ${node.styles['font-family']?.includes('Crystal') ? 'selected' : ''}>Crystal</option>
            <option value="system-ui, sans-serif" ${node.styles['font-family']?.includes('system-ui') ? 'selected' : ''}>System UI</option>
            <option value="Georgia, serif" ${node.styles['font-family']?.includes('Georgia') ? 'selected' : ''}>Georgia</option>
        </select>`));
        f.push(this.field('Font size', `<input data-style="font-size" value="${escapeAttr(node.styles['font-size'] || '')}" placeholder="16px">`));
        f.push(this.colorField('Text color', 'color'));
        f.push(this.field('Radius', `<input data-style="border-radius" value="${escapeAttr(node.styles['border-radius'] || '')}" placeholder="0">`));

        // custom props
        const customEntries = Object.entries(node.styles).filter(([k]) =>
            !['flex-direction', 'justify-content', 'align-items', 'gap', 'padding', 'margin', 'width', 'height', 'background', 'color', 'font-size', 'border-radius'].includes(k));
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
        const hex = isHex(value) ? value : '#3b82f6';
        return `<div class="field"><label>${label}</label><div class="color-wrap">
            <input type="color" data-color-style="${prop}" value="${escapeAttr(hex)}">
            <input type="text" data-style="${prop}" value="${escapeAttr(value)}" placeholder="#3b82f6">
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

    init() {
        if (this._initialized) return;
        this._initialized = true;

        this.vdom = new VirtualDOM();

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
            this.updateSelectionChrome();
        });

        this.loadInitial();
        this.vdom.notify('init');
        History.init(this.vdom.serialize());
        this.wirePalette();
        this.wireToolbar();
        this.wireSidebarTabs();
        this.wireViewToggle();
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
        this.updateSelectionChrome();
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
        document.getElementById('btn-download').addEventListener('click', () => this.download());
        document.getElementById('btn-preview').addEventListener('click', () => this.previewTab());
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

    /* ---------- view toggle: DESIGN / CODE ---------- */
    wireViewToggle() {
        document.getElementById('btn-view-design').addEventListener('click', () => this.setView('design'));
        document.getElementById('btn-view-code').addEventListener('click', () => this.setView('code'));
    },

    setView(view) {
        this.view = view;
        const workspace = document.getElementById('workspace');
        workspace.classList.toggle('view-code', view === 'code');
        workspace.classList.toggle('view-design', view === 'design');
        document.getElementById('btn-view-design').classList.toggle('active', view === 'design');
        document.getElementById('btn-view-code').classList.toggle('active', view === 'code');
        document.getElementById('design-pane').classList.toggle('active', view === 'design');
        document.getElementById('code-pane').classList.toggle('active', view === 'code');
        if (view === 'code') {
            Editor.updateFromAST();
        }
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
        if (!this.selection || this.view !== 'design') {
            toolbar.classList.add('hidden');
            return;
        }
        const workspace = document.getElementById('workspace').getBoundingClientRect();
        toolbar.classList.remove('hidden');
        const trect = toolbar.getBoundingClientRect();
        let top = rect.top - workspace.top - trect.height - 10;
        if (top < 8) top = rect.bottom - workspace.top + 10;
        let left = rect.left - workspace.left + rect.width / 2 - trect.width / 2;
        const maxLeft = workspace.width - trect.width - 8;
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
        if (!this.selection || this.view !== 'design') {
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
        const pad = 6;
        overlay.classList.remove('hidden');
        overlay.style.top = (r.top - canvasRect.top - pad) + 'px';
        overlay.style.left = (r.left - canvasRect.left - pad) + 'px';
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
            else if (mod && key === 'd') {
                e.preventDefault();
                if (this.selection && this.selection.tag !== 'body') Inspector.action('duplicate', this.selection);
            }
            else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection) {
                e.preventDefault();
                Inspector.action('delete', this.selection);
            }
            else if (e.key === 'Escape') {
                this.select(null);
                this.closeCustomModal && this.closeCustomModal();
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

    download() {
        const blob = new Blob([this.vdom.stringifyDocument()], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'etaweb-page.html';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        Toast.show('Downloaded etaweb-page.html — it just works, standalone');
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

function escapeAttr(text) {
    return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

window.addEventListener('DOMContentLoaded', () => App.init());
