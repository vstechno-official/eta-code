/* ============================================================
   editor.js — the text side of the two-way binding
   Two tabs: index.html and styles.css. Both edit the same AST.
   Rectangular, human-built design. Crystal UI, Victor Mono code.
   ============================================================ */

const Editor = {
    vdom: null,
    active: 'html',
    debounceTimer: null,

    init() {
        this.tabs = {
            html: this.makeTab('html', 'code-input-html', 'hl-code-html', 'gutter-html'),
            css: this.makeTab('css', 'code-input-css', 'hl-code-css', 'gutter-css')
        };
        this.active = 'html';

        document.querySelectorAll('.code-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchTab(tab.dataset.codeTab));
        });

        this.switchTab('html');
    },

    makeTab(kind, taId, hlId, gutterId) {
        const ta = document.getElementById(taId);
        const hl = document.getElementById(hlId);
        const hlPre = hl.parentElement;
        const gutter = document.getElementById(gutterId);

        ta.addEventListener('input', () => {
            this.pushToAST();
            this.highlight({ ta, hl, hlPre, gutter, kind });
            this.renderGutter({ ta, hl, hlPre, gutter, kind });
        });
        ta.addEventListener('scroll', () => {
            hlPre.scrollTop = ta.scrollTop;
            hlPre.scrollLeft = ta.scrollLeft;
            gutter.scrollTop = ta.scrollTop;
        });
        ta.addEventListener('keydown', (e) => {
            if (e.key === 'Tab') {
                e.preventDefault();
                const { selectionStart: s, selectionEnd: en } = ta;
                ta.setRangeText('  ', s, en, 'end');
                ta.dispatchEvent(new Event('input'));
            }
        });

        return { ta, hl, hlPre, gutter, kind, value: '' };
    },

    bind(vdom) {
        this.vdom = vdom;
        vdom.subscribe((root, source) => {
            if (source !== 'code') {
                this.updateFromAST();
            }
        });
    },

    switchTab(kind) {
        this.active = kind;
        document.querySelectorAll('.code-tab').forEach(t => t.classList.toggle('active', t.dataset.codeTab === kind));
        document.querySelectorAll('.code-panel').forEach(p => p.classList.toggle('active', p.id === 'code-panel-' + kind));
        this.updateView();
    },

    updateFromAST() {
        this.tabs.html.value = this.vdom.stringifyDocument();
        this.tabs.css.value = this.vdom.compileCssFull();
        this.updateView();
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

    pushToAST() {
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
            const tab = this.tabs[this.active];
            let result;
            if (this.active === 'html') {
                result = this.vdom.updateFromCode(tab.ta.value);
            } else {
                result = this.vdom.updateFromCss(tab.ta.value);
            }
            if (result.ok) {
                Toast.show(this.active === 'html' ? 'HTML synced' : 'CSS synced', 'info');
            } else {
                Toast.show(result.error || 'parse error', 'error');
            }
        }, 300);
    },

    renderGutter(tab) {
        const lines = tab.ta.value.split('\n').length;
        let out = '';
        for (let i = 1; i <= lines; i++) out += i + '\n';
        tab.gutter.textContent = out;
    },

    highlight(tab) {
        const src = tab.ta.value;
        tab.hl.innerHTML = tab.kind === 'css' ? this.highlightCss(src) : this.highlightHtml(src);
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

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
