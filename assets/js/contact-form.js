/**
 * contact-form.js — ElevonIQ Buchungsformular (inline, produktspezifisch)
 * Zuständig: Ben (ElevonIQ – Web-Entwicklung)
 *
 * Abhängigkeiten: Cloudflare Turnstile (assets/js/turnstile.js), cookie-consent.js
 * Env: funktioniert ohne API-Key, fällt dann auf Mail-Fallback zurück.
 */

(function () {
  'use strict';

  /**
   * Initialiserung — wird für jede .contact-form-section auf der Seite aufgerufen.
   */
  function initContactForm(section) {
    var form    = section.querySelector('.js-contact-form');
    var submit  = section.querySelector('.js-contact-submit');
    var status  = section.querySelector('.js-contact-status');
    var fallback = section.querySelector('.js-contact-fallback');

    if (!form) return;

    var sent = false; // nach erfolgreicher Übermittlung keine zweite Anfrage / kein zweites Event

    // Markierung eines Feldes zurücksetzen, sobald es ausgefüllt wird
    form.addEventListener('input', function (e) {
      var t = e.target;
      if (t && t.getAttribute('aria-invalid') === 'true' && fieldError(t) === '') {
        t.removeAttribute('aria-invalid');
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sent) return;

      // Pflichtfelder prüfen, bevor etwas gesendet wird
      var invalid = validateForm(form);
      if (invalid.length) {
        showStatus(status, buildValidationMessage(invalid), 'error');
        invalid[0].field.focus();
        return;
      }

      // Ladezustand
      setSubmitState(submit, true);
      clearStatus(status);

      var fd = new FormData(form);

      fetch('/api/contact', {
        method: 'POST',
        body: fd,
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { ok: res.ok, data: data };
          });
        })
        .then(function (result) {
          if (result.ok) {
            sent = true;
            var produkt = (form.querySelector('[name="produkt"]') || {}).value || '';
            // SMART FLAP: zusätzliches Lead-Event, erst nach erfolgreicher Server-Antwort,
            // genau einmal (sent-Sperre oben). Keine personenbezogenen Daten.
            if (produkt === 'smart-flap') {
              var qc = form.querySelector('[name="quick_check"]');
              var viaCheck = !!(qc && qc.value);
              var leadParams = { quelle: viaCheck ? 'quick_check' : 'formular' };
              // Herkunft des Quick Checks (hero | calculator) nur, wenn Angaben übernommen wurden
              var entry = form.getAttribute('data-sf-entry-point');
              if (viaCheck && (entry === 'hero' || entry === 'calculator')) leadParams.entry_point = entry;
              pushEvent('smart_flap_lead_submit', leadParams);
            }
            // GA4-Event — nur nach Analytics-Consent, nur Produkt-Kennung (keine personenbezogenen Daten).
            // Weiterleitung erst, wenn das Event übergeben ist (max. 2 s), sonst geht es beim Seitenwechsel verloren.
            trackEvent('form_submit_kontakt', { produkt: produkt }, function () {
              window.location.href = '/danke/?produkt=' + encodeURIComponent(produkt);
            });
          } else {
            var msg = (result.data && result.data.error) ? result.data.error
              : 'Es ist ein Fehler aufgetreten. Bitte versuchen Sie es per E-Mail.';
            showStatus(status, msg, 'error');
            showFallback(fallback);
            resetTurnstile();
            setSubmitState(submit, false);
          }
        })
        .catch(function () {
          showStatus(
            status,
            'Verbindung fehlgeschlagen. Bitte versuchen Sie es per E-Mail.',
            'error'
          );
          showFallback(fallback);
          resetTurnstile();
          setSubmitState(submit, false);
        });
    });
  }

  // Ein Turnstile-Nachweis gilt nur fuer einen Serveraufruf: nach einem Fehler neu anfordern,
  // sonst scheitert der naechste Versuch am bereits verbrauchten Token (403).
  function resetTurnstile() {
    if (window.turnstile && typeof window.turnstile.reset === 'function') {
      try { window.turnstile.reset(); } catch (_) {}
    }
  }

  /**
   * Pflichtfeld-Prüfung: alle Felder mit [required] dürfen nicht leer sein,
   * E-Mail muss ein gültiges Format haben. Gibt [{field, label, reason}] zurück
   * und setzt aria-invalid an den betroffenen Feldern.
   */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  // Anschrift mit PLZ (4 oder 5 Ziffern) und Ort, z. B. "Musterstr. 1, 10115 Berlin"
  var PLZ_ORT_RE = /(^|\D)\d{4,5}\s+\S/;

  function fieldError(field) {
    var v = String(field.value || '').trim();
    if (field.hasAttribute('required') && v === '') return 'empty';
    if (field.type === 'email' && v !== '' && !EMAIL_RE.test(v)) return 'email';
    if (field.hasAttribute('data-plz-ort') && v !== '' && !PLZ_ORT_RE.test(v)) return 'plz';
    return '';
  }

  function fieldLabel(form, field) {
    var l = field.id && form.querySelector('label[for="' + field.id + '"]');
    if (!l) return field.name;
    var c = l.cloneNode(true);
    c.querySelectorAll('span').forEach(function (n) { n.remove(); });
    return c.textContent.replace(/\s+/g, ' ').trim();
  }

  function validateForm(form) {
    var out = [];
    form.querySelectorAll('input, textarea, select').forEach(function (f) {
      if (f.type === 'hidden' || f.closest('.contact-form__honeypot')) return;
      var reason = fieldError(f);
      if (reason) {
        f.setAttribute('aria-invalid', 'true');
        out.push({ field: f, label: fieldLabel(form, f), reason: reason });
      } else {
        f.removeAttribute('aria-invalid');
      }
    });
    return out;
  }

  function buildValidationMessage(invalid) {
    var empty = invalid.filter(function (i) { return i.reason === 'empty'; }).map(function (i) { return i.label; });
    var parts = [];
    if (empty.length) parts.push('Bitte füllen Sie alle Pflichtfelder aus: ' + empty.join(', ') + '.');
    if (invalid.some(function (i) { return i.reason === 'email'; })) parts.push('Bitte geben Sie eine gültige E-Mail-Adresse an.');
    if (invalid.some(function (i) { return i.reason === 'plz'; })) parts.push('Bitte geben Sie die Anschrift des Leistungsempfängers mit PLZ und Ort an.');
    return parts.join(' ');
  }

  function setSubmitState(btn, loading) {
    if (!btn) return;
    btn.disabled = loading;
    btn.setAttribute('aria-busy', loading ? 'true' : 'false');
    if (loading) {
      btn.dataset.originalText = btn.textContent;
      btn.textContent = 'Wird gesendet…';
    } else {
      btn.textContent = btn.dataset.originalText || 'Anfrage senden';
    }
  }

  function showStatus(el, msg, type) {
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    el.className = 'js-contact-status contact-form__status contact-form__status--' + type;
    el.setAttribute('role', 'alert');
  }

  function clearStatus(el) {
    if (!el) return;
    el.hidden = true;
    el.textContent = '';
    el.removeAttribute('role');
  }

  function showFallback(el) {
    if (!el) return;
    el.hidden = false;
  }

  /**
   * GA4-Event senden — nur mit Analytics-Consent.
   *
   * Hinweis: Die Funktion gtag() wird im GA4-Ladeskript der Seiten nur lokal
   * definiert und ist hier nicht erreichbar. Deshalb wird das Event – wie im
   * Notruf- und Bedarfscheck-Tracking – direkt in window.dataLayer gelegt.
   * gtag.js arbeitet diese Warteschlange ab, auch wenn es erst später lädt.
   *
   * done() wird genau einmal aufgerufen: sofort ohne Consent, sonst sobald
   * GA4 das Event übergeben hat, spätestens nach 2 Sekunden.
   */
  function trackEvent(name, params, done) {
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (typeof done === 'function') done();
    }
    try {
      if (!window.elevoniqConsent || !window.elevoniqConsent.hasAnalytics()) {
        finish();
        return;
      }
      window.dataLayer = window.dataLayer || [];
      var gtag = function () { window.dataLayer.push(arguments); };
      var p = {};
      for (var k in (params || {})) {
        if (Object.prototype.hasOwnProperty.call(params, k)) p[k] = params[k];
      }
      p.event_callback = finish;
      p.event_timeout = 2000;
      gtag('event', name, p);
      setTimeout(finish, 2000); // Sicherheitsnetz, falls gtag.js nicht lädt (z. B. Blocker)
    } catch (e) {
      finish();
    }
  }

  /** Einzelnes GA4-Event ohne Callback (nur mit Analytics-Consent). */
  function pushEvent(name, params) {
    try {
      if (!window.elevoniqConsent || !window.elevoniqConsent.hasAnalytics()) return;
      window.dataLayer = window.dataLayer || [];
      (function () { window.dataLayer.push(arguments); })('event', name, params || {});
    } catch (e) { /* ignorieren */ }
  }

  // ──────────────────────────────────────────────────────────────
  // Smooth-Scroll für Hero-CTAs, die auf #anfragen zeigen
  // ──────────────────────────────────────────────────────────────
  function initAnchorScroll() {
    document.querySelectorAll('a[href="#anfragen"]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        var target = document.getElementById('anfragen');
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        // Focus auf erste sichtbare Eingabe für Barrierefreiheit
        var firstInput = target.querySelector('input:not([type="hidden"]), textarea, select');
        if (firstInput) {
          setTimeout(function () { firstInput.focus(); }, 400);
        }
      });
    });
  }

  // Initialisierung nach DOM-Ready
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.contact-form-section').forEach(initContactForm);
    initAnchorScroll();
  });
})();
