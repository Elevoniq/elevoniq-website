/**
 * vertragscheck.js — Kostenloser Wartungsvertragscheck (/einzelleistungen/vertragscheck/)
 *
 * Mehrfach-Upload (Drag-and-drop oder Dateiauswahl) ueber die vorhandene Upload-Schnittstelle
 * /api/upload (Queue other-documents, Kennzeichnung produkt=vertragscheck).
 *
 * Grenzen: nur PDF, hoechstens 5 Dateien, zusammen hoechstens 4 MB (4.000.000 Byte, dezimal wie
 * auf der Seite angegeben). Vercel nimmt pro Request hoechstens 4,5 MB (4.500.000 Byte) an,
 * gemessen am 09.12.2026; der Rest bleibt fuer Formularfelder und Multipart-Overhead.
 *
 * Vollstaendigkeit und Duplikate: Alle Dateien gehen in EINER Anfrage (alles oder nichts) mit
 * dateien_anzahl zum Abgleich. Eine Anfrage-ID (anfrage_id) bleibt fuer Wiederholungen nach
 * einem Fehler gleich; /api/upload leitet dieselbe Anfrage mit denselben Inhalten nur einmal weiter.
 *
 * Tracking: form_submit_kontakt { produkt: 'vertragscheck' } genau einmal, erst nachdem
 * /api/upload die Annahme durch hub-backend bestaetigt hat (HTTP 2xx). Nur mit Analytics-Consent.
 * Keine Dateinamen, Vertragsinhalte oder personenbezogenen Daten an Google Analytics.
 */
(function () {
  'use strict';

  var MAX_FILES = 5;
  var MAX_TOTAL_BYTES = 4000000; // 4 MB dezimal
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var PRODUKT = 'vertragscheck';

  var MSG = {
    noFile: 'Bitte laden Sie mindestens den Wartungsvertrag als PDF hoch.',
    notPdf: 'Bitte laden Sie nur PDF-Dateien hoch.',
    tooMany: 'Bitte wählen Sie höchstens 5 Dateien aus.',
    tooLarge: function (total) {
      var mb = Math.max(Math.round(total / 100000) / 10, 4.1).toFixed(1).replace('.', ',');
      return 'Die Dateien sind zusammen ' + mb + ' MB groß, erlaubt sind höchstens 4 MB. Bitte laden Sie zunächst den Vertrag und das Leistungsverzeichnis hoch und vermerken Sie in der Nachricht, dass weitere Unterlagen folgen.';
    },
    required: 'Bitte füllen Sie alle Pflichtfelder aus: ',
    email: 'Bitte geben Sie eine gültige E-Mail-Adresse an.',
    payloadTooLarge: 'Die Dateien sind zu groß für den Upload. Bitte laden Sie zunächst den Vertrag und das Leistungsverzeichnis hoch und vermerken Sie in der Nachricht, dass weitere Unterlagen folgen.',
    rateLimit: 'Zu viele Anfragen. Bitte versuchen Sie es später erneut.',
    inProgress: 'Ihre Unterlagen werden bereits übermittelt. Bitte warten Sie einen Moment und laden Sie die Seite nicht neu.',
    generic: 'Ihre Unterlagen konnten gerade nicht übermittelt werden. Ihre Eingaben bleiben erhalten. Bitte versuchen Sie es später erneut oder nehmen Sie über unsere Kontaktseite Kontakt mit uns auf.',
  };

  function isPdf(file) {
    var name = String(file && file.name || '').toLowerCase();
    var type = String(file && file.type || '').toLowerCase();
    // Grobe Vorpruefung im Browser; die verbindliche Pruefung (Dateisignatur %PDF) macht /api/upload.
    return type === 'application/pdf' || /\.pdf$/.test(name);
  }

  /** Prueft die Dateiauswahl. Gibt '' oder eine Fehlermeldung zurueck. */
  function selectionError(files) {
    if (!files || !files.length) return MSG.noFile;
    if (files.length > MAX_FILES) return MSG.tooMany;
    var total = 0;
    for (var i = 0; i < files.length; i++) {
      if (!isPdf(files[i])) return MSG.notPdf;
      total += files[i].size || 0;
    }
    if (total > MAX_TOTAL_BYTES) return MSG.tooLarge(total);
    return '';
  }

  function fileKey(f) { return [f.name, f.size, f.lastModified].join('|'); }

  /** Fuegt neue Dateien hinzu, ohne Doppelte (gleicher Name, Groesse, Aenderungsdatum). */
  function mergeFiles(current, incoming) {
    var out = current.slice();
    var seen = {};
    out.forEach(function (f) { seen[fileKey(f)] = true; });
    for (var i = 0; i < incoming.length; i++) {
      var k = fileKey(incoming[i]);
      if (!seen[k]) { seen[k] = true; out.push(incoming[i]); }
    }
    return out;
  }

  // Groessenangaben dezimal (1 MB = 1.000.000 Byte), passend zur Grenze von 4 MB
  function formatSize(bytes) {
    if (bytes < 1000000) return Math.max(1, Math.round(bytes / 1000)) + ' KB';
    return (Math.round(bytes / 100000) / 10).toFixed(1).replace('.', ',') + ' MB';
  }

  /** Zufaellige Anfrage-ID fuer diese Seitenansicht (keine personenbezogenen Daten). */
  function newRequestId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
      var b = new Uint8Array(16);
      window.crypto.getRandomValues(b);
      return Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    } catch (e) {
      return String(Date.now()) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    }
  }

  /** GA4-Event mit Callback (nur mit Analytics-Consent), Muster wie assets/js/contact-form.js. */
  function trackEvent(name, params, done) {
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (typeof done === 'function') done();
    }
    try {
      if (!window.elevoniqConsent || !window.elevoniqConsent.hasAnalytics()) { finish(); return; }
      window.dataLayer = window.dataLayer || [];
      var gtag = function () { window.dataLayer.push(arguments); };
      var p = {};
      for (var k in params) { if (Object.prototype.hasOwnProperty.call(params, k)) p[k] = params[k]; }
      p.event_callback = finish;
      p.event_timeout = 2000;
      gtag('event', name, p);
      setTimeout(finish, 2000);
    } catch (e) {
      finish();
    }
  }

  // Fuer Tests (node:test) ohne DOM
  var api = { selectionError: selectionError, mergeFiles: mergeFiles, isPdf: isPdf, MAX_FILES: MAX_FILES, MAX_TOTAL_BYTES: MAX_TOTAL_BYTES, MSG: MSG };
  if (typeof window !== 'undefined') window.ElevonIQVertragscheck = api;

  if (typeof document === 'undefined') return;

  function init() {
    var form = document.getElementById('vertragscheck-form');
    if (!form) return;
    var input = document.getElementById('vc-file-input');
    var dropzone = document.getElementById('vc-dropzone');
    var status = document.getElementById('vc-file-status');
    var list = document.getElementById('vc-file-list');
    var errorEl = document.getElementById('vc-error');
    var submitBtn = form.querySelector('button[type="submit"]');
    var submitText = submitBtn.textContent;
    var files = [];
    var requestId = newRequestId(); // bleibt fuer Wiederholungen nach einem Fehler gleich
    var sending = false;
    var sent = false;

    function showError(message, withContactLink) {
      errorEl.textContent = message;
      if (withContactLink) {
        errorEl.appendChild(document.createTextNode(' '));
        var a = document.createElement('a');
        a.href = '/kontakt/';
        a.textContent = 'Zur Kontaktseite';
        errorEl.appendChild(a);
      }
      errorEl.style.display = 'block';
    }
    function clearError() { errorEl.textContent = ''; errorEl.style.display = 'none'; }

    function render() {
      list.textContent = '';
      var total = 0;
      files.forEach(function (f, idx) {
        total += f.size || 0;
        var li = document.createElement('li');
        var label = document.createElement('span');
        label.textContent = f.name + ' (' + formatSize(f.size || 0) + ')';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vc-file-remove';
        btn.textContent = 'Entfernen';
        btn.setAttribute('aria-label', f.name + ' entfernen');
        btn.addEventListener('click', function () {
          files.splice(idx, 1);
          render();
        });
        li.appendChild(label);
        li.appendChild(btn);
        list.appendChild(li);
      });
      var err = files.length ? selectionError(files) : '';
      status.classList.toggle('is-error', !!err);
      if (!files.length) { status.textContent = ''; return; }
      var text = (files.length === 1 ? '1 Datei' : files.length + ' Dateien') + ' ausgewählt, zusammen ' + formatSize(total);
      status.textContent = err ? text + '. ' + err : text;
    }

    function addFiles(fileList) {
      files = mergeFiles(files, Array.prototype.slice.call(fileList || []));
      clearError();
      render();
    }

    input.addEventListener('change', function () {
      addFiles(input.files);
      // Auswahl uebernommen; das Feld leeren, damit dieselbe Datei erneut gewaehlt werden kann
      try { input.value = ''; } catch (_) {}
    });

    ['dragenter', 'dragover'].forEach(function (type) {
      dropzone.addEventListener(type, function (e) {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'dragend'].forEach(function (type) {
      dropzone.addEventListener(type, function () { dropzone.classList.remove('is-dragover'); });
    });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
    });

    function fieldValue(name) {
      var el = form.querySelector('[name="' + name + '"]');
      return el ? String(el.value || '').trim() : '';
    }

    function validate() {
      var missing = [];
      var first = null;
      [['name', 'Name'], ['unternehmen', 'Unternehmen / Verwaltung'], ['email', 'E-Mail-Adresse']].forEach(function (pair) {
        var el = form.querySelector('[name="' + pair[0] + '"]');
        if (!fieldValue(pair[0])) {
          missing.push(pair[1]);
          el.setAttribute('aria-invalid', 'true');
          if (!first) first = el;
        } else {
          el.removeAttribute('aria-invalid');
        }
      });
      var fileErr = selectionError(files);
      if (fileErr) return { message: fileErr, target: input };
      if (missing.length) return { message: MSG.required + missing.join(', ') + '.', target: first };
      var email = form.querySelector('[name="email"]');
      if (!EMAIL_RE.test(fieldValue('email'))) {
        email.setAttribute('aria-invalid', 'true');
        return { message: MSG.email, target: email };
      }
      return null;
    }

    function resetTurnstile() {
      if (window.turnstile && typeof window.turnstile.reset === 'function') {
        try { window.turnstile.reset(); } catch (_) {}
      }
    }

    function fail(message, withContactLink) {
      sending = false;
      showError(message, withContactLink);
      resetTurnstile();
      submitBtn.disabled = false;
      submitBtn.removeAttribute('aria-busy');
      submitBtn.textContent = submitText;
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending || sent) return;
      var invalid = validate();
      if (invalid) {
        showError(invalid.message, false);
        if (invalid.target && typeof invalid.target.focus === 'function') {
          var scrollTarget = invalid.target === input ? dropzone : invalid.target;
          if (typeof scrollTarget.scrollIntoView === 'function') scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
          invalid.target.focus();
        }
        return;
      }
      clearError();
      sending = true;
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
      submitBtn.textContent = 'Unterlagen werden übermittelt …';

      var data = new FormData();
      data.set('queueType', 'other-documents');
      data.set('produkt', PRODUKT);
      ['name', 'unternehmen', 'email', 'telefon', 'anzahl_aufzuege', 'nachricht'].forEach(function (n) {
        data.set(n, fieldValue(n));
      });
      var token = form.querySelector('[name="cf-turnstile-response"]');
      data.set('cf-turnstile-response', token ? token.value : '');
      data.set('anfrage_id', requestId);
      data.set('dateien_anzahl', String(files.length));
      files.forEach(function (f) { data.append('vertrag_dateien', f, f.name); });

      fetch('/api/upload', { method: 'POST', body: data })
        .then(function (r) {
          if (r.ok) {
            sent = true;
            trackEvent('form_submit_kontakt', { produkt: PRODUKT }, function () {
              window.location.href = '/danke/?produkt=' + PRODUKT;
            });
            return;
          }
          if (r.status === 413) return fail(MSG.payloadTooLarge, false);
          if (r.status === 429) return fail(MSG.rateLimit, false);
          if (r.status === 409) return fail(MSG.inProgress, false);
          if (r.status === 400) {
            return r.json().then(function (body) {
              fail(body && typeof body.error === 'string' && body.error ? body.error : MSG.generic, !(body && body.error));
            }, function () { fail(MSG.generic, true); });
          }
          fail(MSG.generic, true);
        })
        .catch(function () { fail(MSG.generic, true); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
