# Score Card Creator

A static, client-side web app that draws printable score cards for Qwixx-style dice games
from a small text language.

```
row red:    2-12
row yellow: 2-12
row green:  12-2
row blue:   12-2
```

That is the whole classic card. Mixed colours, shuffled numbers, custom colours, other
languages, several cards at once and more are all a line or two away:

```
row: yellow 2-4 | blue 5 6 | green 7-10 | red 11 12
row red: shuffle(2-12)
```

## Using it

Open `index.html` in a browser. There is no build step, no server and no dependencies:
it also works straight from disk, offline.

- Type a description on the left; the preview updates as you type.
- **Examples** loads ready-made cards, including the three standard cards (classic,
  mixed colours, shuffled numbers).
- **Print cards** prints every card at its real size on A4 (a classic card is 148 mm wide).
- **SVG** / **PNG** under each preview download a single card (PNG at 300 dpi).
- **Copy share link** puts the whole description in the URL.
- **Save .txt** / **Open .txt** store descriptions as files; the last one is also kept in
  the browser.

## The language

The full guide, with live examples, a settings reference, a formal grammar and a cheat
sheet, is in [`docs.html`](docs.html) (the **Language docs** button in the app).

Quick reference:

```
# comment                          // also a comment
card "Name"                        start a new card (optional)
row red: 2-12                      red cells 2…12, lock in red
row green: 12-2                    counting down
row: yellow 2-4 | blue 5 6 | red 7-12      mixed colours ( | is optional)
row red: 10 6 2 8 3 4 12 5 9 7 11  any order
row red: shuffle(2-12)             random but repeatable order (see seed)
row: shuffle(red 2-6 blue 7-12)    shuffle colours and numbers together
row: red/blue 2-12                 multicolour cells (up to 4: black/grey/white)
row red: 2-12 "★" ""               text cell and empty cell
row red lock=none: 2-12            no lock     (lock=blue: blue lock)
row #ff6f00: 2-12                  hex colour

color mint #2bb39b [#text]         new or changed colour
lang nl | en | de                  card language   (default nl)
label penalty "Missed {n}"         replace a text (crosses/points/penalty/score)
scoring auto | none | 12 | 1 3 6 10 ...    points table
penalties 4                        number of penalty boxes
penalty 5                          points per penalty box
score auto | none | red blue ...   colour boxes in the score line
seed 42                            pick a different random shuffle
arrows on | off                    start triangles
width 148mm                        fixed printed width (default: automatic)
copies 4                           copies to print
```

## Project layout

| File | Purpose |
| --- | --- |
| `index.html`, `style.css` | The editor page |
| `docs.html`, `docs.css` | Language guide; its examples are rendered live |
| `js/parser.js` | Parses a description into card models, with errors and warnings |
| `js/render.js` | Draws a card model as SVG |
| `js/examples.js` | The examples in the menu |
| `js/app.js` | Editor, preview, sharing, export and printing |
| `tests/parser.test.js` | Tests for the parser and renderer |

The scripts are plain classic scripts (no modules) so the page works from `file://`.
`parser.js` and `render.js` also load in Node for the tests.

## Tests

```
npm test        # or: node --test tests/parser.test.js
```

## Hosting

Any static host works. For GitHub Pages, enable Pages for the branch in the repository
settings; `index.html` is at the root.
