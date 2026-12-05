// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { parse } = require('../js/parser.js');
const { renderCard } = require('../js/render.js');
const EXAMPLES = require('../js/examples.js');

const texts = (row) => row.cells.map((c) => c.text);
const colors = (row) => row.cells.map((c) => c.color.name);

test('classic card', () => {
  const r = parse('row red: 2-12\nrow yellow: 2-12\nrow green: 12-2\nrow blue: 12-2');
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.cards.length, 1);
  const c = r.cards[0];
  assert.deepStrictEqual(texts(c.rows[0]), ['2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  assert.deepStrictEqual(texts(c.rows[2]), ['12', '11', '10', '9', '8', '7', '6', '5', '4', '3', '2']);
  assert.deepStrictEqual(c.scoring, [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78]);
  assert.deepStrictEqual(c.scoreColors.map((x) => x.name), ['red', 'yellow', 'green', 'blue']);
  assert.strictEqual(c.labels.penalty, 'Elke mislukte worp: -5');
  assert.strictEqual(c.penalties, 4);
});

test('mixed colours, colon optional, lock follows last cell', () => {
  const r = parse('row yellow 2-4 | blue 5 6 | green 7-10 | red 11 12');
  assert.deepStrictEqual(r.errors, []);
  const row = r.cards[0].rows[0];
  assert.deepStrictEqual(colors(row).slice(0, 6), ['yellow', 'yellow', 'yellow', 'blue', 'blue', 'green']);
  assert.strictEqual(row.lock.name, 'red');
  // score boxes follow palette order, not appearance order
  assert.deepStrictEqual(r.cards[0].scoreColors.map((x) => x.name), ['red', 'yellow', 'green', 'blue']);
});

test('lock option', () => {
  const r = parse('row red lock=none: 2-12\nrow red: 2-12 lock=blue');
  assert.strictEqual(r.cards[0].rows[0].lock, null);
  assert.strictEqual(r.cards[0].rows[1].lock.name, 'blue');
});

test('shuffle is deterministic, keeps cells, depends on seed', () => {
  const src = 'seed 1\nrow red: shuffle(2-12)\nrow blue: shuffle(2-12)';
  const a = parse(src).cards[0];
  const b = parse(src).cards[0];
  assert.deepStrictEqual(texts(a.rows[0]), texts(b.rows[0]));
  assert.deepStrictEqual(texts(a.rows[0]).map(Number).sort((x, y) => x - y), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.notDeepStrictEqual(texts(a.rows[0]), texts(a.rows[1]));
  const c = parse(src.replace('seed 1', 'seed 2')).cards[0];
  assert.notDeepStrictEqual(texts(a.rows[0]), texts(c.rows[0]));
});

test('shuffle keeps colours per cell and restores colour after group', () => {
  const r = parse('seed x\nrow red: 2 shuffle(blue 3 4 green 5) 6');
  assert.deepStrictEqual(r.errors, []);
  const row = r.cards[0].rows[0];
  assert.strictEqual(row.cells[0].color.name, 'red');
  assert.strictEqual(row.cells[4].color.name, 'red');
  const byText = Object.fromEntries(row.cells.map((c) => [c.text, c.color.name]));
  assert.deepStrictEqual(byText, { 2: 'red', 3: 'blue', 4: 'blue', 5: 'green', 6: 'red' });
});

test('text cells, hex colours and custom colours', () => {
  const r = parse('color mint #2bb39b #111\nrow mint: 2 "A" "" \nrow #f60: 3');
  assert.deepStrictEqual(r.errors, []);
  const c = r.cards[0];
  assert.deepStrictEqual(texts(c.rows[0]), ['2', 'A', '']);
  assert.strictEqual(c.rows[0].cells[0].color.text, '#111111');
  assert.strictEqual(c.rows[1].cells[0].color.main, '#ff6600');
  assert.deepStrictEqual(c.scoreColors.map((x) => x.name), ['mint', '#ff6600']);
});

test('settings: scoring, score, penalties, labels, lang', () => {
  const r = parse([
    'lang en', 'scoring 1 2 4', 'score blue red', 'penalties 2', 'penalty -10',
    'label score "Total"', 'label penalty "Miss {n}"', 'row red: 2-5', 'row blue: 5-2'
  ].join('\n'));
  assert.deepStrictEqual(r.errors, []);
  const c = r.cards[0];
  assert.deepStrictEqual(c.scoring, [1, 2, 4]);
  assert.deepStrictEqual(c.scoreColors.map((x) => x.name), ['blue', 'red']);
  assert.strictEqual(c.penalties, 2);
  assert.strictEqual(c.labels.penalty, 'Miss -10');
  assert.strictEqual(c.labels.score, 'Total');
  assert.strictEqual(c.labels.crosses, 'Crosses');
  assert.deepStrictEqual(parse('scoring 3\nrow red: 2').cards[0].scoring, [1, 3, 6]);
  assert.strictEqual(parse('scoring none\nrow red: 2').cards[0].scoring, null);
});

test('several cards: global defaults and local overrides', () => {
  const r = parse('penalties 3\ncard "A"\nrow red: 2\ncard "B"\npenalties 4\nrow red: 2\ncard\nrow red: 3');
  assert.deepStrictEqual(r.errors, []);
  assert.deepStrictEqual(r.cards.map((c) => c.title), ['A', 'B', 'Card 3']);
  assert.deepStrictEqual(r.cards.map((c) => c.penalties), [3, 4, 3]);
});

test('rows before first card form an implicit card', () => {
  const r = parse('title "Pre"\nrow red: 2\ncard "Next"\nrow blue: 2');
  assert.deepStrictEqual(r.cards.map((c) => c.title), ['Pre', 'Next']);
});

test('comments', () => {
  const r = parse('# hello\nrow red: 2-4 # trailing\n// slashes\nrow #00ff00: 2 // trailing');
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.cards[0].rows.length, 2);
  assert.strictEqual(r.cards[0].rows[1].cells[0].color.main, '#00ff00');
});

test('errors are reported with line numbers and suggestions', () => {
  const r = parse('row gren: 2-12\nrwo red: 2\nrow: 3\nrow red: shuffle(2 3\npenalties x');
  const lines = r.errors.map((e) => e.line);
  assert.deepStrictEqual(lines, [1, 2, 3, 4, 5]);
  assert.match(r.errors[0].message, /Did you mean "green"/);
  assert.match(r.errors[1].message, /Did you mean "row"/);
  assert.match(r.errors[2].message, /has no colour/);
  assert.match(r.errors[3].message, /closing/);
});

test('warnings for impossible and repeated numbers', () => {
  const r = parse('row red: 1 2 2 13');
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.warnings.length, 2);
});

test('all examples parse without problems and render', () => {
  for (const ex of EXAMPLES) {
    const r = parse(ex.source);
    assert.deepStrictEqual(r.errors, [], ex.id);
    assert.deepStrictEqual(r.warnings, [], ex.id);
    for (const c of r.cards) {
      const out = renderCard(c);
      assert.match(out.svg, /^<svg /);
      assert.ok(out.width > 0 && out.height > 0);
    }
  }
});

test('renderer escapes text', () => {
  const r = parse('row red: "<b>&"');
  const svg = renderCard(r.cards[0]).svg;
  assert.ok(svg.includes('&lt;b&gt;&amp;'));
  assert.ok(!svg.includes('<b>'));
});

test('physical size: classic card is 148 mm by default, width overrides', () => {
  const classic = parse('row red: 2-12\nrow yellow: 2-12\nrow green: 12-2\nrow blue: 12-2').cards[0];
  assert.ok(Math.abs(renderCard(classic).widthMm - 148) < 0.5);
  const small = parse('row red: 2-6').cards[0];
  assert.ok(renderCard(small).widthMm < 148);
  const fixed = parse('width 10cm\nrow red: 2-6').cards[0];
  assert.strictEqual(renderCard(fixed).widthMm, 100);
});

test('multicolour cells', () => {
  const r = parse('row: red 2 3 | red/blue 4 5 | black/grey/white 6');
  assert.deepStrictEqual(r.errors, []);
  const row = r.cards[0].rows[0];
  assert.deepStrictEqual(row.cells.map((c) => c.colors.map((x) => x.name).join('/')),
    ['red', 'red', 'red/blue', 'red/blue', 'black/grey/white']);
  assert.strictEqual(row.cells[2].color.name, 'red'); // first stripe
  assert.strictEqual(row.lock.name, 'white'); // rightmost stripe of the last cell
  assert.deepStrictEqual(r.cards[0].scoreColors.map((x) => x.name), ['red', 'blue', 'grey', 'black', 'white']);
});

test('multicolour cells: aliases, hex, custom colours and shuffle', () => {
  const r = parse('color mint #2bb39b\nseed 1\nrow: gray/#f00/mint 2 shuffle(red/blue 3-5)');
  assert.deepStrictEqual(r.errors, []);
  const cells = r.cards[0].rows[0].cells;
  assert.deepStrictEqual(cells[0].colors.map((x) => x.name), ['grey', '#ff0000', 'mint']);
  assert.ok(cells.slice(1).every((c) => c.colors.map((x) => x.name).join('/') === 'red/blue'));
});

test('multicolour cells: errors', () => {
  const r = parse('row: red/blu 2\nrow: red/blue/green/yellow/black 2\nrow red: 2 lock=red/blue');
  assert.deepStrictEqual(r.errors.map((e) => e.line), [1, 2, 2, 3]);
  assert.match(r.errors[0].message, /Did you mean "blue"/);
  assert.match(r.errors[1].message, /at most 4 colours/);
  assert.match(r.errors[3].message, /single colour/);
  const s = parse('score red/blue\nrow red: 2');
  assert.deepStrictEqual(s.errors.map((e) => e.line), [1]);
  assert.match(s.errors[0].message, /only cells/);
});

test('multicolour cells render as clipped stripes without ids', () => {
  const r = parse('row: red/blue 2');
  const svg = renderCard(r.cards[0]).svg;
  assert.strictEqual((svg.match(/<svg /g) || []).length, 3); // root + one viewport per stripe
  assert.ok(!/ id="/.test(svg));
  assert.ok(svg.includes('fill="#d42a30"') && svg.includes('fill="#1f4b9c"'));
});
