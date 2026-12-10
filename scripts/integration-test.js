/* Integration smoke test for EtaWeb — v2: boots editor.html under jsdom,
   walks through the main user flows, and asserts the wiring. Not shipped.
   Run:  NODE_PATH=<path-to-jsdom> node scripts/integration-test.js       */
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'editor.html'), 'utf8')
    // strip external CDN + fonts so jsdom doesn't fetch them
    .replace(/<script src="https:[^"]*"><\/script>/, '<script>window.LZString={compressToBase64:s=>s,decompressFromBase64:s=>s};</script>');

const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/editor.html', pretendToBeVisual: true });
const w = dom.window;

// polyfill bits jsdom lacks
if (!w.HTMLElement.prototype.scrollBy) w.HTMLElement.prototype.scrollBy = () => {};
w.URL.createObjectURL = w.URL.createObjectURL || (() => 'blob:fake');
w.URL.revokeObjectURL = w.URL.revokeObjectURL || (() => {});

const errors = [];
w.addEventListener('error', e => errors.push(e.message));

/* NOTE: real browsers share top-level scope across <script> tags.
   jsdom's eval does not, so we export globals explicitly per file. */
const EXPORTS = {
    'js/ast-parser.js': 'ASTNode,VirtualDOM,VOID_TAGS,TEXT_TAGS',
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

const code = w.document.getElementById('code-input').value;
check('code editor populated', code.includes('<!DOCTYPE html>') && code.includes('<body id="eta-root">'), code.slice(0, 120));
check('code contains compiled css', code.includes('#eta-root {') && code.includes('flex-direction'));
check('canvas rendered nodes', w.document.querySelectorAll('#canvas .eta-node').length >= 3);
check('root node present', !!w.document.querySelector('#canvas .eta-root-node'));
check('sync status ok', w.document.getElementById('sync-status').textContent === 'synced');
check('undo disabled at start', w.document.getElementById('btn-undo').disabled === true);

// selection -> inspector
w.eval('App.select(App.vdom.findNode("eta-1"))');
check('selection works', w.eval('App.selection && App.selection.id') === 'eta-1');
check('inspector rendered', w.document.getElementById('panel-inspect').textContent.includes('section'));
check('layers rendered with rows', w.document.querySelectorAll('#panel-layers .layer-row').length >= 3);
check('canvas selection painted', !!w.document.querySelector('#canvas [data-id="eta-1"].eta-selected'));

// inspector style edit -> AST + code sync
w.eval('\n' + `
    const input = document.querySelector('#panel-inspect [data-style="gap"]');
    input.value = '44px';
    input.dispatchEvent(new Event('input'));
`);
check('style edit reached AST', w.eval('App.vdom.findNode("eta-1").styles.gap') === '44px');
check('style edit reached code editor', w.document.getElementById('code-input').value.includes('gap: 44px;'));
check('undo enabled after edit', w.document.getElementById('btn-undo').disabled === false);

// history: undo restores
w.eval('History.undo()');
check('undo restored gap', w.eval('App.vdom.findNode("eta-1").styles.gap') !== '44px');
check('undo re-rendered code', !w.document.getElementById('code-input').value.includes('gap: 44px;'));
w.eval('History.redo()');
check('redo restored gap', w.eval('App.vdom.findNode("eta-1").styles.gap') === '44px');

// code -> canvas direction
w.eval('\n' + `
    const ta = document.getElementById('code-input');
    ta.value = ta.value.replace('Ship interfaces', 'Hello from code');
    Editor.pushToAST();
`);
check('code edit updated AST', w.eval('JSON.stringify(App.vdom.root)').includes('Hello from code'));
check('canvas re-rendered from code', w.document.getElementById('canvas').textContent.includes('Hello from code'));
check('no loop: status ok after code push', w.document.getElementById('sync-status').className.includes('ok'));

// layers move: push the first section DOWN (it is already first, up is a no-op)
// NOTE: ids are positional (eta-1 = first child), so compare structure, not ids
w.eval('App.select(App.vdom.findNode("eta-1"))');
const sigBefore = w.eval('App.vdom.root.children.map(c => c.children.length).join()');
w.eval('document.querySelector(\'#panel-layers [data-down]\').click()');
check('layer down-move reorders', w.eval('App.vdom.root.children.map(c => c.children.length).join()') !== sigBefore);

// autosave is debounced 500ms — give the timer room to fire
await new Promise(r => setTimeout(r, 700));
check('autosave stored (debounced)', (w.localStorage.getItem('EtaWeb —-v2:project') || '').includes('Hello from code'));

// delete via inspector — find the h1 by text, ids shift on every renumber
const h1id = w.eval('(function find(n){ if(n.text && n.text.indexOf("Hello from code") !== -1) return n.id; for(const c of n.children){const r=find(c); if(r) return r;} return null; })(App.vdom.root)');
check('located h1 by text', !!h1id);
w.eval('App.select(App.vdom.findNode("' + h1id + '"))');
w.eval('var del=[...document.querySelectorAll(\'#panel-inspect [data-act="delete"]\')].pop(); del && del.click()');
check('delete removed node', !w.eval('JSON.stringify(App.vdom.root)').includes('Hello from code'));

// share: either clipboard toast or fallback modal
try { w.eval('App.share()'); } catch (e) { errors.push('share: ' + e.message); }
const modalOpen = w.document.getElementById('modal').classList.contains('open');
const anyToast = !!w.document.querySelector('.toast');
check('share produced link path (modal or toast)', modalOpen || anyToast);

// mobile + sidebar tabs
w.eval('document.querySelector(\'#mobile-tabs [data-target="code-pane"]\').click()');
check('mobile tab switches pane', w.document.getElementById('code-pane').classList.contains('active'));
w.eval('document.querySelector(\'#mobile-tabs [data-target="sidebar"]\').click()');
check('mobile tab switches back', w.document.getElementById('sidebar').classList.contains('active'));
w.eval('document.querySelector(\'.side-tab[data-tab="layers"]\').click()');
check('sidebar tab switches panel', w.document.getElementById('panel-layers').classList.contains('active'));

// format button
w.eval('document.getElementById(\'btn-format\').click()');
check('format rebuilds code', w.document.getElementById('code-input').value.startsWith('<!DOCTYPE html>'));

// palette click-to-add
w.eval('App.select(null)');
w.eval('var comp=document.querySelector(\'.component[data-tag="button"]\'); comp && comp.click()');
check('palette tap-to-add works', w.eval('JSON.stringify(App.vdom.root)').includes('"button"'));
check('added node selected', w.eval('App.selection && App.selection.tag') === 'button');

check('no runtime errors during whole run', errors.length === 0, errors.join(' | '));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
})().catch(e => { console.error('harness crash:', e); process.exit(1); });
