/* ============================================================
   editor.js — the text side of the two-way binding
   Three tabs: index.html, styles.css, and Component.jsx (read-only).
   Rectangular, human-built design. Crystal UI, Victor Mono code.
   ============================================================ */

const Editor = {
    vdom: null,
    active: 'html',
    debounceTimer: null,

    init() {
        this.tabs = {
            html: this.makeTab('html', 'code-input-html', 'hl-code-html', 'gutter-html', false),
            css: this.makeTab('css', 'code-input-css', 'hl-code-css', 'gutter-css', false),
            jsx: this.makeTab('jsx', 'code-input-jsx', 'hl-code-jsx', 'gutter-jsx', true)
        };
        this.active = 'html';

        document.querySelectorAll('.code-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchTab(tab.dataset.codeTab));
        });

        this.switchTab('html');
    },

    makeTab(kind, taId, hlId, gutterId, readonly = false) {
        const ta = document.getElementById(taId);
        const hl = document.getElementById(hlId);
        const hlPre = hl.parentElement;
        const gutter = document.getElementById(gutterId);
        const tab = { ta, hl, hlPre, gutter, kind, readonly, value: '' };

        if (!readonly) {
            ta.addEventListener('input', () => {
                this.setStatus('busy', 'editing…');
                this.pushToAST();
                this.highlight(tab);
                this.renderGutter(tab);
            });
            ta.addEventListener('keydown', (e) => {
                if (e.key === 'Tab') {
                    e.preventDefault();
                    const { selectionStart: s, selectionEnd: en } = ta;
                    ta.setRangeText('  ', s, en, 'end');
                    ta.dispatchEvent(new Event('input'));
                }
            });
        }
        ta.addEventListener('scroll', () => {
            hlPre.scrollTop = ta.scrollTop;
            hlPre.scrollLeft = ta.scrollLeft;
            gutter.scrollTop = ta.scrollTop;
        });

        return tab;
    },

    bind(vdom) {
        this.vdom = vdom;
        vdom.subscribe((root, source) => {
            if (source !== 'code') {
                this.updateFromAST();
            } else {
                this.refreshInactiveTabs();
            }
        });
    },

    setStatus(state, text) {
        const el = document.getElementById('sync-status');
        if (!el) return;
        el.className = 'sync-status ' + state;
        el.textContent = text;
    },

    switchTab(kind) {
        if (!this.tabs[kind]) return;
        this.active = kind;
        document.querySelectorAll('.code-tab').forEach(t => t.classList.toggle('active', t.dataset.codeTab === kind));
        document.querySelectorAll('.code-panel').forEach(p => p.classList.toggle('active', p.id === 'code-panel-' + kind));
        this.updateView();
    },

    _computeValues() {
        return {
            html: this.vdom.stringifyDocument(),
            css: this.vdom.compileCssFull(),
            jsx: this.vdom.compileJsx()
        };
    },

    refreshInactiveTabs() {
        const vals = this._computeValues();
        for (const kind of Object.keys(this.tabs)) {
            if (kind !== this.active) {
                this.tabs[kind].value = vals[kind];
            }
        }
    },

    updateFromAST() {
        const vals = this._computeValues();
        this.tabs.html.value = vals.html;
        this.tabs.css.value = vals.css;
        this.tabs.jsx.value = vals.jsx;
        this.updateView();
        this.setStatus('ok', 'synced');
    },

    updateView() {
        const tab = this.tabs[this.active];
        const value = tab.value || '';
        if (tab.ta.value !== value) {
            const start = tab.ta.selectionStart;
            const end = tab.ta.selectionEnd;
            const scrollTop = tab.ta.scrollTop;
            const scrollLeft = tab.ta.scrollLeft;
            tab.ta.value = value;
            try { tab.ta.setSelectionRange(start, end); } catch (e) {}
            tab.ta.scrollTop = scrollTop;
            tab.ta.scrollLeft = scrollLeft;
        }
        this.highlight(tab);
        this.renderGutter(tab);
    },

    pushToAST(immediate = false) {
        clearTimeout(this.debounceTimer);
        const run = () => {
            const tab = this.tabs[this.active];
            if (!tab || tab.readonly) return;
            let result;
            if (this.active === 'html') {
                result = this.vdom.updateFromCode(tab.ta.value);
            } else {
                result = this.vdom.updateFromCss(tab.ta.value);
            }
            if (result.ok) {
                this.setStatus('ok', 'synced');
                if (typeof History !== 'undefined') History.commit('code:' + this.active);
            } else {
                this.setStatus('err', 'error');
                Toast.show(result.error || 'parse error', 'error');
            }
        };
        if (immediate) run();
        else this.debounceTimer = setTimeout(run, 300);
    },

    format() {
        this.updateFromAST();
        Toast.show('Code formatted');
    },

    copyActive() {
        const tab = this.tabs[this.active];
        if (!tab) return;
        const text = tab.ta.value;
        const label = this.active === 'html' ? 'HTML' : this.active === 'css' ? 'CSS' : 'React JSX';
        const fallback = () => {
            const tmp = document.createElement('textarea');
            tmp.value = text;
            document.body.appendChild(tmp);
            tmp.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { /* ignore */ }
            tmp.remove();
            Toast.show(ok ? `Copied ${label}` : 'Clipboard blocked', ok ? 'info' : 'warn');
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => Toast.show(`Copied ${label}`), fallback);
        } else {
            fallback();
        }
    },

    renderGutter(tab) {
        const lines = tab.ta.value.split('\n').length;
        let out = '';
        for (let i = 1; i <= lines; i++) out += i + '\n';
        tab.gutter.textContent = out;
    },

    highlight(tab) {
        const src = tab.ta.value;
        if (tab.kind === 'css') tab.hl.innerHTML = this.highlightCss(src);
        else if (tab.kind === 'jsx') tab.hl.innerHTML = this.highlightJsx(src);
        else tab.hl.innerHTML = this.highlightHtml(src);
    },

    highlightJsx(src) {
        const stash = [];
        const keep = (html) => { stash.push(html); return '\u0000' + (stash.length - 1) + '\u0000'; };
        const span = (cls, text) => `<span class="tok-${cls}">${text}</span>`;
        let s = escapeHtml(src);

        s = s.replace(/\b(export|default|function|return)\b/g, m => keep(span('keyword', m)));
        s = s.replace(/(&quot;[^&\n]*?&quot;)/g, m => keep(span('string', m)));
        s = s.replace(/(&lt;\/?)([a-zA-Z][\w-]*)/g, (m, open, name) => keep(span('plain', open) + span('tag', name)));
        s = s.replace(/(\b[a-zA-Z_][\w-]*)(=)(?=\{|&quot;|\u0000)/g, (m, attr, eq) => keep(span('attr', attr)) + eq);
        s = s.replace(/(\b[a-zA-Z_][\w-]*)(\s*:\s*)/g, (m, key, col) => keep(span('attr', key)) + col);
        return s.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[+i]);
    },

    highlightHtml(src) {
        const stash = [];
        const keep = (html) => { stash.push(html); return '\u0000' + (stash.length - 1) + '\u0000'; };
        const span = (cls, text) => `<span class="tok-${cls}">${text}</span>`;
        let s = escapeHtml(src);

        s = s.replace(/&lt;!--[\s\S]*?--&gt;/g, m => keep(span('comment', m)));
        s = s.replace(/(&lt;style&gt;)([\s\S]*?)(&lt;\/style&gt;)/g, (m, open, inner, close) => {
            return keep(span('plain', open)) + this.highlightCss(inner, true) + keep(span('plain', close));
        });
        s = s.replace(/&lt;!DOCTYPE[^&]*&gt;/gi, m => keep(span('comment', m)));
        s = s.replace(/&lt;\/?[a-zA-Z][\s\S]*?&gt;/g, (tag) => {
            const local = [];
            const hold = (html) => { local.push(html); return '\u0001' + (local.length - 1) + '\u0001'; };
            let out = tag;
            out = out.replace(/([\w-]+)(=)(&quot;[\s\S]*?&quot;)/g, (m, name, eq, val) => hold(span('attr', name) + eq + span('string', val)));
            out = out.replace(/(\s)([\w-]+)(?=[\s\/]*&gt;)/g, (m, ws, name) => ws + hold(span('attr', name)));
            out = out.replace(/^(&lt;\/?)([a-zA-Z][\w-]*)/, (m, open, name) => hold(span('plain', open) + span('tag', name)));
            return out.replace(/\u0001(\d+)\u0001/g, (m, i) => local[+i]);
        });
        return s.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[+i]);
    },

    highlightCss(src, inline = false) {
        const stash = [];
        const keep = (html) => { stash.push(html); return '\u0000' + (stash.length - 1) + '\u0000'; };
        const span = (cls, text) => `<span class="tok-${cls}">${text}</span>`;
        let s = inline ? src : escapeHtml(src);

        s = s.replace(/\/\*[\s\S]*?\*\//g, c => keep(span('comment', c)));
        s = s.replace(/(^[ \t]*)([#.\w][^\n{}]*)(?=\s*\{)/gm, (m, ws, sel) => ws + keep(span('tag', sel)));
        s = s.replace(/([a-zA-Z-]+)(\s*:)/g, (m, prop, colon) => keep(span('attr', prop)) + colon);
        s = s.replace(/(:\s*)([^;\n{}]+)/g, (m, colon, val) => colon + keep(span('string', val)));
        s = s.replace(/\b(@[\w-]+)\b/g, m => keep(span('keyword', m)));
        s = s.replace(/\b(\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|pt|pc|cm|mm|in|ch|ex|fr)?)\b/g, m => keep(span('number', m)));
        return s.replace(/\u0000(\d+)\u0000/g, (m, i) => stash[+i]);
    }
};
