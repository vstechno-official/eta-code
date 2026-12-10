/* Zero-dependency unit suite for js/ast-parser.js.
   Tests AST mutations, CSS compilation/deletion, and React JSX output.
   Run:  node scripts/ast-test.js                                        */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'js', 'ast-parser.js'), 'utf8');

const ctx = {
    console,
    Set,
    Array,
    Object,
    String,
    JSON,
    Math,
    Node: { ELEMENT_NODE: 1 }
};
vm.createContext(ctx);
vm.runInContext(
    src + '\n;this.ASTNode=ASTNode;this.VirtualDOM=VirtualDOM;this.VOID_TAGS=VOID_TAGS;this.TEXT_TAGS=TEXT_TAGS;this.CONTAINER_TAGS=CONTAINER_TAGS;this.parseCssRules=parseCssRules;',
    ctx
);

const { ASTNode, VirtualDOM, VOID_TAGS, TEXT_TAGS, CONTAINER_TAGS, parseCssRules } = ctx;

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
    if (cond) {
        passed++;
        console.log('  ok ' + name);
    } else {
        failed++;
        console.log('  FAIL: ' + name + (extra ? ' -- ' + extra : ''));
    }
}

// 1. Tag sets
check('TEXT_TAGS includes expanded typography tags', TEXT_TAGS.has('h6') && TEXT_TAGS.has('code') && TEXT_TAGS.has('blockquote'));
check('CONTAINER_TAGS includes semantic layout containers', CONTAINER_TAGS.has('div') && CONTAINER_TAGS.has('section') && CONTAINER_TAGS.has('header') && CONTAINER_TAGS.has('nav'));

// 2. AST construction, renumbering, tree walking
const vdom = new VirtualDOM();
const sec = new ASTNode('section');
sec.styles = { display: 'flex', 'flex-direction': 'row', gap: '16px' };
const h1 = new ASTNode('h1');
h1.text = 'Hello {Eta}';
h1.styles = { color: '#60a5fa', '--accent': '#3b82f6' };
const img = new ASTNode('img');
img.attrs = { src: 'hero.png', alt: 'Hero' };
const label = new ASTNode('label');
label.text = 'Email';
label.attrs = { for: 'email-box', tabindex: '0' };
const input = new ASTNode('input');
input.attrs = { id: 'email-box', type: 'email', readonly: 'true' };

vdom.insertNode(sec, 'eta-root');
vdom.renumber();
vdom.insertNode(h1, sec.id);
vdom.insertNode(img, sec.id);
vdom.insertNode(label, 'eta-root');
vdom.insertNode(input, 'eta-root');
vdom.renumber();

check('deterministic DFS renumber assigns eta-1..N', sec.id === 'eta-1' && h1.id === 'eta-2' && img.id === 'eta-3' && label.id === 'eta-4' && input.id === 'eta-5');
check('countNodes counts root + descendants', vdom.countNodes() === 6);
check('getPathTo returns root -> ancestor -> target', vdom.getPathTo(h1.id).map(n => n.id).join('>') === 'eta-root>eta-1>eta-2');
check('getPathTo returns empty for unknown id', vdom.getPathTo('eta-999').length === 0);

// 3. Self-nesting guard & moves
check('moveNode blocks dropping container into its own child', vdom.moveNode('eta-1', 'eta-2', 0) === false);
check('moveWithinParent shifts sibling forward', vdom.moveWithinParent('eta-2', 1) === true);
vdom.renumber();
check('sibling order updated after moveWithinParent', sec.children[0].tag === 'img' && sec.children[1].tag === 'h1');

// 4. duplicateNode & deleteNode
const dup = vdom.duplicateNode(sec.id);
vdom.renumber();
check('duplicateNode clones subtree with fresh IDs', !!dup && dup.id !== sec.id && dup.children.length === 2);
check('deleteNode removes duplicated section', vdom.deleteNode(dup.id) === true && vdom.root.children.length === 3);
vdom.renumber();

// 5. setClasses & setTag
vdom.setClasses(h1.id, 'hero-title eta-reserved primary');
check('setClasses strips reserved eta-* classes', h1.classes.join(',') === 'hero-title,primary');
check('setTag updates leaf tag safely', vdom.setTag(img.id, 'p') === true && img.tag === 'p');
vdom.setTag(img.id, 'img'); // restore
check('setTag blocks changing body tag', vdom.setTag('eta-root', 'div') === false);
check('setTag blocks changing non-empty container to void tag', vdom.setTag(sec.id, 'img') === false);

// 6. serialize / deserialize round-trip
const snap = vdom.serialize();
const vdom2 = new VirtualDOM();
check('serialize/deserialize round-trip succeeds', vdom2.deserialize(snap) === true);
check('deserialized AST matches node count and title', vdom2.countNodes() === vdom.countNodes() && vdom2.title === vdom.title);

// 7. HTML & CSS compilation + updateFromCss deletion
const docStr = vdom.stringifyDocument();
check('stringifyDocument produces doctype and compiled style block', docStr.includes('<!DOCTYPE html>') && docStr.includes('#eta-1 {') && docStr.includes('display: flex;'));

const parsedRules = parseCssRules('/* comment { ignored } */\n#eta-1 { display: flex; gap: 24px; }');
check('parseCssRules strips comments and parses declarations', parsedRules['eta-1'].gap === '24px' && !parsedRules.comment);

vdom.updateFromCss(`#${sec.id} {\n  display: flex;\n}`);
check('updateFromCss replaces styles so deleted props (gap) are removed', vdom.findNode(sec.id).styles.display === 'flex' && !vdom.findNode(sec.id).styles.gap);
check('updateFromCss clears styles on nodes omitted from stylesheet', Object.keys(vdom.findNode(img.id).styles).length === 0);

// 8. compileJsx
vdom.findNode(sec.id).styles = { display: 'flex', 'flex-direction': 'row', '--card-bg': '#222' };
const jsx = vdom.compileJsx('LandingPage');
check('compileJsx generates named functional component', jsx.includes('export default function LandingPage()'));
check('compileJsx maps class/for/tabindex/readonly to React props', jsx.includes('className="hero-title primary"') && jsx.includes('htmlFor="email-box"') && jsx.includes('tabIndex="0"') && jsx.includes('readOnly="true"'));
check('compileJsx converts kebab styles to camelCase and keeps CSS vars quoted', jsx.includes('flexDirection: "row"') && jsx.includes('"--card-bg": "#222"'));
check('compileJsx self-closes void tags and escapes braces in text', jsx.includes('<img ') && jsx.includes('/>') && jsx.includes('Hello &#123;Eta&#125;'));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
