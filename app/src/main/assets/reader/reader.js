/*
 * Noir Books — maquetación por páginas dentro del WebView.
 * Cada capítulo se reparte en columnas del ancho de la pantalla; pasar página es desplazar una pantalla.
 * Además: posición exacta (elemento + letra), subrayados sin tocar el libro (CSS Custom Highlight),
 * selección de texto y búsqueda. Habla con la app mediante el objeto "Android".
 */
(function () {
  'use strict';
  var A = window.Android;
  var S = null;           // ajustes actuales
  var page = 0, count = 1;
  var ready = false;
  var styleEl = null;
  var HL = { 0: 'rgba(232,197,71,0.42)', 1: 'rgba(111,168,220,0.40)', 2: 'rgba(123,198,126,0.40)', 3: 'rgba(232,138,168,0.40)' };
  var cfg = null;          // configuración del capítulo (ajustes, destino, marcas de página)
  var highlights = [];    // [{id, color, range}]

  var offset = 0;         // desplazamiento actual en px (página * ancho)
  // Medidas reales en píxeles. Nada de vh/vw: el WebView de Android calcula esas unidades al crearse,
  // y si en ese momento mide 0, cada página se queda en una sola línea.
  function vw() { return window.innerWidth || document.documentElement.clientWidth; }
  function vh() { return window.innerHeight || document.documentElement.clientHeight; }
  // Se desplaza con transform en lugar de scrollLeft: el navegador limita el scroll a la última
  // columna completa y la última página quedaba descolocada.
  function setOffset(x) {
    offset = x;
    if (S && S.scroll) {
      document.documentElement.style.setProperty('transform', 'none', 'important');
      scrolling = true; window.scrollTo(0, x); setTimeout(function () { scrolling = false; }, 60);
    } else {
      document.documentElement.style.setProperty('transform', 'translateX(' + (-x) + 'px)', 'important');
    }
  }
  /** Lo que avanza una «página»: el ancho (por páginas) o casi una pantalla de alto (desplazamiento continuo). */
  function step() { return (S && S.scroll) ? Math.max(120, vh() - 56) : vw(); }
  var scrolling = false;

  function cssFor(s) {
    var m = s.margin;
    var mt = s.mtop || 22, mb = s.mbottom || 14;
    var pub = !!s.publisher;
    var W = vw(), H = vh();
    var cols = (s.twoPages && W > 880 && W > H) ? 2 : 1;
    var c = [];
    c.push('html{height:' + H + 'px!important;width:' + W + 'px!important;max-width:none!important;margin:0!important;' +
      'padding:' + mt + 'px ' + m + 'px ' + mb + 'px ' + m + 'px!important;box-sizing:border-box!important;' +
      'column-count:' + cols + '!important;column-gap:' + (2 * m) + 'px!important;column-fill:auto!important;' +
      'overflow:hidden!important;background:' + s.bg + '!important;color:' + s.fg + '!important;' +
      'font-size:' + s.size + 'px!important;-webkit-text-size-adjust:100%!important;}');
    c.push('body{margin:0!important;padding:0!important;width:auto!important;max-width:none!important;' +
      'height:auto!important;background:transparent!important;color:inherit!important;font-size:1rem!important;' +
      (pub ? '' : 'line-height:' + s.lh + '!important;') + 'overflow-wrap:break-word;widows:2;orphans:2;}');
    if (!pub) c.push('p,li,blockquote,dd,dt,td,th{line-height:inherit!important;}');
    c.push('p,li,blockquote,dd,dt{font-size:inherit!important;}');
    c.push('body *{color:inherit!important;background-color:transparent!important;border-color:currentColor;}');
    c.push('body *:not(img):not(svg):not(table):not(td):not(th){max-width:100%;}');
    c.push('img,svg,video{max-width:100%!important;max-height:' + Math.max(80, H - 44) + 'px!important;height:auto;' +
      'object-fit:contain;break-inside:avoid;-webkit-column-break-inside:avoid;}');
    c.push('h1,h2,h3,h4,h5,h6{break-after:avoid;-webkit-column-break-after:avoid;line-height:1.25!important;}');
    c.push('pre{white-space:pre-wrap!important;}');
    c.push('a{color:inherit!important;text-decoration-thickness:1px;text-underline-offset:2px;}');
    c.push('::selection{background:' + (s.dark ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.18)') + ';}');
    // Páginas: la selección es nuestra (pulsación larga + tiradores), así no da saltos entre columnas
    if (!s.scroll) c.push('html,body{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important;}');
    c.push('::highlight(nb-sel){background-color:' + (s.dark ? 'rgba(120,170,255,0.38)' : 'rgba(40,110,255,0.24)') + ';color:inherit;}');
    if (s.font && !pub) {
      c.push('body,body *:not(code):not(pre):not(kbd):not(samp):not(tt){font-family:' + s.font + '!important;}');
    }
    if (s.justify && !pub) {
      c.push('p{text-align:justify!important;}');
    }
    if (!pub && s.para >= 0) {
      c.push('p{margin-top:0!important;margin-bottom:' + s.para + 'em!important;}');
    }
    if (!pub && s.indent >= 0) {
      c.push('p{text-indent:' + s.indent + 'em!important;}');
      c.push('h1+p,h2+p,h3+p,h4+p,h5+p,h6+p,hr+p{text-indent:0!important;}');
    }
    if (pub) {
      // Diseño del libro: solo colores, tamaño y márgenes.
    } else if (s.hyphens) {
      c.push('p,li,blockquote{-webkit-hyphens:auto!important;hyphens:auto!important;}');
    } else {
      c.push('p,li,blockquote{-webkit-hyphens:manual!important;hyphens:manual!important;}');
    }
    if (s.dark) {
      c.push('img{filter:brightness(0.9);}');
    }
    Object.keys(HL).forEach(function (k) { c.push('::highlight(nb-' + k + '){background-color:' + HL[k] + ';color:inherit;}'); });
    c.push('::highlight(nb-tts){background-color:' + (s.dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.10)') + ';}');
    c.push('::highlight(nb-search){background-color:' + (s.dark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.22)') + ';}');
    c.push('#__noir_end{display:block!important;height:0!important;margin:0!important;padding:0!important;border:0!important;}');
    if (s.scroll) {
      // Desplazamiento continuo: sin columnas, el capítulo entero hacia abajo
      c.push('html{height:auto!important;min-height:' + H + 'px!important;column-count:auto!important;columns:auto!important;' +
        'overflow-x:hidden!important;overflow-y:visible!important;transform:none!important;padding-bottom:' + Math.round(H * 0.35) + 'px!important;}');
      c.push('body{overflow:visible!important;}');
      c.push('#__noir_next{display:block;margin:2.5em auto 0 auto;padding:0.8em 1.6em;border:1px solid currentColor;border-radius:999px;' +
        'font:600 15px sans-serif;text-align:center;width:max-content;opacity:0.75;text-indent:0!important;}');
    }
    return c.join('\n');
  }

  function applyStyle() {
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = '__noir_style';
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = cssFor(S);
    var nx = document.getElementById('__noir_next');
    if (S && S.scroll && !nx && document.body) {
      nx = document.createElement('div'); nx.id = '__noir_next'; nx.textContent = 'Siguiente capítulo ›';
      document.body.appendChild(nx);
    } else if (nx && !(S && S.scroll)) { nx.parentNode.removeChild(nx); }
    if (!document.getElementById('__noir_end') && document.body) {
      var end = document.createElement('div');
      end.id = '__noir_end';
      document.body.appendChild(end);
    }
  }

  function measure() {
    var end = document.getElementById('__noir_end');
    var w = vw();
    if (!end || w <= 0) { count = 1; return; }
    if (S && S.scroll) {
      var h = document.documentElement.scrollHeight;
      count = Math.max(1, Math.ceil(Math.max(0, h - vh()) / step()) + 1);
      return;
    }
    var x = end.getBoundingClientRect().left + offset;
    count = Math.max(1, Math.floor((x + 1) / w) + 1);
  }

  // ---- Posición exacta: ruta de nodos desde <body> + letra ----

  function pathOf(node) {
    var p = [];
    var body = document.body;
    while (node && node !== body) {
      var parent = node.parentNode;
      if (!parent) return null;
      p.unshift(Array.prototype.indexOf.call(parent.childNodes, node));
      node = parent;
    }
    return node === body ? p : null;
  }

  function nodeAt(p) {
    var n = document.body;
    for (var i = 0; i < p.length; i++) {
      if (!n || !n.childNodes || p[i] < 0 || p[i] >= n.childNodes.length) return null;
      n = n.childNodes[p[i]];
    }
    return n;
  }

  function nodeLen(n) { return n.nodeType === 3 ? n.length : n.childNodes.length; }

  function toRange(o) {
    try {
      var sn = nodeAt(o.s), en = nodeAt(o.e);
      if (!sn || !en) return null;
      var r = document.createRange();
      r.setStart(sn, Math.min(o.so, nodeLen(sn)));
      r.setEnd(en, Math.min(o.eo, nodeLen(en)));
      return r.collapsed && (o.s.join() !== o.e.join() || o.so !== o.eo) ? null : r;
    } catch (e) { return null; }
  }

  function fromRange(r) {
    var s = pathOf(r.startContainer), e = pathOf(r.endContainer);
    if (!s || !e) return null;
    return { s: s, so: r.startOffset, e: e, eo: r.endOffset };
  }

  function pageOfRect(rect) {
    if (S && S.scroll) return Math.max(0, Math.min(count - 1, Math.floor((rect.top + window.scrollY - 4) / step())));
    return Math.max(0, Math.min(count - 1, Math.floor((rect.left + offset + 1) / vw())));
  }

  function pageOfRange(r) {
    var rects = r.getClientRects();
    var rect = rects.length ? rects[0] : r.getBoundingClientRect();
    return pageOfRect(rect);
  }

  /** Posición del principio de la página visible. */
  function anchorNow() {
    try {
      var m = S ? S.margin : 20;
      var r = document.caretRangeFromPoint(m + 2, (S && S.mtop ? S.mtop : 22) + 4);
      if (!r || !r.startContainer || !document.body.contains(r.startContainer)) return '';
      var p = pathOf(r.startContainer);
      return p ? JSON.stringify({ p: p, o: r.startOffset }) : '';
    } catch (e) { return ''; }
  }

  function pageOfAnchor(a) {
    try {
      var o = typeof a === 'string' ? JSON.parse(a) : a;
      var n = nodeAt(o.p);
      if (!n) return -1;
      var r = document.createRange();
      r.setStart(n, Math.min(o.o, nodeLen(n)));
      r.collapse(true);
      var rect = r.getBoundingClientRect();
      if (!rect || (rect.left === 0 && rect.top === 0 && rect.width === 0)) {
        var el = n.nodeType === 1 ? n : n.parentElement;
        if (!el) return -1;
        rect = el.getBoundingClientRect();
      }
      return pageOfRect(rect);
    } catch (e) { return -1; }
  }

  function show(p, notify) {
    csReset();
    page = Math.max(0, Math.min(count - 1, p));
    setOffset(page * step());
    if (notify !== false) { A.onPage(page, count, anchorNow()); reportPrinted(); }
  }

  /** Página de la edición en papel: la última marca de página que empieza en esta página o antes. */
  function reportPrinted() {
    try {
      if (!cfg || !cfg.pageMarks || !cfg.pageMarks.length || !A.onPrinted) return;
      var label = cfg.pagePrev || '';
      for (var i = 0; i < cfg.pageMarks.length; i++) {
        var m = cfg.pageMarks[i];
        var el = document.getElementById(m.id);
        if (!el) { var byName = document.getElementsByName(m.id); el = byName && byName[0]; }
        if (!el) continue;
        if (pageOfRect(el.getBoundingClientRect()) <= page) label = m.label; else break;
      }
      A.onPrinted(label);
    } catch (e) {}
  }

  function anchorPage(id) {
    if (!id) return 0;
    var el = document.getElementById(id);
    if (!el) { var byName = document.getElementsByName(id); el = byName && byName[0]; }
    if (!el) return 0;
    return pageOfRect(el.getBoundingClientRect());
  }

  // ---- Búsqueda (sin distinguir mayúsculas ni tildes) ----

  function fold(c) {
    var f = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return f.length ? f.charAt(0) : c;
  }

  function findRange(query, nth) {
    var q = '';
    for (var i = 0; i < query.length; i++) q += fold(query.charAt(i));
    if (!q) return null;
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var nodes = [], starts = [], text = '', n;
    while ((n = walker.nextNode())) {
      nodes.push(n); starts.push(text.length);
      var t = n.data, f = '';
      for (var j = 0; j < t.length; j++) f += fold(t.charAt(j));
      text += f;
    }
    var idx = -1, from = 0;
    for (var k = 0; k <= (nth || 0); k++) {
      idx = text.indexOf(q, from);
      if (idx < 0) return null;
      from = idx + 1;
    }
    function locate(pos) {
      var lo = 0;
      for (var x = 0; x < starts.length; x++) if (starts[x] <= pos) lo = x; else break;
      return [nodes[lo], pos - starts[lo]];
    }
    var a = locate(idx), b = locate(idx + q.length);
    var r = document.createRange();
    r.setStart(a[0], a[1]);
    r.setEnd(b[0], Math.min(b[1], b[0].length));
    return r;
  }

  // ---- Lectura en voz alta: frases del capítulo con su posición ----

  var TTS_BLOCKS = 'p,li,h1,h2,h3,h4,h5,h6,blockquote,dd,dt,figcaption,td,th,pre';

  /** Frases del capítulo (desde la página visible si [fromHere]): [{t: texto, r: rango}]. */
  function ttsSentences(fromHere) {
    var out = [];
    var blocks = Array.prototype.filter.call(document.body.querySelectorAll(TTS_BLOCKS), function (b) {
      return !b.querySelector(TTS_BLOCKS);
    });
    if (!blocks.length) blocks = [document.body];
    var re = /[^.!?…]+(?:[.!?…]+["»”’)\]]*|$)/g;
    blocks.forEach(function (b) {
      var nodes = [], starts = [], text = '';
      var w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, null);
      var n;
      while ((n = w.nextNode())) {
        if (!n.nodeValue) continue;
        var pe = n.parentElement;
        if (pe && (pe.closest('script,style,rt'))) continue;
        nodes.push(n); starts.push(text.length); text += n.nodeValue;
      }
      if (!text.trim()) return;
      function locate(pos) {
        for (var i = nodes.length - 1; i >= 0; i--) if (starts[i] <= pos) return [nodes[i], Math.min(pos - starts[i], nodes[i].length)];
        return [nodes[0], 0];
      }
      var m;
      re.lastIndex = 0;
      while ((m = re.exec(text))) {
        if (!m[0]) { re.lastIndex++; continue; }
        var raw = m[0];
        var t = raw.replace(/\s+/g, ' ').trim();
        if (!t || !/[\wÀ-ÿ]/.test(t)) continue;
        var lead = raw.length - raw.replace(/^\s+/, '').length;
        var a = locate(m.index + lead), z = locate(m.index + raw.replace(/\s+$/, '').length);
        try {
          var r = document.createRange();
          r.setStart(a[0], a[1]); r.setEnd(z[0], z[1]);
          if (fromHere && pageOfRange(r) < page) continue;
          var j = fromRange(r);
          if (j) out.push({ t: t, r: j });
        } catch (e) {}
      }
    });
    return out;
  }

  function markSearch(r) {
    if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
    CSS.highlights.set('nb-search', new Highlight(r));
    setTimeout(function () { CSS.highlights.delete('nb-search'); }, 4000);
  }

  // ---- Subrayados (no se toca el libro: CSS Custom Highlight API) ----

  function paintHighlights() {
    if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
    [0, 1, 2, 3].forEach(function (c) { CSS.highlights.delete('nb-' + c); });
    var groups = { 0: [], 1: [], 2: [], 3: [] };
    highlights.forEach(function (h) {
      if (!h._r) h._r = toRange(h.range);
      if (h._r && groups[h.color]) groups[h.color].push(h._r);
    });
    Object.keys(groups).forEach(function (c) {
      if (!groups[c].length) return;
      var hl = new Highlight();
      groups[c].forEach(function (r) { hl.add(r); });
      CSS.highlights.set('nb-' + c, hl);
    });
  }

  function highlightAt(x, y) {
    try {
      var p = document.caretRangeFromPoint(x, y);
      if (!p) return null;
      for (var i = highlights.length - 1; i >= 0; i--) {
        var r = highlights[i]._r;
        if (r && r.isPointInRange(p.startContainer, p.startOffset)) return highlights[i];
      }
    } catch (e) {}
    return null;
  }

  // ---- Selección de texto: la app muestra su propia barra (subrayar, nota, diccionario…) ----

  function sentenceAround(r) {
    var el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    while (el && el !== document.body && getComputedStyle(el).display === 'inline') el = el.parentElement;
    var whole = (el && el.textContent) || '';
    var sel = r.toString();
    var at = whole.indexOf(sel);
    if (at < 0) return sel;
    var a = Math.max(whole.lastIndexOf('.', at), whole.lastIndexOf('!', at), whole.lastIndexOf('?', at), whole.lastIndexOf('…', at));
    var endCandidates = ['.', '!', '?', '…'].map(function (c) { var k = whole.indexOf(c, at + sel.length); return k < 0 ? whole.length : k + 1; });
    var b = Math.min.apply(null, endCandidates);
    return whole.substring(a + 1, b).replace(/\s+/g, ' ').trim().substring(0, 400);
  }

  // ---- La selección no puede salirse de la página que ves ----
  // Al arrastrar el tirador hacia el borde, el navegador intentaba desplazar el texto (y la página «se iba»)
  // o cogía de golpe texto de la página siguiente. Se recorta a lo visible y se anula cualquier desplazamiento.
  function caretAt(x, y) {
    if (document.caretRangeFromPoint) {
      var cr = document.caretRangeFromPoint(x, y);
      if (cr) return { node: cr.startContainer, offset: cr.startOffset };
    }
    return null;
  }
  function edgeRect(node, off) {
    var r = document.createRange();
    try { r.setStart(node, off); r.collapse(true); } catch (e) { return null; }
    return r.getClientRects()[0] || r.getBoundingClientRect();
  }
  function clampSelection(sel) {
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !S || S.scroll) return false;
    var W = vw(), H = vh();
    var m = S.margin || 20, mt = S.mtop || 22, mb = S.mbottom || 14;
    var r = sel.getRangeAt(0);
    var sNode = r.startContainer, sOff = r.startOffset, eNode = r.endContainer, eOff = r.endOffset;
    var er = edgeRect(eNode, eOff), sr = edgeRect(sNode, sOff);
    var changed = false;
    if (er && (er.left >= W - 1 || er.top >= H - mb + 2)) {
      var c = caretAt(W - m - 2, H - mb - 10);
      if (c) { eNode = c.node; eOff = c.offset; changed = true; }
    }
    if (sr && (sr.right <= 1 || sr.bottom <= mt - 2)) {
      var c2 = caretAt(m + 2, mt + 10);
      if (c2) { sNode = c2.node; sOff = c2.offset; changed = true; }
    }
    if (changed) {
      // Respeta hacia dónde se estaba arrastrando
      var backwards = sel.anchorNode === r.endContainer && sel.anchorOffset === r.endOffset;
      try {
        if (backwards) sel.setBaseAndExtent(eNode, eOff, sNode, sOff);
        else sel.setBaseAndExtent(sNode, sOff, eNode, eOff);
      } catch (e) {}
    }
    return changed;
  }
  function lockScroll() {
    if (S && S.scroll) { if (window.scrollX) window.scrollTo(0, window.scrollY); return; }
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    var de = document.documentElement, b = document.body;
    if (de && (de.scrollLeft || de.scrollTop)) { de.scrollLeft = 0; de.scrollTop = 0; }
    if (b && (b.scrollLeft || b.scrollTop)) { b.scrollLeft = 0; b.scrollTop = 0; }
  }
  window.addEventListener('scroll', lockScroll, true);
  // Desplazamiento continuo: la «página» sigue a lo que se ve (para la posición, el pie y las estadísticas)
  var scrollTimer = null;
  window.addEventListener('scroll', function () {
    if (!S || !S.scroll || !ready || scrolling) return;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      var p = Math.max(0, Math.min(count - 1, Math.round(window.scrollY / step())));
      offset = window.scrollY;
      if (p !== page) { page = p; A.onPage(page, count, anchorNow()); reportPrinted(); }
    }, 250);
  }, { passive: true });
  document.addEventListener('scroll', lockScroll, true);

  var selTimer = null, lastSel = '';
  document.addEventListener('selectionchange', function () {
    lockScroll();
    if (clampSelection(window.getSelection())) return; // vuelve a llegar otro selectionchange ya recortado
    clearTimeout(selTimer);
    selTimer = setTimeout(function () {
      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !String(sel).trim()) {
        if (lastSel) { lastSel = ''; A.onSelection(''); }
        return;
      }
      var r = sel.getRangeAt(0);
      var data = fromRange(r);
      if (!data) return;
      var rect = r.getBoundingClientRect();
      var payload = JSON.stringify({
        range: data, text: String(sel).replace(/\s+/g, ' ').trim().substring(0, 4000),
        sentence: sentenceAround(r), fraction: count > 0 ? pageOfRange(r) / count : 0,
        top: rect.top / vh(), bottom: rect.bottom / vh()
      });
      if (payload !== lastSel) { lastSel = payload; A.onSelection(payload); }
    }, 250);
  });

  // ---- Selección propia (modo páginas) ----
  // Pulsación larga sobre una palabra = empieza a subrayar; sin soltar, arrastrar amplía palabra a palabra.
  // Al soltar salen dos tiradores para ajustar el principio y el final. Todo queda dentro de la página
  // que se ve, así que no hay saltos de columna como con la selección del sistema.
  var cs = null;            // { s:{node,off}, e:{node,off}, a:{node,off}, b:{node,off} } a/b = palabra inicial
  var csMode = null;        // 'press' (aún arrastrando tras la pulsación larga) | 'start' | 'end' (tirador) | null
  var csTimer = null, csSuppressClick = false, csHandles = null;
  function isWordChar(ch) { return /[\p{L}\p{N}'’\-]/u.test(ch); }
  function clampPt(x, y) {
    var m = (S && S.margin) || 20, mt = (S && S.mtop) || 22, mb = (S && S.mbottom) || 14;
    return { x: Math.max(m + 1, Math.min(vw() - m - 1, x)), y: Math.max(mt + 2, Math.min(vh() - mb - 2, y)) };
  }
  function wordAt(x, y) {
    var p = clampPt(x, y);
    var c = caretAt(p.x, p.y);
    if (!c || !c.node || c.node.nodeType !== 3) return null;
    var t = c.node.data, i = Math.min(c.offset, t.length);
    var a = i, b = i;
    if (a > 0 && !isWordChar(t.charAt(a)) && isWordChar(t.charAt(a - 1))) a--;
    while (a > 0 && isWordChar(t.charAt(a - 1))) a--;
    while (b < t.length && isWordChar(t.charAt(b))) b++;
    if (b === a) { if (b < t.length) b++; else if (a > 0) a--; }
    return { s: { node: c.node, off: a }, e: { node: c.node, off: b } };
  }
  function cmp(p, q) {
    var r = document.createRange();
    try { r.setStart(p.node, p.off); return -r.comparePoint(q.node, q.off); } catch (e) { return 0; }
  }
  function csRange() {
    if (!cs) return null;
    var r = document.createRange();
    try { r.setStart(cs.s.node, cs.s.off); r.setEnd(cs.e.node, cs.e.off); } catch (e) { return null; }
    return r;
  }
  function csPaint() {
    var r = csRange();
    try { if (r && !r.collapsed) CSS.highlights.set('nb-sel', new Highlight(r)); else CSS.highlights.delete('nb-sel'); } catch (e) {}
    csPlaceHandles();
  }
  function csHandle(which) {
    var h = document.createElement('div');
    h.className = '__nb_h';
    h.setAttribute('data-w', which);
    h.style.cssText = 'position:fixed;width:34px;height:34px;margin-left:-17px;z-index:2147483647;touch-action:none;';
    var dot = document.createElement('div');
    var col = (S && S.dark) ? '#8fb4ff' : '#2a6df4';
    dot.style.cssText = 'position:absolute;left:10px;top:12px;width:14px;height:14px;border-radius:50%;background:' + col + ';';
    var bar = document.createElement('div');
    bar.style.cssText = 'position:absolute;left:16px;top:0;width:2px;height:14px;background:' + col + ';';
    h.appendChild(bar); h.appendChild(dot);
    h.addEventListener('touchstart', function (e) { e.preventDefault(); e.stopPropagation(); csMode = which; }, { passive: false });
    document.documentElement.appendChild(h);
    return h;
  }
  function csPlaceHandles() {
    var r = csRange();
    if (!r || r.collapsed || csMode === 'press') { csRemoveHandles(); return; }
    var rects = r.getClientRects();
    if (!rects.length) return;
    var f = rects[0], l = rects[rects.length - 1];
    if (!csHandles) csHandles = { start: csHandle('start'), end: csHandle('end') };
    csHandles.start.style.left = f.left + 'px'; csHandles.start.style.top = (f.bottom) + 'px';
    csHandles.end.style.left = l.right + 'px'; csHandles.end.style.top = (l.bottom) + 'px';
  }
  function csRemoveHandles() {
    if (csHandles) { csHandles.start.remove(); csHandles.end.remove(); csHandles = null; }
  }
  function csClear(notify) {
    cs = null; csMode = null; clearTimeout(csTimer);
    try { CSS.highlights.delete('nb-sel'); } catch (e) {}
    csRemoveHandles();
    if (notify && lastSel) { lastSel = ''; A.onSelection(''); }
  }
  function csReport() {
    var r = csRange();
    if (!r || r.collapsed || !String(r).trim()) { csClear(true); return; }
    var data = fromRange(r);
    if (!data) return;
    var rect = r.getBoundingClientRect();
    var payload = JSON.stringify({
      range: data, text: String(r).replace(/\s+/g, ' ').trim().substring(0, 4000),
      sentence: sentenceAround(r), fraction: count > 0 ? pageOfRange(r) / count : 0,
      top: rect.top / vh(), bottom: rect.bottom / vh()
    });
    lastSel = payload; A.onSelection(payload);
  }
  // Mueve un extremo a la palabra bajo el dedo (un poco por encima, para que el dedo no tape)
  function csMoveTo(x, y, which) {
    var w = wordAt(x, y - 22);
    if (!w || !cs) return;
    if (which === 'press') {
      // Desde la palabra inicial hasta la palabra actual, en el sentido que sea
      if (cmp(w.s, cs.a) < 0) { cs.s = w.s; cs.e = cs.b; } else { cs.s = cs.a; cs.e = w.e; }
    } else if (which === 'start') {
      if (cmp(w.s, cs.e) < 0) cs.s = w.s;
    } else if (which === 'end') {
      if (cmp(w.e, cs.s) > 0) cs.e = w.e;
    }
    csPaint();
  }
  document.addEventListener('touchstart', function (e) {
    if (!S || S.scroll || e.touches.length > 1) { clearTimeout(csTimer); return; }
    if (csMode === 'start' || csMode === 'end') return; // arrastrando un tirador
    var t = e.touches[0], x = t.clientX, y = t.clientY;
    if (S.edge && x > vw() * 0.9) return;
    clearTimeout(csTimer);
    csTimer = setTimeout(function () {
      var w = wordAt(x, y);
      if (!w) return;
      cs = { s: w.s, e: w.e, a: w.s, b: w.e };
      csMode = 'press';
      csSuppressClick = true;
      lastSel = 'pending';
      csPaint();
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (er) {}
    }, 420);
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (csMode) {
      e.preventDefault();
      var t = e.touches[0];
      csMoveTo(t.clientX, csMode === 'press' ? t.clientY + 22 : t.clientY, csMode);
      return;
    }
    // Si el dedo se mueve antes de la pulsación larga, es un deslizamiento: no se selecciona
    var t2 = e.touches[0];
    if (Math.abs(t2.clientX - sx) > 10 || Math.abs(t2.clientY - sy) > 10) clearTimeout(csTimer);
  }, { passive: false });
  document.addEventListener('touchend', function () {
    clearTimeout(csTimer);
    if (csMode) { csMode = null; csPaint(); csReport(); }
  }, { passive: true });
  document.addEventListener('touchcancel', function () { clearTimeout(csTimer); if (csMode) { csMode = null; csPaint(); csReport(); } }, { passive: true });
  // Al pasar de página o reajustar, la selección propia se quita
  function csReset() { if (cs) csClear(true); }

  // ---- Gestos: deslizar para pasar página, tocar para que la app decida ----
  var sx = 0, sy = 0, st = 0, multi = false;
  // Borde derecho: deslizar arriba o abajo cambia el tamaño de letra
  var edge = null, edgeUsed = false;
  document.addEventListener('touchstart', function (e) {
    multi = e.touches.length > 1;
    var t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now();
    edgeUsed = false;
    edge = (S && S.edge && !multi && t.clientX > vw() * 0.9) ? { y: t.clientY, steps: 0 } : null;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!edge || e.touches.length > 1) return;
    var t = e.touches[0];
    var dy = edge.y - t.clientY;
    if (Math.abs(dy) < 14 && !edgeUsed) return;
    if (!edgeUsed && Math.abs(t.clientX - sx) > Math.abs(dy)) { edge = null; return; }
    edgeUsed = true;
    e.preventDefault();
    var n = (dy > 0 ? Math.floor : Math.ceil)(dy / 26);
    if (n !== edge.steps) { A.onFontStep(n - edge.steps); edge.steps = n; }
  }, { passive: false });
  document.addEventListener('touchend', function (e) {
    if (edgeUsed) { edge = null; A.onFontEnd(); return; }
    if (multi) return;
    if (S && S.scroll) return; // en continuo, deslizar desplaza el texto
    var t = e.changedTouches[0];
    var dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4 && Date.now() - st < 900) {
      var sel = window.getSelection && window.getSelection();
      if (sel && String(sel).length > 0) return;
      if (cs) return;
      if (dx < 0) api.next(); else api.prev();
    }
  }, { passive: true });

  document.addEventListener('click', function (e) {
    if (edgeUsed) { e.preventDefault(); return; }
    if (e.target && e.target.id === '__noir_next') { e.preventDefault(); A.onEnd(); return; }
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (a) {
      e.preventDefault();
      var href = a.getAttribute('href') || '';
      if (href.charAt(0) === '#') { show(anchorPage(decodeURIComponent(href.substring(1)))); return; }
      var abs = a.href;
      if (/^https:\/\/book\.local\//.test(abs)) {
        var here = location.href.split('#')[0];
        if (abs.split('#')[0] === here) { show(anchorPage(decodeURIComponent(abs.split('#')[1] || ''))); return; }
        A.onLink(abs);
      } else {
        A.onExternalLink(abs);
      }
      return;
    }
    if (csSuppressClick) { csSuppressClick = false; e.preventDefault(); return; }
    if (cs) { e.preventDefault(); csClear(true); return; }
    var sel = window.getSelection && window.getSelection();
    if (sel && String(sel).length > 0) { sel.removeAllRanges(); return; }
    var h = highlightAt(e.clientX, e.clientY);
    if (h) { A.onHighlightTap(String(h.id)); return; }
    A.onTap(e.clientX / vw(), e.clientY / vh());
  }, true);

  var resizeTimer = null;
  var lastSize = '';
  window.addEventListener('resize', function () {
    if (!ready) return;
    var sz = vw() + 'x' + vh();
    if (sz === lastSize) return;
    lastSize = sz;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { relayout(); }, 180);
  });

  function whenStable(cb) {
    var done = false;
    function go() { if (done) return; done = true; requestAnimationFrame(function () { requestAnimationFrame(cb); }); }
    void document.documentElement.offsetHeight;
    var waits = [];
    if (document.fonts && document.fonts.ready) waits.push(document.fonts.ready);
    Array.prototype.forEach.call(document.images || [], function (img) {
      if (!img.complete) waits.push(new Promise(function (res) { img.addEventListener('load', res); img.addEventListener('error', res); }));
    });
    Promise.all(waits).then(go, go);
    setTimeout(go, 2500);
  }

  /** Vuelve a maquetar conservando la posición exacta (no la fracción). */
  function relayout() {
    var a = anchorNow();
    var f = count > 0 ? page / count : 0;
    applyStyle();
    whenStable(function () {
      measure();
      var p = a ? pageOfAnchor(a) : -1;
      show(p >= 0 ? p : Math.round(f * count));
    });
  }

  function place(t) {
    if (!t || t.type === 'start') return 0;
    if (t.type === 'end') return count - 1;
    if (t.type === 'pos') { var p = pageOfAnchor(t.value); if (p >= 0) return p; return Math.round((t.fraction || 0) * count); }
    if (t.type === 'fraction') return Math.round(t.value * count);
    if (t.type === 'anchor') return anchorPage(t.value);
    if (t.type === 'range') { var r = toRange(t.value); return r ? pageOfRange(r) : 0; }
    if (t.type === 'search') {
      var sr = findRange(t.value, t.n || 0);
      if (sr) { markSearch(sr); return pageOfRange(sr); }
      return 0;
    }
    return 0;
  }

  var api = {
    next: function () { if (page < count - 1) show(page + 1); else A.onEnd(); },
    prev: function () { if (page > 0) show(page - 1); else A.onStart(); },
    goFraction: function (f) { show(Math.round(f * count)); },
    goPage: function (p) { show(p); },
    goAnchor: function (id) { show(anchorPage(id)); },
    apply: function (json) { S = typeof json === 'string' ? JSON.parse(json) : json; relayout(); },
    setHighlights: function (json) {
      highlights = (typeof json === 'string' ? JSON.parse(json) : json) || [];
      paintHighlights();
    },
    clearSelection: function () { var s = window.getSelection(); if (s) s.removeAllRanges(); csClear(false); lastSel = ''; },
    ttsSentences: function (fromHere) { try { return JSON.stringify(ttsSentences(!!fromHere)); } catch (e) { return '[]'; } },
    ttsMark: function (json) {
      try {
        CSS.highlights.delete('nb-tts');
        var r = toRange(typeof json === 'string' ? JSON.parse(json) : json);
        if (!r) return;
        CSS.highlights.set('nb-tts', new Highlight(r));
        var p = pageOfRange(r);
        if (p !== page) show(p);
      } catch (e) {}
    },
    ttsClear: function () { try { CSS.highlights.delete('nb-tts'); } catch (e) {} },
    /** Marca suave de una parte ya elegida (cita que sigue en la página siguiente). */
    markPending: function (json) {
      try { var r = toRange(typeof json === 'string' ? JSON.parse(json) : json); if (r) CSS.highlights.set('nb-search', new Highlight(r)); } catch (e) {}
    },
    clearPending: function () { try { CSS.highlights.delete('nb-search'); } catch (e) {} },
    pageOfRangeJson: function (json) { var r = toRange(JSON.parse(json)); return r ? pageOfRange(r) : -1; },
    /** Primeras palabras de la página visible (para los marcadores). */
    snippet: function () {
      try {
        var m = S ? S.margin : 20;
        var r = document.caretRangeFromPoint(m + 4, (S && S.mtop ? S.mtop : 22) + 8);
        if (!r || !r.startContainer) return '';
        var node = r.startContainer;
        var text = (node.textContent || '').substring(r.startOffset);
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
        walker.currentNode = node;
        while (text.replace(/\s+/g, ' ').trim().length < 120) {
          var n = walker.nextNode();
          if (!n) break;
          text += ' ' + n.textContent;
        }
        text = text.replace(/\s+/g, ' ').trim();
        return text.length > 110 ? text.substring(0, 110).replace(/\s\S*$/, '') + '…' : text;
      } catch (err) { return ''; }
    }
  };
  window.noir = api;

  function init() {
    try { cfg = JSON.parse(A.init()); } catch (e) { cfg = {}; }
    S = cfg.settings || { bg: '#1C1C1E', fg: '#D6D6D6', size: 19, lh: 1.5, margin: 24, justify: true, hyphens: true, twoPages: true };
    highlights = cfg.highlights || [];
    if (cfg.lang && !document.documentElement.getAttribute('lang')) {
      document.documentElement.setAttribute('lang', cfg.lang);
    }
    waitForSize(function () {
    applyStyle();
    whenStable(function () {
      measure();
      paintHighlights();
      show(place(cfg.target), false);
      document.documentElement.style.setProperty('visibility', 'visible', 'important');
      ready = true;
      A.onReady(page, count, anchorNow());
      reportPrinted();
    });
    });
  }

  /** Espera a que la ventana tenga tamaño (hasta 3 s) antes de maquetar. */
  function waitForSize(cb) {
    var t0 = Date.now();
    (function check() {
      if ((vw() > 100 && vh() > 100) || Date.now() - t0 > 3000) cb();
      else requestAnimationFrame(check);
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
