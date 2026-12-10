/* Integration smoke test for EtaWeb — v2: boots editor.html under jsdom,
   walks through the main user flows, and asserts the wiring. Not shipped.
   Run:  NODE_PATH=<path-to-jsdom> node scripts/integration-test.js       */
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'editor.html'), 'utf8')
    .replace(/<script src="https:[^"]*"><\/script>/, '<script>window.LZString={compressToBase64:s=>Buffer.from(s,"utf8").toString("base64"),decompressFromBase64:s=>Buffer.from(s,"base64").toString("utf8")};</script>');

const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/editor.html', pretendToBeVisual: true });
const w = dom.window;

if (!w.HTMLElement.prototype.scrollBy) w.HTMLElement.prototype.scrollBy = () => {};
w.URL.createObjectURL = w.URL.createObjectURL || (() => 'blob:fake');
w.URL.revokeObjectURL = w.URL.revokeObjectURL || (() => {});

const errors = [];
w.addEventListener('error', e => errors.push(e.message));

const EXPORTS = {
    'js/ast-parser.js': 'ASTNode,VirtualDOM,VOID_TAGS,TEXT_TAGS,CONTAINER_TAGS',
    'js/canvas.js': 'Canvas,BoundingBox,makeNode',
    'js/editor.js': 'Editor',
    'js/app.js': 'App,History,Inspector,Layers,Toast,Modal'
};
for (const f of Object.keys(EXPORTS)) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const expose = EXPORTS[f].split(',').map(n => 'try{window.' + n + '=' + n + '}catch(e){}').join(';');
    try { w.eval(src + '\n;' + expose); } catch (e) { errors.push(f + ': ' + e.message); }
}

let passed = 0, failed = 0;
function check(name, cond, extra) {
    if (cond) { passed++; console.log('  ok ' + name); }
    else { failed++; console.log('  FAIL: ' + name + (extra ? ' -- ' + extra : '')); }
}

(async () => {
    try { w.eval('App.init()'); } catch (e) { errors.push('App.init: ' + e.message + ' ' + e.stack); }

    check('no script errors on boot', errors.length === 0, errors.join(' | '));
    check('App booted', w.eval('!!App.vdom'));
    check('seed demo loaded (2 sections)', w.eval('App.vdom.root.children.length') === 2);

    const htmlCode = w.document.getElementById('code-input-html').value;
    check('code editor populated', htmlCode.includes('<!DOCTYPE html>') && htmlCode.includes('<body id="eta-root">'));
    check('code contains compiled css', htmlCode.includes('#eta-root {') && htmlCode.includes('flex-direction'));
    check('canvas rendered nodes', w.document.querySelectorAll('#canvas .eta-node').length >= 3);
    check('root node present', !!w.document.querySelector('#canvas .eta-root-node'));
    check('sync status ok', w.document.getElementById('sync-status').textContent === 'synced');
    check('undo disabled at start', w.document.getElementById('btn-undo').disabled === true);
    check('node counter displays total nodes', w.document.getElementById('node-count').textContent.includes('nodes'));

    // selection -> inspector + breadcrumb
    w.eval('App.select(App.vdom.findNode("eta-1"))');
    check('selection works', w.eval('App.selection && App.selection.id') === 'eta-1');
    check('inspector rendered', w.document.getElementById('panel-inspect').textContent.includes('section'));
    check('layers rendered with rows', w.document.querySelectorAll('#panel-layers .layer-row').length >= 3);
    check('canvas selection painted', !!w.document.querySelector('#canvas [data-id="eta-1"].eta-selected'));
    check('breadcrumb renders path', w.document.querySelectorAll('#breadcrumb .crumb').length === 2);

    // custom CSS does not duplicate font-family on root
    w.eval('App.select(App.vdom.root)');
    const customKeys = Array.from(w.document.querySelectorAll('#panel-inspect .custom-key')).map(el => el.value);
    check('font-family is not duplicated in Custom CSS', !customKeys.includes('font-family'));
    w.eval('App.select(App.vdom.findNode("eta-1"))');

    // inspector style edit -> AST + code sync
    w.eval(`
        const input = document.querySelector('#panel-inspect [data-style="gap"]');
        input.value = '44px';
        input.dispatchEvent(new Event('input'));
    `);
    check('style edit reached AST', w.eval('App.vdom.findNode("eta-1").styles.gap') === '44px');
    check('style edit reached HTML code editor', w.document.getElementById('code-input-html').value.includes('gap: 44px;'));
    check('undo enabled after edit', w.document.getElementById('btn-undo').disabled === false);

    // history: undo & redo
    w.eval('History.undo()');
    check('undo restored gap', w.eval('App.vdom.findNode("eta-1").styles.gap') !== '44px');
    check('undo re-rendered code', !w.document.getElementById('code-input-html').value.includes('gap: 44px;'));
    w.eval('History.redo()');
    check('redo restored gap', w.eval('App.vdom.findNode("eta-1").styles.gap') === '44px');

    // split view toggle
    w.eval('document.getElementById("btn-view-split").click()');
    check('split view activates workspace class and both panes',
        w.document.getElementById('workspace').classList.contains('view-split') &&
        w.document.getElementById('design-pane').classList.contains('active') &&
        w.document.getElementById('code-pane').classList.contains('active'));

    // HTML code -> canvas direction + XSS filter
    w.eval(`
        const ta = document.getElementById('code-input-html');
        ta.value = ta.value
            .replace('Ship interfaces', 'Hello from code')
            .replace('<h1 ', '<h1 onclick="alert(1)" ');
        Editor.pushToAST(true);
    `);
    check('code edit updated AST', w.eval('JSON.stringify(App.vdom.root)').includes('Hello from code'));
    check('canvas re-rendered from code', w.document.getElementById('canvas').textContent.includes('Hello from code'));
    check('XSS on* attribute stripped during code parse', !w.eval('JSON.stringify(App.vdom.root)').includes('onclick'));
    check('sync status ok after code push', w.document.getElementById('sync-status').classList.contains('ok'));

    // CSS tab edit + property deletion sync
    w.eval('document.querySelector(\'.code-tab[data-code-tab="css"]\').click()');
    check('CSS tab populated', w.document.getElementById('code-input-css').value.includes('#eta-1 {'));
    w.eval(`
        const cssTa = document.getElementById('code-input-css');
        cssTa.value = cssTa.value.replace('gap: 44px;', '');
        Editor.pushToAST(true);
    `);
    check('CSS deletion removed gap from AST', !w.eval('App.vdom.findNode("eta-1").styles.gap'));

    // JSX tab output
    w.eval('document.querySelector(\'.code-tab[data-code-tab="jsx"]\').click()');
    check('JSX tab compiles React component', w.document.getElementById('code-input-jsx').value.includes('export default function EtaPage()'));

    // viewport switcher
    w.eval('document.querySelector(\'.vp-btn[data-viewport="mobile"]\').click()');
    check('mobile viewport class applied', w.document.getElementById('canvas').classList.contains('vp-mobile'));
    w.eval('document.querySelector(\'.vp-btn[data-viewport="desktop"]\').click()');

    // layers move
    w.eval('App.select(App.vdom.findNode("eta-1"))');
    const sigBefore = w.eval('App.vdom.root.children.map(c => c.children.length).join()');
    w.eval('document.querySelector(\'#panel-layers [data-down]\').click()');
    check('layer down-move reorders', w.eval('App.vdom.root.children.map(c => c.children.length).join()') !== sigBefore);

    // autosave is debounced 500ms
    await new Promise(r => setTimeout(r, 700));
    check('autosave stored (debounced)', (w.localStorage.getItem('etaweb-v2:project') || '').includes('Hello from code'));

    // delete via inspector
    const h1id = w.eval('(function find(n){ if(n.text && n.text.indexOf("Hello from code") !== -1) return n.id; for(const c of n.children){const r=find(c); if(r) return r;} return null; })(App.vdom.root)');
    check('located h1 by text', !!h1id);
    w.eval('App.select(App.vdom.findNode("' + h1id + '"))');
    w.eval('var del=[...document.querySelectorAll(\'#panel-inspect [data-act="delete"]\')].pop(); del && del.click()');
    check('delete removed node', !w.eval('JSON.stringify(App.vdom.root)').includes('Hello from code'));

    // share + import round-trip via Modal
    try { w.eval('App.share()'); } catch (e) { errors.push('share: ' + e.message); }
    const modalOpen = w.document.getElementById('app-modal').classList.contains('open');
    const anyToast = !!w.document.querySelector('.toast');
    check('share produced link path (modal or toast)', modalOpen || anyToast);
    if (modalOpen) {
        const sharedLink = w.document.querySelector('#app-modal textarea').value;
        w.eval('Modal.close()');
        w.eval('App.applyTemplate("blank")');
        check('blank template cleared children', w.eval('App.vdom.root.children.length') === 0);
        check('importData restores shared project', w.eval(`App.importData(${JSON.stringify(sharedLink)})`) === true && w.eval('App.vdom.root.children.length') === 2);
    } else {
        w.eval('App.applyTemplate("pricing")');
        check('pricing template loads', w.eval('App.vdom.root.children.length') === 2);
    }

    // format button
    w.eval('document.querySelector(\'.code-tab[data-code-tab="html"]\').click()');
    w.eval('document.getElementById("btn-format").click()');
    check('format rebuilds HTML code', w.document.getElementById('code-input-html').value.startsWith('<!DOCTYPE html>'));

    // palette click-to-add & filter
    w.eval('App.select(null)');
    w.eval('document.querySelector(\'.component[data-tag="card"]\').click()');
    check('palette tap-to-add works for new card preset', w.eval('JSON.stringify(App.vdom.root)').includes('Card title'));
    check('added node selected', w.eval('App.selection && App.selection.tag') === 'div');

    check('no runtime errors during whole run', errors.length === 0, errors.join(' | '));

    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error('harness crash:', e); process.exit(1); });
