/**
 * betriebskontrolle.js — Kostenrechner und Modellwahl
 * Seite: /laufende-betreuung/betriebskontrolle/
 *
 * - Rechner: Anzahl Aufzüge → App und Full-Service, monatlich und jährlich (netto)
 *   bei monatlicher Betriebskontrolle. Rechnet in Cent, keine Rundungsfehler.
 * - Buttons mit [data-bk-model] übernehmen Leistungsmodell und (falls eingegeben)
 *   die Anzahl der Aufzüge in das bestehende Anfrageformular (#anfragen).
 *   Es wird nichts automatisch gesendet.
 * - Keine Analytics-Events, keine personenbezogenen Daten.
 *
 * Die reine Rechenlogik ist als window.ElevonIQBetriebskontrolle verfügbar
 * (geprüft in tests/betriebskontrolle.test.mjs).
 */
(function () {
  'use strict';

  // Verbindliche Preise in Cent, netto (Stand 12/2026)
  var PRICE_CENTS = {
    app: 599,           // je Aufzug und Betriebskontrolle
    fullService: 3900   // je Aufzug und Monat
  };
  var MAX_COUNT = 999;
  var MODELS = ['full-service', 'app', 'unklar'];

  /** Anzahl der Aufzüge aus einer Eingabe lesen: ganze Zahl 1–999, sonst null. */
  function parseCount(value) {
    var s = String(value == null ? '' : value).trim();
    if (!/^\d{1,3}$/.test(s)) return null;
    var n = parseInt(s, 10);
    return n >= 1 && n <= MAX_COUNT ? n : null;
  }

  /** Kosten in Cent bei monatlicher Betriebskontrolle. */
  function calculate(count) {
    var n = parseCount(count);
    if (n === null) return null;
    return {
      count: n,
      appMonthly: n * PRICE_CENTS.app,
      appYearly: n * PRICE_CENTS.app * 12,
      fullMonthly: n * PRICE_CENTS.fullService,
      fullYearly: n * PRICE_CENTS.fullService * 12
    };
  }

  /** Cent-Betrag deutsch formatieren, z. B. 123456 → "1.234,56 €". */
  function formatEuro(cents) {
    var neg = cents < 0;
    var abs = Math.abs(Math.round(cents));
    var euros = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    var ct = String(abs % 100);
    if (ct.length < 2) ct = '0' + ct;
    return (neg ? '-' : '') + euros + ',' + ct + ' €';
  }

  window.ElevonIQBetriebskontrolle = {
    PRICE_CENTS: PRICE_CENTS,
    MODELS: MODELS,
    parseCount: parseCount,
    calculate: calculate,
    formatEuro: formatEuro
  };

  if (typeof document === 'undefined') return;

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function initCalculator(root) {
    var input = root.querySelector('#bk-count');
    var hint = root.querySelector('.js-bk-hint');
    if (!input) return;

    function render() {
      var r = calculate(input.value);
      var outs = root.querySelectorAll('[data-bk-out]');
      for (var i = 0; i < outs.length; i++) {
        var key = outs[i].getAttribute('data-bk-out');
        outs[i].textContent = r ? formatEuro(r[key]) : '–';
      }
      var countLabels = root.querySelectorAll('.js-bk-count-label');
      for (var j = 0; j < countLabels.length; j++) {
        countLabels[j].textContent = r ? (r.count === 1 ? '1 Aufzug' : r.count + ' Aufzüge') : '–';
      }
      if (r || input.value.trim() === '') {
        input.removeAttribute('aria-invalid');
        if (hint) hint.hidden = true;
      } else {
        input.setAttribute('aria-invalid', 'true');
        if (hint) hint.hidden = false;
      }
    }

    input.addEventListener('input', render);
    var steps = root.querySelectorAll('[data-bk-step]');
    for (var k = 0; k < steps.length; k++) {
      steps[k].addEventListener('click', function () {
        var d = parseInt(this.getAttribute('data-bk-step'), 10);
        var cur = parseCount(input.value) || 0;
        var next = Math.min(MAX_COUNT, Math.max(1, cur + d));
        input.value = String(next);
        render();
      });
    }
    render();
  }

  /** Leistungsmodell (und ggf. Anzahl) ins Anfrageformular übernehmen. */
  function handOver(model) {
    var section = document.getElementById('anfragen');
    if (!section) return;
    var form = section.querySelector('form');
    if (!form) return;

    var select = form.querySelector('[name="leistungsmodell"]');
    if (select && MODELS.indexOf(model) !== -1) select.value = model;

    var calcInput = document.getElementById('bk-count');
    var n = calcInput ? parseCount(calcInput.value) : null;
    var countField = form.querySelector('[name="anzahl_aufzuege"]');
    // Nur übernehmen, wenn das Feld leer ist oder zuvor vom Rechner befüllt wurde
    if (n !== null && countField && (countField.value.trim() === '' || countField.getAttribute('data-bk-filled') === '1')) {
      countField.value = String(n);
      countField.setAttribute('data-bk-filled', '1');
      countField.removeAttribute('aria-invalid');
    }

    var note = section.querySelector('.js-bk-handover-note');
    if (note) {
      var labels = { 'full-service': 'Aufzugswärter Full-Service', 'app': 'ElevonIQ To Go App', 'unklar': 'Beratung zu beiden Modellen' };
      note.textContent = 'Übernommen: ' + (labels[model] || '') + (n !== null && countField && countField.value === String(n) ? ', ' + (n === 1 ? '1 Aufzug' : n + ' Aufzüge') : '') + '. Sie können die Angaben im Formular ändern.';
      note.hidden = false;
    }

    section.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    var first = form.querySelector('[name="name"]');
    if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 450);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var calc = document.getElementById('kostenrechner');
    if (calc) initCalculator(calc);
    var buttons = document.querySelectorAll('[data-bk-model]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function (e) {
        e.preventDefault();
        handOver(this.getAttribute('data-bk-model'));
      });
    }
  });
})();
