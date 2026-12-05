/*
 * Card Description Language (CDL) parser.
 *
 * Turns a plain-text card description into a list of fully resolved card
 * models that the renderer can draw. See docs.html for the language guide.
 *
 * Works as a classic browser script (exposes window.CardLang) and as a
 * CommonJS module (for the Node tests), so the app runs straight from disk
 * without a build step or a web server.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------------
  // Built-in colours. Order matters: it is the order of the score boxes
  // when `score auto` is used.
  // ---------------------------------------------------------------------
  var BUILTIN_COLORS = [
    ['red', '#d42a30', '#d42a30'],
    ['yellow', '#f4c300', '#e3ad00'],
    ['green', '#2f8a3f', '#2f8a3f'],
    ['blue', '#1f4b9c', '#1f4b9c'],
    ['purple', '#7a3e9d', '#7a3e9d'],
    ['orange', '#ee7a1d', '#e06d10'],
    ['pink', '#e04f8f', '#d63f80'],
    ['teal', '#14918f', '#14918f'],
    ['brown', '#8a5a2b', '#8a5a2b'],
    ['grey', '#7a7f87', '#6b7078'],
    ['black', '#222222', '#222222'],
    ['white', '#ececec', '#4a4a4a']
  ];
  // A cell may be split into at most this many colours (e.g. red/blue).
  var MAX_CELL_COLORS = 4;
  var COLOR_ALIASES = { gray: 'grey', violet: 'purple' };

  var LANGS = {
    nl: { crosses: 'Kruisjes', points: 'Punten', penalty: 'Elke mislukte worp: {n}', score: 'Score' },
    en: { crosses: 'Crosses', points: 'Points', penalty: 'Each failed throw: {n}', score: 'Score' },
    de: { crosses: 'Kreuze', points: 'Punkte', penalty: 'Jeder Fehlwurf: {n}', score: 'Summe' }
  };

  var DEFAULTS = {
    lang: 'nl',
    penalties: 4,
    penalty: 5,
    scoring: { mode: 'auto' },
    score: { mode: 'auto' },
    arrows: true,
    width: null, // null = automatic: same cell size as a classic 148 mm card
    copies: 1,
    seed: null,
    labels: {}
  };

  var SETTING_KEYS = ['card', 'title', 'lang', 'penalties', 'penalty', 'scoring', 'score',
    'label', 'labels', 'color', 'colour', 'seed', 'copies', 'arrows', 'width', 'row'];

  // ---------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function normHex(h) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h);
    if (!m) return null;
    var s = m[1].toLowerCase();
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    return '#' + s;
  }

  function levenshtein(a, b) {
    var dp = [];
    for (var i = 0; i <= a.length; i++) { dp[i] = [i]; }
    for (var j = 1; j <= b.length; j++) dp[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      for (j = 1; j <= b.length; j++) {
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return dp[a.length][b.length];
  }

  function suggest(word, candidates) {
    var best = null, bestD = 3;
    candidates.forEach(function (c) {
      var d = levenshtein(word.toLowerCase(), c);
      if (d < bestD) { bestD = d; best = c; }
    });
    return best ? ' Did you mean "' + best + '"?' : '';
  }

  // Deterministic PRNG so a description always renders the same card.
  function hashString(s) {
    var h = 1779033703 ^ s.length;
    for (var i = 0; i < s.length; i++) {
      h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Strip a trailing comment. `#` starts a comment when it is at the start of
  // the line or preceded by whitespace and not followed by a hex colour.
  function stripComment(line) {
    var inQ = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') inQ = !inQ;
      if (inQ) continue;
      if (ch === '/' && line[i + 1] === '/' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
      if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        if (!line.slice(0, i).trim()) return '';
        var rest = line.slice(i);
        if (/^#([0-9a-f]{3}|[0-9a-f]{6})(?![0-9a-z_])/i.test(rest)) continue; // hex colour
        return line.slice(0, i);
      }
    }
    return line;
  }

  // Split into tokens: quoted strings, parentheses, and bare words.
  function tokenize(text, lineNo, errors) {
    var tokens = [];
    var re = /"([^"]*)"|\(|\)|[^\s()"]+|"/g, m;
    while ((m = re.exec(text))) {
      if (m[0] === '"') {
        errors.push({ line: lineNo, message: 'Unclosed quote: text cells must be written like "A".' });
        break;
      }
      if (m[1] !== undefined) tokens.push({ kind: 'text', value: m[1] });
      else if (m[0] === '(' || m[0] === ')') tokens.push({ kind: m[0] });
      else tokens.push({ kind: 'word', value: m[0] });
    }
    return tokens;
  }

  function parseUnquoted(rest) {
    var t = rest.trim();
    var m = /^"([^"]*)"$/.exec(t);
    return m ? m[1] : t;
  }

  // ---------------------------------------------------------------------
  // Parser
  // ---------------------------------------------------------------------
  function parse(source) {
    var errors = [];
    var warnings = [];
    var lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');

    var global = { settings: clone(DEFAULTS), colorDefs: [] };
    var preambleRows = [];
    var preambleTitle = null;
    var cards = []; // raw cards
    var current = null; // raw card being built (null while in preamble)

    function err(line, msg) { errors.push({ line: line, message: msg }); }
    function warn(line, msg) { warnings.push({ line: line, message: msg }); }

    function target() { return current ? current : global; }

    for (var li = 0; li < lines.length; li++) {
      var lineNo = li + 1;
      var line = stripComment(lines[li]).trim();
      if (!line) continue;

      var sp = line.search(/[\s:]/);
      var key = (sp < 0 ? line : line.slice(0, sp)).toLowerCase();
      var rest = sp < 0 ? '' : line.slice(sp);
      if (key !== 'row') rest = rest.trim();

      var tgt = target();
      var s = tgt.settings;

      switch (key) {
        case 'card':
          current = { title: rest ? parseUnquoted(rest) : null, settings: { labels: {} },
            colorDefs: [], rows: [], line: lineNo };
          cards.push(current);
          break;

        case 'title':
          if (!rest) { err(lineNo, '"title" needs a name, e.g. title "My card".'); break; }
          if (current) current.title = parseUnquoted(rest); else preambleTitle = parseUnquoted(rest);
          break;

        case 'row': {
          var row = parseRow(rest, lineNo, err);
          if (row) {
            if (current) current.rows.push(row); else preambleRows.push(row);
          }
          break;
        }

        case 'lang':
        case 'language': {
          var lg = rest.toLowerCase();
          if (!LANGS[lg]) { err(lineNo, 'Unknown language "' + rest + '". Use one of: ' + Object.keys(LANGS).join(', ') + '.'); break; }
          s.lang = lg;
          break;
        }

        case 'penalties': {
          var n = parseInt(rest, 10);
          if (!/^\d+$/.test(rest) || n > 20) { err(lineNo, '"penalties" needs a whole number from 0 to 20 (the number of penalty boxes).'); break; }
          s.penalties = n;
          break;
        }

        case 'penalty': {
          if (!/^[-+]?\d+$/.test(rest)) { err(lineNo, '"penalty" needs a number, e.g. penalty 5 (each box costs 5 points).'); break; }
          s.penalty = Math.abs(parseInt(rest, 10));
          break;
        }

        case 'scoring': {
          var sw = rest.split(/[\s,]+/).filter(Boolean);
          if (!sw.length) { err(lineNo, '"scoring" needs auto, none, a number or a list of points.'); break; }
          if (sw.length === 1 && /^(auto|none|off)$/i.test(sw[0])) {
            s.scoring = { mode: sw[0].toLowerCase() === 'auto' ? 'auto' : 'none' };
          } else if (sw.length === 1 && /^\d+$/.test(sw[0])) {
            var c = parseInt(sw[0], 10);
            if (c < 1 || c > 30) { err(lineNo, '"scoring ' + c + '": the number of columns must be 1 to 30.'); break; }
            s.scoring = { mode: 'count', count: c };
          } else if (sw.every(function (w) { return /^-?\d+$/.test(w); })) {
            if (sw.length > 30) { err(lineNo, '"scoring": at most 30 columns.'); break; }
            s.scoring = { mode: 'list', points: sw.map(Number) };
          } else {
            err(lineNo, '"scoring" accepts: auto, none, a column count (e.g. 12) or a list of points (e.g. 1 3 6 10 15).');
          }
          break;
        }

        case 'score': {
          var cw = rest.split(/[\s,]+/).filter(Boolean);
          if (!cw.length) { err(lineNo, '"score" needs auto, none or a list of colours.'); break; }
          if (cw.length === 1 && /^(auto|none|off)$/i.test(cw[0])) {
            s.score = { mode: cw[0].toLowerCase() === 'auto' ? 'auto' : 'none' };
          } else {
            s.score = { mode: 'list', colors: cw, line: lineNo };
          }
          break;
        }

        case 'label':
        case 'labels': {
          var lm = /^(\w+)\s+(.+)$/.exec(rest);
          var lkeys = ['crosses', 'points', 'penalty', 'score'];
          if (!lm || lkeys.indexOf(lm[1].toLowerCase()) < 0) {
            err(lineNo, '"label" is written as: label <crosses|points|penalty|score> "text".');
            break;
          }
          s.labels[lm[1].toLowerCase()] = parseUnquoted(lm[2]);
          break;
        }

        case 'color':
        case 'colour': {
          var parts = rest.split(/\s+/).filter(Boolean);
          var name = (parts[0] || '').toLowerCase();
          if (parts.length < 2 || parts.length > 3 || !/^[a-z][a-z0-9_-]*$/.test(name)) {
            err(lineNo, '"color" is written as: color <name> <#hex> [<#text-hex>], e.g. color purple #7a3e9d.');
            break;
          }
          var main = normHex(parts[1]);
          var txt = parts[2] ? normHex(parts[2]) : main;
          if (!main || !txt) { err(lineNo, 'Colours must be hex codes like #d42a30 or #f00.'); break; }
          if (/^(auto|none|off|shuffle|row|lock)$/.test(name)) { err(lineNo, '"' + name + '" is a reserved word and cannot be a colour name.'); break; }
          tgt.colorDefs.push([name, main, txt]);
          break;
        }

        case 'seed':
          if (!rest) { err(lineNo, '"seed" needs a value, e.g. seed 42.'); break; }
          s.seed = parseUnquoted(rest);
          break;

        case 'copies': {
          if (!/^\d+$/.test(rest) || +rest < 1 || +rest > 100) { err(lineNo, '"copies" needs a whole number from 1 to 100.'); break; }
          s.copies = parseInt(rest, 10);
          break;
        }

        case 'arrows': {
          var a = rest.toLowerCase();
          if (/^(on|yes|true)$/.test(a)) s.arrows = true;
          else if (/^(off|no|false)$/.test(a)) s.arrows = false;
          else err(lineNo, '"arrows" must be on or off.');
          break;
        }

        case 'width': {
          var wm = /^(\d+(?:\.\d+)?)\s*(mm|cm|in)?$/i.exec(rest);
          if (!wm) { err(lineNo, '"width" needs a size like 148mm, 15cm or 6in.'); break; }
          var v = parseFloat(wm[1]), u = (wm[2] || 'mm').toLowerCase();
          var mm = u === 'cm' ? v * 10 : u === 'in' ? v * 25.4 : v;
          if (mm < 30 || mm > 600) { err(lineNo, '"width" must be between 30mm and 600mm.'); break; }
          s.width = { value: v, unit: u, mm: mm };
          break;
        }

        default:
          err(lineNo, 'Unknown command "' + key + '".' + suggest(key, SETTING_KEYS) +
            ' Each line starts with a command such as row, card, lang, penalties, scoring, score, color, label, seed, copies, arrows or width.');
      }
    }

    // Build the implicit first card from rows written before any `card` line.
    if (preambleRows.length) {
      cards.unshift({ title: preambleTitle, settings: { labels: {} }, colorDefs: [], rows: preambleRows, line: preambleRows[0].line, implicit: true });
    }

    var out = [];
    cards.forEach(function (raw, idx) {
      var card = finalizeCard(raw, idx, global, err, warn);
      if (card) out.push(card);
    });
    if (!out.length && !errors.length) {
      warnings.push({ line: 0, message: 'Nothing to draw yet: add a row, e.g.  row red: 2-12' });
    }

    errors.sort(function (a, b) { return a.line - b.line; });
    warnings.sort(function (a, b) { return a.line - b.line; });
    return { cards: out, errors: errors, warnings: warnings };
  }

  // Parse the body of a `row` line into an item tree.
  function parseRow(rest, lineNo, err) {
    // The first ':' is a purely cosmetic separator between options and cells.
    var body = rest.replace(':', ' ');
    var localErrors = [];
    var tokens = tokenize(body, lineNo, localErrors);
    localErrors.forEach(function (e) { err(e.line, e.message); });

    var row = { line: lineNo, lock: undefined, items: [], colorRefs: [] };
    var pendingColor = null;
    var stack = [row.items];
    var colorState = [null];
    var pos = 0;

    while (pos < tokens.length) {
      var t = tokens[pos++];
      var list = stack[stack.length - 1];
      var color = colorState[colorState.length - 1];

      if (t.kind === '(') {
        err(lineNo, 'Unexpected "(" - parentheses are only used as shuffle( ... ).');
        continue;
      }
      if (t.kind === ')') {
        if (stack.length === 1) { err(lineNo, 'Unexpected ")" without a matching shuffle(.'); continue; }
        stack.pop(); colorState.pop();
        continue;
      }
      if (t.kind === 'text') {
        if (!t.value.length) { list.push({ type: 'cell', text: '', color: color, line: lineNo }); pendingColor = null; continue; }
        list.push({ type: 'cell', text: t.value, color: color, line: lineNo });
        pendingColor = null;
        continue;
      }

      var w = t.value;
      var lw = w.toLowerCase();

      if (w === '|' || w === ',' ) continue;

      if (lw === 'shuffle') {
        if (!tokens[pos] || tokens[pos].kind !== '(') { err(lineNo, '"shuffle" must be followed by parentheses: shuffle(2-12).'); continue; }
        pos++;
        var group = { type: 'shuffle', items: [], line: lineNo };
        list.push(group);
        stack.push(group.items);
        colorState.push(color);
        continue;
      }

      var opt = /^(lock)=(.*)$/i.exec(w);
      if (opt) {
        var val = opt[2].toLowerCase();
        if (!val) { err(lineNo, '"lock=" needs a colour or none, e.g. lock=red.'); continue; }
        if (val.indexOf('/') >= 0) { err(lineNo, '"lock=' + val + '": a lock has a single colour, e.g. lock=red.'); continue; }
        row.lock = val;
        continue;
      }
      if (/^\w+=/.test(w)) { err(lineNo, 'Unknown row option "' + w.split('=')[0] + '". The only row option is lock=<colour|none>.'); continue; }

      var rm = /^(\d+)(?:-|\.\.)(\d+)$/.exec(w);
      if (rm) {
        var a = parseInt(rm[1], 10), b = parseInt(rm[2], 10);
        if (Math.abs(a - b) > 99) { err(lineNo, 'Range ' + w + ' is too long (max 100 numbers).'); continue; }
        var step = a <= b ? 1 : -1;
        for (var n = a; ; n += step) {
          list.push({ type: 'cell', text: String(n), num: n, color: color, line: lineNo });
          if (n === b) break;
        }
        pendingColor = null;
        continue;
      }
      if (/^\d+$/.test(w)) {
        list.push({ type: 'cell', text: String(parseInt(w, 10)), num: parseInt(w, 10), color: color, line: lineNo });
        pendingColor = null;
        continue;
      }
      if (/^[a-z#][a-z0-9_#-]*(\/[a-z#][a-z0-9_#-]*)*$/i.test(w)) {
        // A colour word (resolved later, once all `color` definitions are known).
        // red/blue makes multicolour cells, split into equal vertical stripes.
        var parts = lw.split('/');
        if (parts.length > MAX_CELL_COLORS) {
          err(lineNo, '"' + w + '": a cell can have at most ' + MAX_CELL_COLORS + ' colours.');
          continue;
        }
        colorState[colorState.length - 1] = lw;
        parts.forEach(function (p) { row.colorRefs.push(p); });
        pendingColor = lw;
        continue;
      }
      err(lineNo, 'Cannot understand "' + w + '" in row. Expected numbers (7), ranges (2-12), colours (red or red/blue), "text" or shuffle(...).');
    }
    if (stack.length > 1) err(lineNo, 'shuffle( is missing its closing ")".');
    row.trailingColor = pendingColor;
    return row;
  }

  function buildPalette(defLists) {
    var map = new Map();
    BUILTIN_COLORS.forEach(function (c) { map.set(c[0], { name: c[0], main: c[1], text: c[2] }); });
    defLists.forEach(function (defs) {
      defs.forEach(function (d) { map.set(d[0], { name: d[0], main: d[1], text: d[2] }); });
    });
    return map;
  }

  function finalizeCard(raw, idx, global, err, warn) {
    // Merge global settings with card-local settings that were explicitly set.
    var settings = clone(global.settings);
    var local = raw.settings;
    Object.keys(local).forEach(function (k) {
      if (k !== 'labels') settings[k] = local[k];
    });
    settings.labels = Object.assign({}, global.settings.labels, local.labels);

    var palette = buildPalette([global.colorDefs, raw.colorDefs]);
    var order = Array.from(palette.keys());
    var title = raw.title || ('Card ' + (idx + 1));

    function resolveColor(name, line) {
      if (!name) return null;
      if (name.indexOf('/') >= 0) {
        err(line, '"' + name + '": only cells can have several colours; use a single colour here.');
        return undefined;
      }
      var n = COLOR_ALIASES[name] || name;
      if (palette.has(n)) return palette.get(n);
      var hex = normHex(n);
      if (hex) {
        if (!palette.has(hex)) { palette.set(hex, { name: hex, main: hex, text: hex }); order.push(hex); }
        return palette.get(hex);
      }
      err(line, 'Unknown colour "' + name + '".' + suggest(name, order.filter(function (o) { return o[0] !== '#'; })) +
        ' Define it first with: color ' + name + ' #rrggbb');
      return undefined;
    }

    var seedBase = settings.seed !== null && settings.seed !== undefined ? String(settings.seed) : 'card-' + (idx + 1);
    var rand = mulberry32(hashString(seedBase));

    function expand(items, out) {
      items.forEach(function (it) {
        if (it.type === 'cell') out.push(it);
        else {
          var inner = [];
          expand(it.items, inner);
          for (var i = inner.length - 1; i > 0; i--) {
            var j = Math.floor(rand() * (i + 1));
            var tmp = inner[i]; inner[i] = inner[j]; inner[j] = tmp;
          }
          inner.forEach(function (c) { out.push(c); });
        }
      });
    }

    if (!raw.rows.length) {
      err(raw.line, 'Card "' + title + '" has no rows. Add at least one, e.g.  row red: 2-12');
      return null;
    }

    var ok = true;
    var rows = raw.rows.map(function (r, ri) {
      var refsOk = true;
      r.colorRefs.forEach(function (name) { if (!resolveColor(name, r.line)) refsOk = false; });
      if (!refsOk) { ok = false; return null; }
      if (r.trailingColor) warn(r.line, 'Colour "' + r.trailingColor + '" at the end of row ' + (ri + 1) + ' has no cells after it, so it does nothing.');
      var flat = [];
      expand(r.items, flat);
      if (!flat.length) { err(r.line, 'This row has no cells. Add numbers, e.g.  row red: 2-12'); ok = false; }
      var cells = flat.map(function (c, ci) {
        if (!c.color) {
          err(c.line, 'Cell "' + c.text + '" (cell ' + (ci + 1) + ' of row ' + (ri + 1) + ') has no colour. Put a colour before it, e.g.  row red: 2-12');
          ok = false;
          return null;
        }
        var cols = c.color.split('/').map(function (name) { return resolveColor(name, c.line); });
        if (cols.some(function (x) { return !x; })) { ok = false; return null; }
        // `color` is the first (leftmost) colour; `colors` lists every stripe.
        return { text: c.text, num: c.num, color: cols[0], colors: cols };
      });
      var lock = null;
      if (r.lock === 'none' || r.lock === 'off') lock = null;
      else if (r.lock) { lock = resolveColor(r.lock, r.line) || null; if (!lock) ok = false; }
      else if (cells.length && cells[cells.length - 1]) {
        var lastCols = cells[cells.length - 1].colors;
        lock = lastCols[lastCols.length - 1]; // the stripe next to the lock
      }

      // Friendly warnings (never block rendering).
      var nums = flat.filter(function (c) { return typeof c.num === 'number'; }).map(function (c) { return c.num; });
      var outOfRange = nums.filter(function (n) { return n < 2 || n > 12; });
      if (outOfRange.length) warn(r.line, 'Row ' + (ri + 1) + ' contains ' + outOfRange.join(', ') + ', which two dice can never roll (sums are 2-12).');
      var seen = {}, dups = [];
      nums.forEach(function (n) { if (seen[n] && dups.indexOf(n) < 0) dups.push(n); seen[n] = true; });
      if (dups.length) warn(r.line, 'Row ' + (ri + 1) + ' repeats ' + dups.join(', ') + '.');
      if (flat.length > 20) warn(r.line, 'Row ' + (ri + 1) + ' has ' + flat.length + ' cells; the card will get very wide.');

      return { cells: cells, lock: lock, line: r.line };
    });
    if (!ok) return null;

    var maxCells = Math.max.apply(null, rows.map(function (r) { return r.cells.length; }));

    // Scoring table.
    var scoring = null;
    var sc = settings.scoring;
    function tri(n) { return n * (n + 1) / 2; }
    if (sc.mode === 'auto' || sc.mode === 'count') {
      var count = sc.mode === 'auto' ? Math.min(30, maxCells + 1) : sc.count;
      scoring = [];
      for (var i = 1; i <= count; i++) scoring.push(tri(i));
    } else if (sc.mode === 'list') {
      scoring = sc.points.slice();
    }

    // Score boxes.
    var scoreColors = [];
    if (settings.score.mode === 'auto') {
      var used = {};
      rows.forEach(function (r) {
        r.cells.forEach(function (c) { c.colors.forEach(function (col) { used[col.name] = true; }); });
      });
      order.forEach(function (n) { if (used[n]) scoreColors.push(palette.get(n)); });
    } else if (settings.score.mode === 'list') {
      settings.score.colors.forEach(function (n) {
        var col = resolveColor(n.toLowerCase(), settings.score.line);
        if (col) scoreColors.push(col);
      });
    }

    var lang = LANGS[settings.lang];
    var labels = {
      crosses: settings.labels.crosses != null ? settings.labels.crosses : lang.crosses,
      points: settings.labels.points != null ? settings.labels.points : lang.points,
      penalty: (settings.labels.penalty != null ? settings.labels.penalty : lang.penalty).replace(/\{n\}/g, '-' + settings.penalty),
      score: settings.labels.score != null ? settings.labels.score : lang.score
    };

    return {
      title: title,
      rows: rows,
      scoring: scoring,
      scoreColors: scoreColors,
      penalties: settings.penalties,
      penalty: settings.penalty,
      labels: labels,
      arrows: settings.arrows,
      widthMm: settings.width ? settings.width.mm : null,
      copies: settings.copies,
      seed: seedBase
    };
  }

  var api = {
    parse: parse,
    BUILTIN_COLORS: BUILTIN_COLORS,
    COLOR_ALIASES: COLOR_ALIASES,
    LANGS: LANGS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CardLang = api;
})(typeof window !== 'undefined' ? window : globalThis);
