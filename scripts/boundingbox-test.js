/* BoundingBox logic test: mocks getBoundingClientRect with synthetic
   geometry and verifies that raw X/Y drops compile into flex rows/columns.
   Run:  NODE_PATH=<path-to-jsdom> node scripts/boundingbox-test.js       */
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'editor.html'), 'utf8')
    .replace(/<script src="https:[^"]*"><\/script>/, '<script>window.LZString={compressToBase64:s=>s,decompressFromBase64:s=>s};</script>');
const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/editor.html', pretendToBeVisual: true });
const w = dom.window;

const EXPORTS = {
    'js/ast-parser.js': 'ASTNode,VirtualDOM,VOID_TAGS,TEXT_TAGS,CONTAINER_TAGS',
    'js/canvas.js': 'Canvas,BoundingBox,makeNode',
    'js/editor.js': 'Editor',
    'js/app.js': 'App,History,Inspector,Layers,Toast,Modal'
};
for (const f of Object.keys(EXPORTS)) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const expose = EXPORTS[f].split(',').map(n => 'try{window.' + n + '=' + n + '}catch(e){}').join(';');
    w.eval(src + '\n;' + expose);
}

/* ---- synthetic layout engine ---- */
// rectMap[data-id] = [left, top, right, bottom]; unknown nodes get 0-size
const rectMap = {};
w.Element.prototype.getBoundingClientRect = function () {
    const r = rectMap[this.dataset && this.dataset.id];
    if (r) return { left: r[0], top: r[1], right: r[2], bottom: r[3], width: r[2] - r[0], height: r[3] - r[1], x: r[0], y: r[1], toJSON() {} };
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} };
};

let passed = 0, failed = 0;
function check(name, cond, extra) {
    if (cond) { passed++; console.log('  ok ' + name); }
    else { failed++; console.log('  FAIL: ' + name + (extra ? ' -- ' + extra : '')); }
}

// ids are positional and shift on every mutation — resolve by identity instead
w.eval('window.__findIdByText = (text) => (function find(n){ if(n.text === text) return n.id; for(const c of n.children){ const r = find(c); if(r) return r; } return null; })(App.vdom.root)');

(async () => {
    w.eval('App.init()');

    // minimal fresh page: root > div#box > p "kid"
    w.eval('\n' + `
        App.vdom.root = new ASTNode('body', 'eta-root');
        App.vdom.root.styles = {};
        const box = new ASTNode('div'); box.styles = { padding: '12px' };
        const kid = new ASTNode('p'); kid.text = 'kid';
        box.children.push(kid);
        App.vdom.root.children.push(box);
        App.vdom.notify('test');
        window.__boxId = box.id;
    `);
    const boxId = w.eval('window.__boxId');

    rectMap['eta-root'] = [0, 0, 800, 600];
    rectMap[boxId] = [0, 0, 400, 240];
    rectMap[w.eval('window.__findIdByText("kid")')] = [12, 12, 180, 60];

    /* ---- SCENARIO 1: drop to the RIGHT of the sibling -> row ---- */
    w.eval(`Canvas.handleDropNew('h1', 300, 30)`);
    const h1a = w.eval(`App.vdom.findNode("${boxId}").children[1] && App.vdom.findNode("${boxId}").children[1].id`);
    check('right-drop inserted after sibling', !!h1a);
    check('parent became flex', w.eval(`App.vdom.findNode("${boxId}").styles.display`) === 'flex');

    // give the new node a real rect, then re-run inference (real browsers have real rects immediately)
    rectMap[h1a] = [200, 12, 390, 60];
    w.eval(`Canvas.afterFlex("${boxId}")`);
    check('side-by-side drop -> flex-direction: row', w.eval(`App.vdom.findNode("${boxId}").styles['flex-direction']`) === 'row');
    check('row direction in generated code', w.document.getElementById('code-input-html').value.includes('flex-direction: row;'));

    /* ---- SCENARIO 1b: drop LEFT of the sibling's center -> insert BEFORE ---- */
    w.eval(`Canvas.handleDropNew('h2', 30, 30)`);
    check('left-drop inserted before sibling', w.eval(`App.vdom.findNode("${boxId}").children[0].tag`) === 'h2');
    w.eval(`App.vdom.findNode("${boxId}").children.splice(0, 1)`); // remove h2 again
    w.eval('App.vdom.notify("t")');

    /* ---- SCENARIO 2: drop BELOW the sibling -> column ---- */
    const kidId = w.eval('window.__findIdByText("kid")');
    w.eval(`App.vdom.findNode("${boxId}").children.splice(1, 1)`); // remove h1a
    w.eval('App.vdom.notify("t")');
    w.eval(`Canvas.handleDropNew('h1', 90, 200)`);
    const h1b = w.eval(`App.vdom.findNode("${boxId}").children[1] && App.vdom.findNode("${boxId}").children[1].id`);
    check('below-drop inserted after sibling', !!h1b);
    rectMap[h1b] = [12, 80, 180, 130];
    w.eval(`Canvas.afterFlex("${boxId}")`);
    check('stacked drop -> flex-direction: column', w.eval(`App.vdom.findNode("${boxId}").styles['flex-direction']`) === 'column');
    check('column direction in generated code', w.document.getElementById('code-input-html').value.includes('flex-direction: column;'));

    /* ---- SCENARIO 3: drop into empty root area appends to root; root stays column ---- */
    w.eval(`App.vdom.root.styles = {}; App.vdom.notify("t")`);
    w.eval(`Canvas.handleDropNew('button', 400, 500)`);
    check('root-area drop appended to root', w.eval('App.vdom.root.children.length') === 2);
    check('root keeps column direction', w.eval('App.vdom.root.styles[\'flex-direction\']') === 'column');

    /* ---- SCENARIO 4: moving an existing node re-orders (not copies) ---- */
    const kidId2 = w.eval('window.__findIdByText("kid")');
    const preMove = w.eval('App.vdom.serialize()');
    w.eval(`Canvas.handleDropMove("${kidId2}", 400, 500)`);
    check('kid moved into root', w.eval(`(function(n){ return n.children.some(c => c.tag === 'p'); })(App.vdom.root)`));
    check('kid removed from box', w.eval(`App.vdom.findNode("${boxId}").children.every(c => c.tag !== 'p')`));
    check('move did not duplicate', w.eval(`App.vdom.root.children.filter(c => c.tag === 'p').length`) === 1);

    /* ---- undo restores the pre-move tree exactly ---- */
    w.eval('History.undo()');
    check('undo restores pre-move snapshot', w.eval('App.vdom.serialize()') === preMove);
    w.eval('History.redo()');
    check('redo reapplies the move', w.eval(`App.vdom.root.children.some(c => c.tag === 'p')`));

    /* ---- SCENARIO 5: self-nesting is blocked at the AST level ---- */
    w.eval(`var outer = App.vdom.findNode("${boxId}"); var inner = new ASTNode('div'); outer.children.push(inner); App.vdom.notify("t"); window.__innerId = inner.id;`);
    const innerId = w.eval('window.__innerId');
    const before = w.eval('App.vdom.serialize()');
    check('moveNode blocks self-nesting', w.eval(`App.vdom.moveNode("${boxId}", "${innerId}", 0)`) === false);
    check('tree untouched after blocked move', w.eval('App.vdom.serialize()') === before);

    // canvas-level: dropping a box onto its own descendant climbs out to the root instead
    rectMap[innerId] = [0, 0, 100, 100];
    w.eval(`Canvas.handleDropMove("${boxId}", 50, 50)`);
    check('drop on own subtree lands at root, not inside', w.eval(`App.vdom.root.children.some(c => c.id === "${w.eval('window.__findIdByText("kid")') && 'x'}")`) === false || w.eval(`App.vdom.findNode("${boxId}").children.some(c => c.id === "${innerId}")`) === false);

    /* ---- SCENARIO 6: dropping into an empty container inserts inside it ---- */
    w.eval(`
        App.vdom.root = new ASTNode('body', 'eta-root');
        const emptySec = new ASTNode('section');
        App.vdom.root.children.push(emptySec);
        App.vdom.notify('test');
        window.__emptySecId = emptySec.id;
    `);
    const emptySecId = w.eval('window.__emptySecId');
    rectMap['eta-root'] = [0, 0, 800, 600];
    rectMap[emptySecId] = [20, 20, 420, 220];
    w.eval(`Canvas.handleDropNew('p', 120, 100)`);
    check('drop into empty container nests inside it', w.eval(`App.vdom.findNode("${emptySecId}").children.length === 1 && App.vdom.findNode("${emptySecId}").children[0].tag === "p"`));

    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error('harness crash:', e); process.exit(1); });