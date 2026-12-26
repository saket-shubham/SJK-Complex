# Brief: KP landing page, "the cabinet builds itself"

Everything here lives in `C:/Users/DELL/AppData/Local/Temp/claude/s/744031043694/scratchpad/kp2` (called `KP2` below). Work only inside your own folder there. Do not touch the repository at `C:/Users/DELL/Desktop/SJK-Complex` (read-only for you; no code changes, no git).

## 1. What this is

KP ("Krishna Ply") is an online hardware and fittings store in India: hinges, handles, drawer slides, plumbing fittings, fasteners, bathroom and storage fittings, sold **by the stated pack**. The owner says the current site "looks like a copy of Amazon" and wants a landing page that is **3D and moving**, attractive, and still easy to shop from.

We are making the **design** for approval, as one artboard file for a design canvas. It is a working, scrollable mock-up, built with HTML, inline CSS (CSS 3D transforms) and a small logic class. No libraries, no WebGL, no images from anywhere.

The owner showed one reference, a cinematic 3D brand site. We take three ideas from it and nothing else: **one continuous 3D scene that tells a story as you scroll, very large type with few words, and one focus per screen.** Do not open or imitate that site. Ours is bright and practical, with no loading screen, no "click to start", no sound.

## 2. The story

One kitchen base cabinet assembles itself as the visitor scrolls. Every fitting that flies into place is something the store sells. Progress is a number `p` from 0 to 5; whole numbers are the "key frames" where a chapter rests.

| p | Chapter | What the scene does |
|---|---|---|
| 0 | Opening | The cabinet hangs in the air in pieces (an exploded view): carcass panels, door, drawer fronts, worktop, fittings around it. It drifts slightly and turns a little with the pointer. |
| 0→1 | Doors | The carcass closes up. Two concealed hinges fly to the door edge, the door hangs, swings, and closes slowly. |
| 1→2 | Drawers | Drawer slides run into the carcass, the drawer boxes ride in on them, bar handles land on the fronts, a cutlery tray drops into the open top drawer. |
| 2→3 | Sink and wall | The worktop with its sink lands. Under it an elbow and a braided hose connect. On the wall behind, a pair of brackets and a shelf appear, and a towel rail. |
| 3→4 | Bolts | One pack of 50 hex bolts pours out and lays itself in countable rows (5 × 10) beside or in front of the cabinet, with a counter that runs 0 to 50. |
| 4→5 | Your room | The finished cabinet and wall, calm. The visitor chooses "A home", "An office" or "A project" and the fittings for that choice light up (orange); the others dim. |
| after 5 | | The scene lets go and the ordinary shopping page scrolls in: categories, products, bulk quote, help, footer. |

Each key frame must read at a glance **without the text**: someone who sees only the picture of p=1 should say "the door is on its hinges". The part being fitted in the current chapter is the hero: it is where the orange is.

## 3. Copy deck

Write this copy as literal text in the markup (it must stay editable on the canvas). You may tighten a sentence, not change a fact, a product name, a pack or a price. Prices are sample data and every one carries the words "demo price".

**Header (slim, one row on desktop):** wordmark `KP` · a `Categories` menu button · a large search field, placeholder `Name, size or product code`, with a `Search` button · `Sign in` · `Cart`. This slim header replaces the two-row marketplace header.

**Always visible during the story:** a `Skip to products` link, and a chapter rail (6 marks: `Start`, `Doors`, `Drawers`, `Sink and wall`, `Bolts`, `Your room`) that shows where you are; each mark jumps to its chapter. Also `Back` / `Next` chapter buttons (people who cannot or do not scroll use these).

**p=0, Opening**
- Eyebrow: `Hardware and fittings, sold by the pack`
- H1 (the page's only h1): `The right fitting, in the quantity the job needs`
- Body: `Scroll to watch one cabinet come together. Every fitting in it is in the store, at a price for a stated pack.`
- Buttons: `Browse products` (primary), `Request a bulk quote` (secondary)
- Cue: `Scroll to build`

**p=1, Doors** · number `01`
- Heading: `Hinges first`
- Body: `The door hangs on two concealed hinges. The soft-close kind shuts it slowly over the last part of its travel.`
- Product: `Soft-close concealed hinge, full overlay` · `Pack of 2` · `₹220 demo price`
- Link: `Shop cabinet hardware`

**p=2, Drawers** · number `02`
- Heading: `Slides, handles, a tray`
- Body: `Slides carry the drawer, a bar handle pulls it, and a tray keeps the inside in order.`
- Products: `Cabinet bar handle, 160 mm centres` · `Pack of 5` · `₹450 demo price` — `Cutlery tray for 450 mm drawer` · `1 piece` · `₹650 demo price`
- Links: `Shop cabinet hardware`, `Shop kitchen organisers`

**p=3, Sink and wall** · number `03`
- Heading: `Water in, towels up`
- Body: `An elbow and a braided hose bring the supply to the tap. On the wall, a pair of brackets holds the shelf and a rail holds the towel.`
- Products: `CPVC elbow 90°, 20 mm` · `Pack of 10` · `₹160 demo price` — `Braided connection hose, 450 mm` · `1 piece` · `₹120 demo price` — `Shelf bracket, 200 × 250 mm` · `1 pair` · `₹260 demo price` — `Towel rail, 600 mm` · `1 piece` · `₹780 demo price`
- Links: `Shop plumbing fittings`, `Shop storage and shelving`, `Shop bathroom accessories`

**p=4, Bolts** · number `04`
- Heading: `Fifty means fifty`
- Body: `A pack says how many pieces are in it, and the price is for the whole pack. Here is one pack of hex bolts, counted out.`
- Counter: a big number that runs from 0 to 50 as the bolts land, labelled `bolts in this pack`
- Product: `Hex bolt M8 × 40 mm, zinc plated` · `Pack of 50` · `₹240 demo price`
- Link: `Shop fasteners and fixings`

**p=5, Your room** · number `05`
- Heading: `What are you fitting out?`
- Body: `Choose one and the fittings for it light up.`
- Choice (real buttons, one pressed): `Everything`, `A home`, `An office`, `A project`
- The line under the choice changes with it:
  - Everything: `Six kinds of fitting in one cabinet and the wall behind it.`
  - A home: `Fittings, fixings and storage for repairs and improvements around the house.`
  - An office: `Upkeep supplies for offices, shops and commercial buildings.`
  - A project: `Pack quantities for projects, with quotations for larger orders.`
- What lights up: Everything = all. A home = all. An office = all except the cutlery tray. A project = all except the cutlery tray and the towel rail. (When "A home" equals "Everything" visually, still change the line of text.)
- Button: `Browse products` · cue: `Keep scrolling for categories and products`

**Somewhere small but readable on the story (and again in the footer):** `Demo products: names, codes and prices are made up, and none of them is delivered.`

**After the story (the shopping page).** Reuse and restyle sections from the first design, `KP2/reference/Main.dc.html` (you may copy its markup, its icon symbols and its product list): a category strip of the 8 categories (`Door & window`, `Cabinet & furniture`, `Kitchen`, `Plumbing`, `Fasteners`, `Bathroom`, `Storage`, `Office`), the product grid "See what is in the pack" (each picture draws as many pieces as the pack holds), the bulk quote band with its example list, "Before you order" help links, and the footer with the demonstration notice. Keep these calm: the story is the show, these are for buying.

## 4. Look

Chosen by the owner: **peacock blue and orange, with light plywood.** A warm, bright workshop, not a dark cinema. Not a marketplace: no rounded card grids, no carousels, no badges, no star ratings, no gradients-as-decoration, no emoji.

| Role | Colour |
|---|---|
| Peacock (brand) | `#00525b` |
| Deep ink (text on light, footer) | `#06282d` |
| Darker peacock (recesses, board) | `#00464e`, `#00323a` |
| Pale ground | `#eaf1f0` |
| Mist | `#cfe1df` |
| White | `#ffffff` |
| Muted text on light | `#36565a` |
| Muted text on peacock | `#d5eae7` |
| Orange (the one accent) | `#ff6b42` |
| Plywood face / light / shade | `#e7cfa4` / `#f1dfbd` / `#cfae7c` |
| Plywood edge (the layers) | `#b98d57`, `#8a6238` |
| Steel light / mid / dark | `#dfe9e8` / `#9fb4b6` / `#5d7275` |

- Orange is for the fitting in focus, the pressed choice and the primary button. Text on orange is deep ink, never white. Orange is never text on white or on the pale ground (too faint).
- Text contrast at least 4.5:1 (3:1 for text of 24 px and larger). Body text at least 16 px; nothing under 14 px.
- Type: one family, **Archivo** (variable: width 62–125, weight 400–800), loaded with exactly this line in `<helmet>`: `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&amp;display=swap">`. Headings 750–800, `font-stretch` 112–125%, tight letter-spacing, very large (the reference lesson: big type, few words). Body 400–600 at normal width. Font stack: `Archivo,'Arial Narrow',Arial,sans-serif`.
- Square corners on controls. Every control at least 44 × 44 px.
- Plywood should look like plywood: a warm face and a visible striped edge of layers where a panel's thickness shows. That edge is the signature of the cabinet. Faces of a box must be shaded differently (top lightest, front mid, side darker) so it reads as solid.
- Your own art direction (given in your task) decides the ground the scene stands on and the mood. Stay inside this palette.

## 5. The file you write

One file, `Landing.dc.html`, in your folder. It is a "Design Component": a normal HTML file with a template inside `<x-dc>` and a logic class. A local stand-in for the runtime, `support.js`, is already in your folder, so the file opens straight from disk. **Never edit `support.js` or `KP2/shoot.cjs`.**

### Skeleton (keep the head exactly, including the support.js line)

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>KP landing page</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&amp;display=swap">
<style>
body{margin:0}
</style>
</helmet>
<div style="...the root...">
  ...
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"at":{"editor":null,"default":null},"compact":{"editor":"boolean","default":false},"$preview":{"width":1440,"height":900}}'>
class Component extends DCLogic {
  constructor(props) { super(props); this.state = { p: 0, seg: 'all' }; }
  renderVals() { return { /* everything the template reads */ }; }
}
</script>
</body>
</html>
```

### Format rules (each one fails silently on the real canvas, so follow them exactly)

- `{{ path }}` is a **dotted lookup only** into what `renderVals()` returns: `{{ v.door.t }}`, `{{ item.name }}`, `{{ $index }}`. Never an expression (`{{ a + b }}`, `{{ !x }}`, `{{ f() }}`, `{{ list[0] }}`). Compute in `renderVals()` and expose the result by name.
- Attributes: `x="{{ path }}"` passes the raw value (function, number, boolean); `x="a {{ p }} b"` is an interpolated string.
- **Styles are inline** `style="..."` strings; dynamic parts are holes for single values: `style="position:absolute; transform: {{ v.door.t }}; opacity: {{ v.door.o }}"`. One hole = one property value. Static colours and sizes are written out, not holes.
- In inline styles use standard CSS properties only: **no `!important`, no vendor prefixes (`-webkit-…`), no CSS custom properties (`--x`)**.
- `<helmet><style>` is only for page basics: `body{margin:0}`, `a` colours, `@keyframes`, a `@media (prefers-reduced-motion: reduce)` rule, a focus ring. Keep it under 25 lines. No classes for layout or looks: the canvas's editing panel edits inline styles.
- Events: `onClick="{{ fn }}"`, `onScroll="{{ fn }}"`, `onMouseMove="{{ fn }}"`, `onKeyDown="{{ fn }}"`, `onSubmit="{{ fn }}"`, where `fn` is a function returned by `renderVals()`. For per-item handlers, attach the function to each list item in `renderVals()` and bind `onClick="{{ item.pick }}"`.
- Repeats: `<sc-for list="{{ items }}" as="item" hint-placeholder-count="3">…</sc-for>` (use it for the 50 bolts, the products, etc.). Branches: `<sc-if value="{{ flag }}" hint-placeholder-val="{{ true }}">…</sc-if>`. Always set the `hint-*` attribute. Do not put `sc-for`/`sc-if` inside `<table>` or `<select>`.
- Logic: plain classic JavaScript, no imports, no TypeScript. `class Component extends DCLogic`, with `this.props`, `this.state`, `this.setState`, `componentDidMount`, `componentWillUnmount`, `renderVals()`. No `render()`. **All UI is markup inside `<x-dc>`**; never build DOM in script (`innerHTML`, `appendChild`), no globals, no `localStorage`, no network.
- Props may arrive as strings or as typed values (`at` may be `"2"`, `2` or missing; `compact` may be `"true"`, `true` or missing). Coerce: `const at = this.props.at == null || this.props.at === '' ? null : Number(this.props.at)`; `const compact = this.props.compact === true || this.props.compact === 'true'`. `data-props` defaults are **not** passed in; fall back in code.
- `data-props` is single-quoted JSON. Close every non-void element; quote every attribute.
- Accessibility as drawn: real `<button>`, `<a href="#…">`, `<input>` with `<label>`; never `onClick` on a `div` or `span`. `aria-label` on icon-only buttons; decorative SVG and the whole 3D scene `aria-hidden="true"` (the text tells the story). `aria-pressed` on the choice buttons. An `<a>` is styled as the button itself (no `<button>` inside an `<a>`). Links point at `#ids` inside the page.
- Icons and drawings are original inline SVG or CSS boxes. No emoji, no external images, no `<iframe>`.

### Behaviour contract

- **Props.** `at`: when set (0 to 5, may be fractional), the file shows that moment as a **static frame**: progress fixed at `at`, no scrolling (root `overflow:hidden`), the shopping sections not rendered (`sc-if`). This is how the storyboard frames are made. When `at` is missing, the page is **live**. `compact`: phone layout (390 × 844) when true; desktop (1440 × 900) otherwise.
- **Root.** `width:100%` and a fixed pixel height that stands for the screen: 900 px desktop, 844 px compact (use a hole for it). In live mode the root is the scroller: `overflow-y:auto; position:relative`. Inside it: a tall "track" whose child is the stage, `position:sticky; top:0`, one screen tall; then the shopping sections; then the footer. `onScroll` on the root turns `scrollTop` into `p` with `setState`. Give every chapter a **rest**: a stretch of scrolling where its key frame holds still before the next flight begins (ease the flights; do not map scroll to motion linearly). A track of roughly 5 to 6 screens of scrolling for the whole story is right.
- **No dead scroll.** The first thing a visitor sees (p=0) already has the headline, the search and both buttons working. Nothing waits for anything.
- **Chapter rail, Back/Next, Skip.** They set the root's `scrollTop` (keep a ref to the root: `ref="{{ rootRef }}"` with `this.rootRef = (el) => { this.root = el; }`), smoothly unless reduced motion is on. In a static frame (`at` set) they just show the state.
- **Scale by one number.** Size the 3D scene in `em` and set its scale with `font-size: {{ unit }}px` on the scene's root, so desktop and compact differ by that number and by where the scene sits. Compact: the scene sits in the upper part of the screen, the text below it; chapter text is shorter there if it must be (hide the product lines beyond the first, never the heading); the chapter rail may shrink to dots with the current label.
- **3D.** A scene root with `perspective` on its parent and `transform-style: preserve-3d` down the tree. Build boxes from faces (each panel: front, top, side at least; the plywood edge visible). `backface-visibility` as needed. Everything animated is driven from `renderVals()` as `transform` strings and opacities computed from `p` (pure functions of `p`, `seg`, pointer). No CSS transitions on the scroll-driven transforms (they fight the scroll); a short transition on colour for the "light up" in chapter 5 is fine.
- **Pointer.** On desktop the scene turns a few degrees with the pointer (`onMouseMove` on the stage). Small and smooth; it must not make text move.
- **Reduced motion.** While `matchMedia('(prefers-reduced-motion: reduce)')` matches: no pointer turning, no ambient drift, jumps instead of smooth scrolling, and `p` snaps to the nearest key frame so the scene shows finished states only. Listen for its `change`.
- **Performance.** `renderVals()` runs on every scroll event: keep it light (no layout reads, no big allocations beyond the lists). Aim for at most about 350 elements in the scene.
- **Chapter text.** All six chapter texts are in the markup, stacked in the same place, each faded and shifted by its own values from `renderVals()`; only the current one is readable and clickable (`visibility`/`pointer-events` by hole, and `aria-hidden` for the others).

## 6. Rules of the store (do not break these)

- The name on the site is `KP`. `Krishna Ply` may appear once as what it stands for.
- Every sample product and price says it is a demo ("demo price", "Demo products…"). Money is rupees with the `₹` sign, per pack.
- State only what is known. **No** stock figures, delivery times or promises, "free delivery", "popular", "best", "recommended", "top rated", reviews, ratings, sales counts, certifications, discounts or countdowns. No "seller" anything: it is one store.
- No invented brands or photographs. Drawings are drawings.
- Nothing dangerous or restricted is shown.

## 7. Render it and look at it

From a shell (Git Bash), with your folder name in place of `X`:

```
cd "C:/Users/DELL/AppData/Local/Temp/claude/s/744031043694/scratchpad/kp2" && node shoot.cjs X/Landing.dc.html X/shots
```

(`… X/shots quick` renders only the 11 desktop key frames, for fast loops.) It writes pictures into `X/shots` (see the top of `shoot.cjs` for the names), two contact sheets, and prints console errors, `[dc]` template errors (a hole that is an expression or resolves to nothing) and automatic findings (small text, clipped text, controls under 44 px, text outside the frame). **Open the pictures with the Read tool and look at them**: the contact sheets for the whole, and single pictures at full size for detail. A render with `PROBLEMS` is not finished.

`KP2/reference/shots/d-at-0.png` shows the first design (flat, no 3D) for the palette and type in use.

## 8. What "good" means here (use it to judge your own pictures)

1. At p=0, within a second, it is clear this is a hardware store called KP, what to do next (search, browse, scroll), and it looks nothing like a marketplace.
2. The thing in the middle is unmistakably a **3D cabinet**: solid, correctly shaded, parts meet without gaps or z-fighting, nothing pokes through anything.
3. Each key frame shows its fitting clearly (a hinge looks like a concealed hinge, a slide like a slide, a hex bolt like a hex bolt), in orange, and the half-way frames (0.5, 1.5, 2.5, 3.5, 4.5) show parts in flight, not a mess.
4. The 50 bolts can actually be counted: 5 rows of 10.
5. Type is big, confident and readable; text never sits on a busy part of the scene; nothing is clipped, overlapping or under 14 px.
6. The phone frames work as designed, not as a squeezed desktop.
7. The shopping page after the story is tidy and belongs to the same design.
8. The file obeys every format rule in section 5 and every store rule in section 6.
