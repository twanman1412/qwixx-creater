/* Wires the editor, live preview, examples, sharing, export and printing. */
(function () {
  'use strict';

  var STORAGE_KEY = 'scorecard-creator:source';
  var $ = function (id) { return document.getElementById(id); };
  var src = $('source'), gutter = $('gutter'), messages = $('messages'),
    preview = $('preview'), summary = $('summary'), printArea = $('printArea');

  var lastResult = null;

  // ---- helpers ------------------------------------------------------------
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function b64encode(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64decode(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function slug(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'card';
  }

  function download(name, blob) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function svgToPng(svg, w, h, scale) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = Math.round(w * scale); c.height = Math.round(h * scale);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('PNG export failed')); }, 'image/png');
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not load SVG')); };
      img.src = url;
    });
  }

  // ---- editor -------------------------------------------------------------
  function updateGutter(errorLines, warnLines) {
    var count = src.value.split('\n').length;
    var html = '';
    for (var i = 1; i <= count; i++) {
      var cls = errorLines[i] ? ' class="err"' : warnLines[i] ? ' class="warn"' : '';
      html += '<span' + cls + '>' + i + '</span>\n';
    }
    gutter.innerHTML = html;
    gutter.scrollTop = src.scrollTop;
  }

  function goToLine(line) {
    if (!line) return;
    var lines = src.value.split('\n');
    var start = 0;
    for (var i = 0; i < line - 1 && i < lines.length; i++) start += lines[i].length + 1;
    var end = start + (lines[line - 1] || '').length;
    src.focus();
    src.setSelectionRange(start, end);
    var lh = parseFloat(getComputedStyle(src).lineHeight) || 20;
    src.scrollTop = Math.max(0, (line - 4) * lh);
  }

  function renderMessages(result) {
    messages.innerHTML = '';
    var items = result.errors.map(function (e) { return ['error', e]; })
      .concat(result.warnings.map(function (w) { return ['warning', w]; }));
    if (!items.length) {
      messages.innerHTML = '<div class="msg ok">✓ No problems</div>';
      return;
    }
    items.forEach(function (it) {
      var d = document.createElement('button');
      d.type = 'button';
      d.className = 'msg ' + it[0];
      d.innerHTML = '<strong>' + (it[0] === 'error' ? 'Error' : 'Warning') + (it[1].line ? ' · line ' + it[1].line : '') +
        '</strong> <span></span>';
      d.querySelector('span').textContent = it[1].message;
      d.addEventListener('click', function () { goToLine(it[1].line); });
      messages.appendChild(d);
    });
  }

  function renderPreview(result) {
    preview.innerHTML = '';
    if (!result.cards.length) {
      preview.innerHTML = '<div class="empty">' + (result.errors.length
        ? 'Fix the errors on the left to see your card.'
        : 'Start typing, e.g. <code>row red: 2-12</code>, or load an example.') + '</div>';
    }
    result.cards.forEach(function (card) {
      var r = CardRender.renderCard(card);
      var fig = document.createElement('figure');
      fig.className = 'card';
      var cap = document.createElement('figcaption');
      var name = document.createElement('span');
      name.className = 'card-title';
      name.textContent = card.title + (card.copies > 1 ? '  ×' + card.copies : '');
      var meta = document.createElement('span');
      meta.className = 'card-meta';
      meta.textContent = card.rows.length + (card.rows.length === 1 ? ' row' : ' rows') + ' · ' + Math.round(r.widthMm) + ' × ' + Math.round(r.heightMm) + ' mm';
      var btns = document.createElement('span');
      btns.className = 'card-actions';
      var bSvg = document.createElement('button');
      bSvg.type = 'button'; bSvg.textContent = 'SVG';
      bSvg.title = 'Download as SVG (vector)';
      bSvg.addEventListener('click', function () {
        download(slug(card.title) + '.svg', new Blob([r.svg], { type: 'image/svg+xml' }));
      });
      var bPng = document.createElement('button');
      bPng.type = 'button'; bPng.textContent = 'PNG';
      bPng.title = 'Download as PNG (300 dpi at the printed width)';
      bPng.addEventListener('click', function () {
        var scale = (r.widthMm / 25.4 * 300) / r.width;
        svgToPng(r.svg, r.width, r.height, scale).then(function (b) {
          download(slug(card.title) + '.png', b);
        }).catch(function (e) { toast(e.message); });
      });
      btns.appendChild(bSvg); btns.appendChild(bPng);
      cap.appendChild(name); cap.appendChild(meta); cap.appendChild(btns);
      var holder = document.createElement('div');
      holder.className = 'card-svg';
      // Show cards at a size proportional to their printed size.
      holder.style.maxWidth = Math.round(r.widthMm / 148 * 860) + 'px';
      holder.innerHTML = r.svg;
      fig.appendChild(cap);
      fig.appendChild(holder);
      preview.appendChild(fig);
    });
    var total = result.cards.reduce(function (n, c) { return n + c.copies; }, 0);
    summary.textContent = result.cards.length
      ? result.cards.length + (result.cards.length === 1 ? ' card' : ' cards') + (total !== result.cards.length ? ' · ' + total + ' to print' : '')
      : '';
  }

  function buildPrintArea(result) {
    var html = '';
    result.cards.forEach(function (card) {
      var r = CardRender.renderCard(card);
      for (var i = 0; i < card.copies; i++) {
        html += '<div class="print-card" style="width:' + r.widthMm.toFixed(2) + 'mm">' + r.svg + '</div>';
      }
    });
    printArea.innerHTML = html;
  }

  function update() {
    var text = src.value;
    var result = CardLang.parse(text);
    lastResult = result;
    var el = {}, wl = {};
    result.errors.forEach(function (e) { el[e.line] = true; });
    result.warnings.forEach(function (w) { wl[w.line] = true; });
    updateGutter(el, wl);
    renderMessages(result);
    renderPreview(result);
    try { localStorage.setItem(STORAGE_KEY, text); } catch (e) { /* private mode */ }
  }

  var timer = null;
  src.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(update, 150);
    updateGutter({}, {});
  });
  src.addEventListener('scroll', function () { gutter.scrollTop = src.scrollTop; });
  src.addEventListener('keydown', function (e) {
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      var s = src.selectionStart, en = src.selectionEnd;
      src.setRangeText('    ', s, en, 'end');
      src.dispatchEvent(new Event('input'));
    }
  });

  // ---- toolbar ------------------------------------------------------------
  var sel = $('examples');
  CARD_EXAMPLES.forEach(function (ex) {
    var o = document.createElement('option');
    o.value = ex.id; o.textContent = ex.name;
    sel.appendChild(o);
  });
  sel.addEventListener('change', function () {
    var ex = CARD_EXAMPLES.filter(function (x) { return x.id === sel.value; })[0];
    sel.value = '';
    if (!ex) return;
    if (src.value.trim() && src.value !== ex.source &&
      !confirm('Replace the current description with the "' + ex.name + '" example?')) return;
    src.value = ex.source;
    update();
  });

  $('share').addEventListener('click', function () {
    var url = location.href.split('#')[0] + '#src=' + b64encode(src.value);
    history.replaceState(null, '', url);
    var done = function () { toast('Share link copied to the clipboard'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link:', url); });
    } else {
      prompt('Copy this link:', url);
    }
  });

  $('downloadText').addEventListener('click', function () {
    var first = lastResult && lastResult.cards[0] ? lastResult.cards[0].title : 'cards';
    download(slug(first) + '.txt', new Blob([src.value], { type: 'text/plain' }));
  });

  $('openText').addEventListener('change', function (e) {
    var f = e.target.files[0];
    if (!f) return;
    f.text().then(function (t) { src.value = t; update(); toast('Opened ' + f.name); });
    e.target.value = '';
  });

  $('print').addEventListener('click', function () {
    if (!lastResult || !lastResult.cards.length) { toast('Nothing to print yet'); return; }
    if (lastResult.errors.length) toast('Note: cards with errors are left out');
    buildPrintArea(lastResult);
    window.print();
  });
  window.addEventListener('beforeprint', function () { if (lastResult) buildPrintArea(lastResult); });

  // ---- initial content ----------------------------------------------------
  var initial = null;
  var m = /#src=([A-Za-z0-9_-]*)/.exec(location.hash);
  if (m) { try { initial = b64decode(m[1]); } catch (e) { toast('The share link is damaged'); } }
  if (initial === null) { try { initial = localStorage.getItem(STORAGE_KEY); } catch (e) { /* ignore */ } }
  if (initial === null || !initial.trim()) initial = CARD_EXAMPLES[0].source;
  src.value = initial;
  update();
})();
