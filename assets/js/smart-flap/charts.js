/**
 * smart-flap/charts.js — schlanke, barrierearme Diagramme für das Quick-Check-Dashboard
 * (SVG/HTML ohne externe Bibliothek). Rechnet nichts Fachliches: Eingaben sind die
 * Ergebnisse aus quick-check.js (Szenarien, Investition, Nettoeinsparung).
 */
(function (root) {
  'use strict';

  var C = { navy: '#1E2761', petrol: '#3D7E79', petrolLight: '#69B0AB', grey: '#6B7280', grid: '#E5E7EB', text: '#374151' };
  var SVGNS = 'http://www.w3.org/2000/svg';

  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  /** Achsenteilung mit „runden“ Schritten (1, 2, 2,5, 5 × 10^k); enthält immer 0. */
  function niceScale(min, max, maxTicks) {
    min = Math.min(0, min); max = Math.max(0, max);
    if (min === max) max = min + 1;
    var raw = (max - min) / Math.max(2, (maxTicks || 5) - 1);
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var steps = [1, 2, 2.5, 5, 10], step = mag;
    for (var i = 0; i < steps.length; i++) { if (steps[i] * mag >= raw) { step = steps[i] * mag; break; } }
    var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, ticks = [];
    for (var v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { min: lo, max: hi, step: step, ticks: ticks };
  }

  /** Kumulierte Nettoeinsparung: Jahr 0 = −Investition, danach + Nettoeinsparung je Jahr (statisch, ohne Preissteigerung). */
  function cumulative(investment, netPerYear, horizon) {
    var pts = [];
    for (var t = 0; t <= horizon; t++) pts.push({ t: t, v: -investment + netPerYear * t });
    return pts;
  }

  /** Amortisationszeitpunkt innerhalb des Horizonts oder null (keine/negative Nettoeinsparung bzw. später). */
  function breakEven(investment, netPerYear, horizon) {
    if (!isNum(netPerYear) || netPerYear <= 0) return null;
    var t = investment / netPerYear;
    return t <= horizon ? t : null;
  }

  /** Stand nach dem Horizont: Überschuss (> 0) bzw. Fehlbetrag (< 0). */
  function balanceAt(investment, netPerYear, horizon) { return -investment + netPerYear * horizon; }

  function xTickStep(h) { return h <= 5 ? 1 : h <= 10 ? 2 : 5; }

  function svg(tag, attrs, text) {
    var e = root.document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /**
   * Amortisationsdiagramm. opts: { investment, series: [{ key, label, net, color, dashed }], band: [keyLow, keyHigh],
   * horizon, formatEur, formatYears, title, desc }
   * Zeichnet in Pixelbreite des Containers (lesbare Schrift auf dem Handy) und bei Größenänderung neu.
   */
  function renderPayback(container, opts) {
    function draw() {
      var w = Math.max(220, Math.round(container.getBoundingClientRect().width || 600));
      var narrow = w < 480;
      var h = Math.round(Math.min(340, Math.max(220, narrow ? w * 0.9 : w * 0.5)));
      var pad = { l: narrow ? 40 : 72, r: narrow ? 8 : 14, t: narrow ? 22 : 14, b: 34 };
      var H = opts.horizon, I = opts.investment;
      var vals = [-I];
      opts.series.forEach(function (s) { vals.push(balanceAt(I, s.net, H)); });
      var sc = niceScale(Math.min.apply(null, vals), Math.max.apply(null, vals), narrow ? 5 : 6);
      var X = function (t) { return pad.l + (t / H) * (w - pad.l - pad.r); };
      var Y = function (v) { return pad.t + (sc.max - v) / (sc.max - sc.min) * (h - pad.t - pad.b); };
      var fs = narrow ? 11 : 12;
      var s = svg('svg', { width: w, height: h, viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-labelledby': opts.idTitle + ' ' + opts.idDesc, class: 'sf-chart__svg' });
      s.appendChild(svg('title', { id: opts.idTitle }, opts.title));
      s.appendChild(svg('desc', { id: opts.idDesc }, opts.desc));
      // Rasterlinien + y-Beschriftung
      sc.ticks.forEach(function (v) {
        s.appendChild(svg('line', { x1: pad.l, x2: w - pad.r, y1: Y(v), y2: Y(v), stroke: C.grid, 'stroke-width': 1 }));
        s.appendChild(svg('text', { x: pad.l - 8, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': fs, fill: C.grey }, opts.formatAxis(v, narrow)));
      });
      if (narrow) s.appendChild(svg('text', { x: 2, y: 10, 'font-size': fs, fill: C.grey }, 'Tsd. €'));
      // x-Achse
      var step = xTickStep(H);
      for (var t = 0; t <= H; t += step) {
        s.appendChild(svg('text', { x: X(t), y: h - pad.b + 20, 'text-anchor': 'middle', 'font-size': fs, fill: C.grey }, String(t)));
      }
      s.appendChild(svg('text', { x: w - pad.r, y: h - 4, 'text-anchor': 'end', 'font-size': fs, fill: C.grey }, 'Jahre'));
      // Bandbreite (dezent schattiert)
      var lo = opts.series.filter(function (x) { return x.key === opts.band[0]; })[0];
      var hi = opts.series.filter(function (x) { return x.key === opts.band[1]; })[0];
      if (lo && hi) {
        var a = cumulative(I, hi.net, H), b = cumulative(I, lo.net, H).reverse();
        var d = a.concat(b).map(function (p, i) { return (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.v).toFixed(1); }).join(' ') + ' Z';
        s.appendChild(svg('path', { d: d, fill: C.petrolLight, 'fill-opacity': 0.14, stroke: 'none' }));
      }
      // Nulllinie
      s.appendChild(svg('line', { x1: pad.l, x2: w - pad.r, y1: Y(0), y2: Y(0), stroke: C.grey, 'stroke-width': 1.5 }));
      // Linien
      opts.series.forEach(function (sr) {
        var p = cumulative(I, sr.net, H);
        s.appendChild(svg('path', {
          d: p.map(function (q, i) { return (i ? 'L' : 'M') + X(q.t).toFixed(1) + ' ' + Y(q.v).toFixed(1); }).join(' '),
          fill: 'none', stroke: sr.color, 'stroke-width': sr.dashed ? 1.75 : 2.5, 'stroke-dasharray': sr.dashed ? '5 5' : null,
          'stroke-linecap': 'round'
        }));
      });
      // Amortisationspunkte
      opts.series.forEach(function (sr) {
        var be = breakEven(I, sr.net, H);
        if (be === null) return;
        s.appendChild(svg('circle', { cx: X(be), cy: Y(0), r: 5, fill: '#fff', stroke: sr.color, 'stroke-width': 2.5 }));
      });
      // Startpunkt Investition
      s.appendChild(svg('circle', { cx: X(0), cy: Y(-I), r: 4, fill: C.navy }));
      container.innerHTML = '';
      container.appendChild(s);
    }
    draw();
    var lastW = 0;
    if (root.ResizeObserver) {
      var ro = new root.ResizeObserver(function (entries) {
        var cw = Math.round(entries[0].contentRect.width);
        if (cw && Math.abs(cw - lastW) > 4) { lastW = cw; draw(); }
      });
      ro.observe(container);
    }
    return { redraw: draw };
  }

  root.ElevonIQSmartFlapCharts = {
    colors: C,
    niceScale: niceScale,
    cumulative: cumulative,
    breakEven: breakEven,
    balanceAt: balanceAt,
    xTickStep: xTickStep,
    renderPayback: renderPayback
  };
})(typeof window !== 'undefined' ? window : this);
