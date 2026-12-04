/**
 * contact-form.js — ElevonIQ Buchungsformular (inline, produktspezifisch)
 * Zuständig: Ben (ElevonIQ – Web-Entwicklung)
 *
 * Abhängigkeiten: Cloudflare Turnstile (geladen per <script> im HTML), cookie-consent.js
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

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sent) return;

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
          setSubmitState(submit, false);
        });
    });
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
