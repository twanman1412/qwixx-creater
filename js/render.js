/*
 * Card renderer: turns a card model (from CardLang.parse) into an SVG string.
 * Pure string building, no DOM needed, so it also runs under Node.
 */
(function (root) {
  'use strict';

  var FONT = "'Barlow Semi Condensed','Roboto Condensed','Arial Narrow','Helvetica Neue',Arial,sans-serif";

  // Layout constants (SVG user units). The SVG is scaled to the physical width
  // requested by the `width` setting when printing.
  var L = {
    pad: 18,          // outer margin of the card
    arrowW: 20,       // the black start triangle left of each row
    arrowGap: 2,
    bandPad: 7,       // coloured band around the cells
    cellW: 56,
    cellH: 64,
    cellGap: 4,
    cellR: 9,
    lockGap: 10,
    lockR: 21,
    rowGap: 8,
    numSize: 36,
    footGap: 14,
    tableH: 62,
    tableLabelW: 92,
    colW: 44,
    colGap: 6,
    penBox: 30,
    penGap: 7,
    scoreBandH: 70,
    scoreBoxH: 44
  };

  // Physical scale used when the description has no `width` setting: chosen so
  // the classic 4 x 11 card is exactly 148 mm (A6) wide.
  var MM_PER_UNIT = 148 / 962.48;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function hexToRgb(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function mix(h, withHex, t) {
    var a = hexToRgb(h), b = hexToRgb(withHex);
    var r = a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); });
    return '#' + r.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }

  // Colour for lines and outlines. Very light colours (e.g. white) would vanish
  // on the white card, so they use their darker text colour instead.
  function ink(color) {
    var c = hexToRgb(color.main);
    var lum = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
    return lum > 0.8 ? color.text : color.main;
  }

  // Rough text width estimate for layout (bold condensed-ish sans).
  function textW(s, size) { return String(s).length * size * 0.52; }

  function n(v) { return Math.round(v * 100) / 100; }

  function lockIcon(cx, cy, color) {
    var c = ink(color);
    var r = L.lockR;
    var out = '';
    out += '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + r + '" fill="#fff" stroke="' + c + '" stroke-width="3"/>';
    // Open shackle: left leg goes into the body, right leg is lifted.
    out += '<path d="M ' + n(cx - 6) + ' ' + n(cy - 1) + ' V ' + n(cy - 9) + ' a 6 6 0 0 1 12 0 V ' + n(cy - 6) +
      '" fill="none" stroke="' + c + '" stroke-width="3.2" stroke-linecap="round"/>';
    out += '<rect x="' + n(cx - 9) + '" y="' + n(cy - 2) + '" width="18" height="14" rx="2.5" fill="' + c + '"/>';
    out += '<circle cx="' + n(cx) + '" cy="' + n(cy + 4) + '" r="2.2" fill="#fff"/>';
    out += '<rect x="' + n(cx - 1) + '" y="' + n(cy + 4) + '" width="2" height="4.5" fill="#fff"/>';
    return out;
  }

  function renderCard(card) {
    var rows = card.rows;
    var maxCells = Math.max.apply(null, rows.map(function (r) { return r.cells.length; }));
    var bandX = L.pad + (card.arrows ? L.arrowW + L.arrowGap : 0);

    function bandWidth(r) {
      var w = L.bandPad + r.cells.length * (L.cellW + L.cellGap) - L.cellGap + L.bandPad;
      if (r.lock) w += L.lockGap - L.bandPad + L.lockR * 2 + L.bandPad + 2;
      return w;
    }
    var rowsW = Math.max.apply(null, rows.map(bandWidth));

    // --- footer measurements -------------------------------------------------
    var scoring = card.scoring;
    var penN = card.penalties;
    var penLabelSize = 17;
    var penBoxesW = penN ? penN * L.penBox + (penN - 1) * L.penGap : 0;
    var penW = penN ? Math.max(penBoxesW, textW(card.labels.penalty, penLabelSize)) : 0;
    var labelW = scoring ? Math.max(L.tableLabelW, textW(card.labels.crosses, 18) + 14, textW(card.labels.points, 18) + 14) : 0;
    var colW = L.colW;
    if (scoring) {
      var longest = 0;
      scoring.forEach(function (p, i) { longest = Math.max(longest, textW((i + 1) + 'x', 17), textW(p, 17)); });
      colW = Math.max(L.colW, longest + 12);
    }
    var tableW = scoring ? labelW + scoring.length * (colW + L.colGap) - L.colGap : 0;
    var footNeed = tableW + (scoring && penN ? 24 : 0) + penW;

    var innerLeft = bandX;
    var scoreBoxCount = card.scoreColors.length + (penN ? 1 : 0);
    var scoreNeed = Math.max(80, textW(card.labels.score, 20) + 20) + scoreBoxCount * (34 + 26) + 130;
    var contentW = Math.max(rowsW, footNeed, scoreNeed, 320);
    var W = innerLeft + contentW + L.pad;

    // --- vertical layout ---------------------------------------------------
    var rowH = L.cellH + L.bandPad * 2;
    var y = L.pad;
    var rowsTop = y;
    y += rows.length * rowH + (rows.length - 1) * L.rowGap;
    var footTop = y + L.footGap;
    var hasFoot = scoring || penN;
    if (hasFoot) y = footTop + L.tableH;
    var scoreTop = y + L.footGap;
    var showScore = card.scoreColors.length || penN;
    var H = showScore ? scoreTop + L.scoreBandH : y + L.pad;

    var s = [];
    s.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n(W) + ' ' + n(H) + '" width="' + n(W) + '" height="' + n(H) +
      '" font-family="' + esc(FONT) + '" font-weight="700">');
    s.push('<title>' + esc(card.title) + '</title>');
    s.push('<rect x="0.5" y="0.5" width="' + n(W - 1) + '" height="' + n(H - 1) + '" fill="#fff" stroke="#d6d6d6" stroke-width="1"/>');

    // --- rows ----------------------------------------------------------------
    rows.forEach(function (r, ri) {
      var top = rowsTop + ri * (rowH + L.rowGap);
      var cy = top + rowH / 2;
      var bw = bandWidth(r);
      var cellsX0 = bandX + L.bandPad;
      var lastCellEnd = cellsX0 + r.cells.length * (L.cellW + L.cellGap) - L.cellGap;

      // Background band segments, one per run of equally coloured cells.
      // Multicolour cells add one segment per stripe.
      var segs = [];
      r.cells.forEach(function (c, i) {
        var cx = cellsX0 + i * (L.cellW + L.cellGap);
        var x0 = i === 0 ? bandX : cx - L.cellGap / 2;
        var x1 = i === r.cells.length - 1 ? (r.lock ? lastCellEnd + L.cellGap / 2 : bandX + bw) : cx + L.cellW + L.cellGap / 2;
        var k = c.colors.length;
        c.colors.forEach(function (col, j) {
          var a = j === 0 ? x0 : cx + L.cellW * j / k;
          var b = j === k - 1 ? x1 : cx + L.cellW * (j + 1) / k;
          segs.push([a, b, col.main]);
        });
      });
      if (r.lock) segs.push([lastCellEnd + L.cellGap / 2, bandX + bw, r.lock.main]);
      var merged = [];
      segs.forEach(function (sg) {
        var last = merged[merged.length - 1];
        if (last && last[2] === sg[2]) last[1] = sg[1]; else merged.push(sg.slice());
      });
      merged.forEach(function (sg) {
        s.push('<rect x="' + n(sg[0]) + '" y="' + n(top) + '" width="' + n(sg[1] - sg[0] + 0.3) + '" height="' + rowH + '" fill="' + sg[2] + '"/>');
      });

      if (card.arrows) {
        s.push('<path d="M ' + L.pad + ' ' + n(cy - 15) + ' L ' + (L.pad + L.arrowW) + ' ' + n(cy) + ' L ' + L.pad + ' ' + n(cy + 15) + ' Z" fill="#1a1a1a"/>');
      }

      r.cells.forEach(function (c, i) {
        var x = cellsX0 + i * (L.cellW + L.cellGap);
        var cTop = top + L.bandPad;
        var rect = '<rect x="' + n(x) + '" y="' + n(cTop) + '" width="' + L.cellW + '" height="' + L.cellH + '" rx="' + L.cellR + '"';
        var text = function () { return ''; };
        if (c.text !== '') {
          var size = L.numSize;
          var tw = textW(c.text, size);
          var maxW = L.cellW - 8;
          var attrs = '';
          if (tw > maxW) attrs = ' textLength="' + maxW + '" lengthAdjust="spacingAndGlyphs"';
          text = function (fill) {
            return '<text x="' + n(x + L.cellW / 2) + '" y="' + n(cTop + L.cellH / 2 + size * 0.35) + '" font-size="' + size +
              '" text-anchor="middle" fill="' + fill + '"' + attrs + '>' + esc(c.text) + '</text>';
          };
        }
        var stroke = function (col) { return mix(ink(col), '#ffffff', 0.45); };
        if (c.colors.length === 1) {
          s.push(rect + ' fill="#fff" stroke="' + stroke(c.color) + '" stroke-width="2"/>');
          s.push(text(c.color.text));
          return;
        }
        // Multicolour cell: draw the outline and number once per colour, each
        // cut to its own vertical stripe by a nested <svg> viewport. (Nested
        // viewports clip without ids, so repeated cards on one page are safe.)
        s.push(rect + ' fill="#fff"/>');
        var k = c.colors.length, m = 2; // m: room for the stroke outside the cell
        c.colors.forEach(function (col, j) {
          var a = j === 0 ? x - m : x + L.cellW * j / k;
          var b = j === k - 1 ? x + L.cellW + m : x + L.cellW * (j + 1) / k;
          var vb = n(a) + ' ' + n(cTop - m) + ' ' + n(b - a) + ' ' + (L.cellH + 2 * m);
          s.push('<svg x="' + n(a) + '" y="' + n(cTop - m) + '" width="' + n(b - a) + '" height="' + (L.cellH + 2 * m) +
            '" viewBox="' + vb + '" overflow="hidden">' + rect + ' fill="none" stroke="' + stroke(col) + '" stroke-width="2"/>' +
            text(col.text) + '</svg>');
        });
      });

      if (r.lock) {
        var lcx = lastCellEnd + L.lockGap + L.lockR + 1;
        s.push('<line x1="' + n(lastCellEnd) + '" y1="' + n(cy) + '" x2="' + n(lcx - L.lockR) + '" y2="' + n(cy) + '" stroke="' +
          mix(ink(r.lock), '#000000', 0.25) + '" stroke-width="2"/>');
        s.push(lockIcon(lcx, cy, r.lock));
      }
    });

    // --- scoring table + penalties -----------------------------------------
    if (hasFoot) {
      var ft = footTop;
      if (scoring) {
        var lx = innerLeft;
        s.push('<text x="' + n(lx) + '" y="' + n(ft + 22) + '" font-size="18" fill="#333">' + esc(card.labels.crosses) + '</text>');
        s.push('<line x1="' + n(lx) + '" y1="' + n(ft + L.tableH / 2) + '" x2="' + n(lx + labelW - 14) + '" y2="' + n(ft + L.tableH / 2) +
          '" stroke="#999" stroke-width="1"/>');
        s.push('<text x="' + n(lx) + '" y="' + n(ft + L.tableH - 10) + '" font-size="18" fill="#333">' + esc(card.labels.points) + '</text>');
        scoring.forEach(function (p, i) {
          var x = lx + labelW + i * (colW + L.colGap);
          s.push('<rect x="' + n(x) + '" y="' + n(ft) + '" width="' + n(colW) + '" height="' + L.tableH + '" rx="7" fill="#fff" stroke="#9a9a9a" stroke-width="2"/>');
          s.push('<line x1="' + n(x + 6) + '" y1="' + n(ft + L.tableH / 2) + '" x2="' + n(x + colW - 6) + '" y2="' + n(ft + L.tableH / 2) +
            '" stroke="#9a9a9a" stroke-width="1"/>');
          s.push('<text x="' + n(x + colW / 2) + '" y="' + n(ft + 23) + '" font-size="17" text-anchor="middle" fill="#222">' + (i + 1) + 'x</text>');
          s.push('<text x="' + n(x + colW / 2) + '" y="' + n(ft + L.tableH - 9) + '" font-size="17" text-anchor="middle" fill="#222">' + esc(p) + '</text>');
        });
      }
      if (penN) {
        var pRight = innerLeft + contentW;
        s.push('<text x="' + n(pRight) + '" y="' + n(ft + 18) + '" font-size="' + penLabelSize + '" text-anchor="end" fill="#333">' + esc(card.labels.penalty) + '</text>');
        for (var k = 0; k < penN; k++) {
          var bx = pRight - penBoxesW + k * (L.penBox + L.penGap);
          s.push('<rect x="' + n(bx) + '" y="' + n(ft + L.tableH - L.penBox - 2) + '" width="' + L.penBox + '" height="' + L.penBox +
            '" rx="6" fill="#fff" stroke="#9a9a9a" stroke-width="2"/>');
        }
      }
    }

    // --- score line -----------------------------------------------------------
    if (showScore) {
      s.push('<rect x="1" y="' + n(scoreTop) + '" width="' + n(W - 2) + '" height="' + n(L.scoreBandH - 1) + '" fill="#e9eaeb"/>');
      var midY = scoreTop + L.scoreBandH / 2;
      var sx = innerLeft;
      s.push('<text x="' + n(sx) + '" y="' + n(midY + 7) + '" font-size="20" fill="#333">' + esc(card.labels.score) + '</text>');
      sx += Math.max(80, textW(card.labels.score, 20) + 20);
      var opW = 26;
      var boxes = card.scoreColors.length + (penN ? 1 : 0);
      var right = innerLeft + contentW;
      var totalMin = 130;
      var avail = right - sx - totalMin - opW * boxes;
      var bw = Math.max(34, Math.min(84, avail / Math.max(1, boxes)));
      var bTop = midY - L.scoreBoxH / 2;
      card.scoreColors.forEach(function (c, i) {
        if (i > 0) s.push('<text x="' + n(sx - opW / 2) + '" y="' + n(midY + 9) + '" font-size="26" text-anchor="middle" fill="#a3a5a8">+</text>');
        s.push('<rect x="' + n(sx) + '" y="' + n(bTop) + '" width="' + n(bw) + '" height="' + L.scoreBoxH + '" rx="8" fill="' + (ink(c) === c.main ? '#fff' : c.main) + '" stroke="' + ink(c) + '" stroke-width="3.5"/>');
        sx += bw + opW;
      });
      if (penN) {
        if (card.scoreColors.length) s.push('<text x="' + n(sx - opW / 2) + '" y="' + n(midY + 9) + '" font-size="26" text-anchor="middle" fill="#a3a5a8">&#8722;</text>');
        s.push('<rect x="' + n(sx) + '" y="' + n(bTop) + '" width="' + n(bw) + '" height="' + L.scoreBoxH + '" rx="8" fill="#fff" stroke="#b9bbbe" stroke-width="3.5"/>');
        sx += bw + opW;
      }
      s.push('<text x="' + n(sx - opW / 2) + '" y="' + n(midY + 9) + '" font-size="26" text-anchor="middle" fill="#a3a5a8">=</text>');
      var tW = Math.max(totalMin, right - sx);
      s.push('<rect x="' + n(sx) + '" y="' + n(bTop) + '" width="' + n(tW) + '" height="' + L.scoreBoxH + '" rx="9" fill="#fff" stroke="#1a1a1a" stroke-width="3.5"/>');
    }

    s.push('</svg>');
    var widthMm = card.widthMm || W * MM_PER_UNIT;
    return { svg: s.join(''), width: W, height: H, widthMm: widthMm, heightMm: widthMm * H / W };
  }

  var api = { renderCard: renderCard, MM_PER_UNIT: MM_PER_UNIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CardRender = api;
})(typeof window !== 'undefined' ? window : globalThis);
