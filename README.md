# EtaWeb v2

> **Design visually. Ship clean Flexbox HTML, CSS, and React JSX — zero servers.**

![EtaWeb Demo](assets/demo-sync.gif)

---

hey. i'm vedant.

i originally built EtaWeb (v1) as a tiny HTML/CSS/JS sandbox that compressed whatever you typed into a data-URL so you could publish a page for free without touching a backend.

v2 is a complete rewrite. instead of a plain text playground, i built a custom **Virtual Abstract Syntax Tree (AST)** in pure Vanilla JS so a drag-and-drop canvas and a live code editor can bind two ways without fighting each other.

**live demo:** [etacode.netlify.app](https://etacode.netlify.app/) — or just clone and open `index.html`. that's literally the whole setup.

## why i built it

when i first started building layouts, translating a 2D picture in my head into 1D nested DOM tags was annoying. and most visual builders / Figma-to-code tools cheat: they freeze every element at `position: absolute; left: 312px; top: 84px;`. looks fine on one screen, explodes the second you resize the window.

i wanted to see if you could throw away the drop coordinates completely and infer real Flexbox structure from geometry instead.

## how the compiler actually works

when you drop a component on the canvas, EtaWeb never stores `(x, y)`. it runs `BoundingBox.resolve()` against the live rects and derives the container + sibling order:

```
raw drop point (x: 300, y: 30)          ──▶  thrown away immediately
drop lands inside an empty container    ──▶  nests inside that container
siblings overlap vertically             ──▶  flex-direction: row
siblings stack vertically               ──▶  flex-direction: column
drop lands before sibling center        ──▶  inserts at that index
```

neither the canvas nor the code pane owns the page. both subscribe to one JSON tree (`VirtualDOM`), and every mutation passes a `source` flag through `notify(source)` so the two-way loop doesn't eat its own tail:

```
Canvas drop / Inspector ──▶ VirtualDOM.notify('canvas' | 'inspector') ──▶ compiles HTML / CSS / JSX
Code edit (300ms deb.)  ──▶ DOMParser / CSS rule parser ──▶ notify('code') ──▶ re-renders Canvas & inactive tabs
```

all CSS rules compile into clean `#eta-N` selectors inside `<style>` (never inline `style="..."` spam), and the `Component.jsx` tab compiles the exact same tree into a React functional component with camelCase `style={{ ... }}` props.

## what's in v2

- **Design / Split / Code views** — work purely visually, purely in code, or side-by-side (`Ctrl+1` / `2` / `3`)
- **Three live code tabs** — edit `index.html` or `styles.css` directly (even deleting properties removes them from the AST), or grab read-only `Component.jsx` output
- **25 palette presets + custom tags** — `Row`, `Column`, `Grid`, `Header`, `Footer`, `Nav`, `Card`, `Badge`, `Divider`, headings, forms, images (drag local images straight onto the canvas), plus any custom HTML tag
- **Responsive canvas viewports** — preview `Desktop`, `Tablet` (768px), and `Mobile` (375px) widths inline
- **5 starter templates** — Landing Page, Link in Bio, Portfolio, Pricing Table, or Blank Canvas
- **Inspector, layers, and breadcrumbs** — edit page title, tag names, CSS classes, flex/grid layout, colors, and custom CSS properties; reorder from the layers tree or click the bottom breadcrumb trail
- **100-step undo/redo & autosave** — input bursts coalesce cleanly; state persists in `localStorage`
- **Zero-server sharing & export** — LZ-String compresses the AST into a shareable `?data=` URL, or export standalone `.html`, `.css`, or `.jsx` files

## project layout

```
EtaWeb/
├── index.html                   landing page
├── editor.html                  workspace shell (sidebar + canvas + code pane)
├── css/
│   ├── landing.css              landing page styling
│   └── editor.css               sharp dark workspace theme
├── js/
│   ├── ast-parser.js            VirtualDOM, HTML/CSS parser, HTML/CSS/JSX compilers
│   ├── canvas.js                presets, DOM builder, BoundingBox flex inference, inline edit
│   ├── editor.js                syntax-highlighted HTML/CSS/JSX tabs + 300ms debounced sync
│   └── app.js                   inspector, layers, templates, modals, undo/redo, share/export
├── assets/
│   └── demo-sync.gif            generated via scripts/generate_demo_gif.py
└── scripts/
    ├── ast-test.js              25 unit checks for AST, CSS deletion, and JSX compilation
    ├── integration-test.js      42 jsdom checks booting editor.html end-to-end
    ├── boundingbox-test.js      19 jsdom checks with mocked layout rects
    └── generate_demo_gif.py     regenerates the demo gif with Pillow
```

## run it

```bash
git clone https://github.com/vstechno-official/eta-code.git
```

open `index.html` or `editor.html` in any modern browser. no `npm install`, no bundler, no backend.

## keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` | Design / Split / Code view |
| `Ctrl+D` | Duplicate selection |
| `Ctrl+S` | Copy share link |
| `Delete` / `Backspace` | Delete selection |
| `Double-click` | Inline edit text on canvas |
| `Esc` | Deselect / close modal |
| `?` | Open shortcuts sheet |

## tests

86 automated checks across three scripts — zero dependencies in the repo itself (pass `NODE_PATH` to a local `jsdom` install for the DOM suites):

```bash
node scripts/ast-test.js               # 25 checks — AST mutations, CSS sync, JSX compiler
node scripts/integration-test.js       # 42 checks — full editor flows + XSS filtering
node scripts/boundingbox-test.js       # 19 checks — geometry -> flex row/column inference
```

## honest limitations

- generated CSS uses positional `#eta-N` IDs rather than semantic class names (you can add classes in the inspector, though)
- flexbox inference handles single-axis rows/columns automatically; 2-axis CSS Grid layouts use the Grid preset or inspector controls rather than auto-inference
- dropping huge local images embeds them as data-URLs, which makes share URLs huge — use **Export** for image-heavy pages

## what's next

- [ ] CSS Grid two-axis inference from 2D drop clusters
- [ ] Class-based CSS extraction for cleaner handoff
- [ ] Optional cloud sync (still figuring out a zero-cost route)
- [ ] Multi-page projects in one AST bundle

##### Signing off,
#### Vedant
