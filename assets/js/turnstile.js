/**
 * turnstile.js — zentrale Cloudflare-Turnstile-Einbindung fuer alle Formulare
 * Doku: docs/sicherheit/turnstile.md
 *
 * Einbindung im HTML (ohne Sitekey, ohne eigenes api.js-Tag):
 *   <div class="cf-turnstile" data-eiq-turnstile></div>
 *   <script src="../../assets/js/turnstile.js" defer></script>
 *
 * - Sitekey zentral: Produktion (elevoniq.de, www.elevoniq.de) nutzt das Widget „elevoniq.de“,
 *   alle anderen Hosts (Vercel-Preview, localhost) den offiziellen Cloudflare-Test-Sitekey.
 * - Callbacks fuer Erfolg, Fehler, Ablauf und Zeitueberschreitung mit Hinweis am Formular.
 * - Absenden ohne gueltigen Nachweis wird im Browser angehalten; Eingaben bleiben erhalten.
 * - window.turnstile.reset() der Formularskripte setzt den Zustand mit zurueck.
 */
(function () {
  'use strict';

  var CONFIG = {
    // Widget „elevoniq.de“ (Managed); Hostnames im Cloudflare-Dashboard: elevoniq.de (+ Subdomains)
    productionSitekey: '0x4AAAAAAFwxF5EupU6dixDO',
    // Offizieller Cloudflare-Test-Sitekey (besteht immer, sichtbar). Gegenstueck auf dem Server:
    // Test-Secret 1x0000000000000000000000000000000AA als TURNSTILE_SECRET_KEY in Preview/Development.
    testSitekey: '1x00000000000000000000AA',
    productionHosts: ['elevoniq.de', 'www.elevoniq.de'],
    scriptUrl: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__eiqTurnstileOnload',
  };

  function sitekeyFor(hostname) {
    var host = String(hostname || '').toLowerCase();
    return CONFIG.productionHosts.indexOf(host) !== -1 ? CONFIG.productionSitekey : CONFIG.testSitekey;
  }

  // action je Formular, vom Server geprueft: Kontaktformulare (api/contact.js) „contact“,
  // Dokumenten-Uploads (api/upload.js) „upload“. Explizit per data-eiq-turnstile-action moeglich.
  function actionFor(el) {
    var explicit = el.getAttribute && el.getAttribute('data-eiq-turnstile-action');
    if (explicit) return explicit;
    var form = el.closest ? el.closest('form') : null;
    return form && form.classList && form.classList.contains('js-contact-form') ? 'contact' : 'upload';
  }

  var MESSAGES = {
    pending: 'Bitte warten Sie einen Moment, bis die Sicherheitsprüfung abgeschlossen ist, und senden Sie dann erneut.',
    expired: 'Die Sicherheitsprüfung ist abgelaufen und wird erneuert. Bitte senden Sie danach erneut.',
    timeout: 'Die Sicherheitsprüfung wurde nicht rechtzeitig abgeschlossen.',
    error: 'Die Sicherheitsprüfung konnte nicht abgeschlossen werden.',
    retryHint: 'Ihre Eingaben bleiben erhalten. Falls es weiterhin nicht klappt, deaktivieren Sie bitte Werbeblocker für diese Seite oder nutzen Sie einen anderen Browser.',
  };

  // Zustaende, in denen ein Absenden sicher scheitern wuerde
  var BLOCKING = { pending: 1, expired: 1, timeout: 1, error: 1 };

  if (typeof window !== 'undefined') {
    window.ElevonIQTurnstile = { sitekeyFor: sitekeyFor, actionFor: actionFor, config: CONFIG };
  }
  if (typeof document === 'undefined') return;

  var widgets = []; // { el, id, state, msg }

  function messageEl(w) {
    if (w.msg) return w.msg;
    var p = document.createElement('p');
    p.className = 'eiq-ts-msg';
    p.setAttribute('role', 'alert');
    p.hidden = true;
    w.el.parentNode.insertBefore(p, w.el.nextSibling);
    w.msg = p;
    return p;
  }

  function showMessage(w, text, withRetry) {
    var p = messageEl(w);
    p.textContent = text + ' ';
    if (withRetry) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'eiq-ts-msg__retry';
      b.textContent = 'Sicherheitsprüfung wiederholen';
      b.addEventListener('click', function () { resetWidget(w); });
      p.appendChild(b);
      p.appendChild(document.createTextNode(' ' + MESSAGES.retryHint));
    }
    p.hidden = false;
  }

  function hideMessage(w) {
    if (w.msg) { w.msg.hidden = true; w.msg.textContent = ''; }
  }

  function setState(w, state) {
    w.state = state;
    w.el.setAttribute('data-eiq-turnstile-state', state);
  }

  function resetWidget(w) {
    setState(w, 'pending');
    hideMessage(w);
    try { originalReset.call(window.turnstile, w.id); } catch (_) {}
  }

  function byId(id) {
    for (var i = 0; i < widgets.length; i++) if (widgets[i].id === id) return widgets[i];
    return null;
  }

  var originalReset = null;

  function render(el) {
    var w = { el: el, id: null, state: 'pending', msg: null };
    setState(w, 'pending');
    w.id = window.turnstile.render(el, {
      sitekey: sitekeyFor(window.location.hostname),
      action: actionFor(el),
      language: 'de',
      theme: el.getAttribute('data-theme') || 'light',
      'refresh-expired': 'auto',
      retry: 'auto',
      callback: function () { setState(w, 'ok'); hideMessage(w); },
      'error-callback': function (code) {
        setState(w, 'error');
        var c = String(code || '').replace(/[^0-9A-Za-z]/g, '').slice(0, 12);
        showMessage(w, MESSAGES.error + (c ? ' (Code ' + c + ')' : ''), true);
        return true; // Fehler ist behandelt
      },
      'expired-callback': function () { setState(w, 'expired'); showMessage(w, MESSAGES.expired, false); },
      'timeout-callback': function () { setState(w, 'timeout'); showMessage(w, MESSAGES.timeout, true); },
    });
    widgets.push(w);
  }

  window.__eiqTurnstileOnload = function () {
    if (!window.turnstile) return;
    // Bestehende Formularskripte rufen window.turnstile.reset() nach einem Serverfehler auf.
    originalReset = window.turnstile.reset;
    window.turnstile.reset = function (id) {
      var targets = id === undefined ? widgets : [byId(id)].filter(Boolean);
      for (var i = 0; i < targets.length; i++) { setState(targets[i], 'pending'); hideMessage(targets[i]); }
      return originalReset.apply(window.turnstile, arguments);
    };
    var els = document.querySelectorAll('[data-eiq-turnstile]');
    for (var i = 0; i < els.length; i++) {
      try { render(els[i]); } catch (_) { /* Server lehnt ohne Token ab und meldet es */ }
    }
  };

  // Absenden anhalten, solange kein gueltiger Nachweis vorliegt (Capture-Phase: vor den Formularskripten).
  // Ist Turnstile gar nicht geladen (z. B. blockiert), entscheidet der Server und meldet den Grund.
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.querySelector) return;
    var el = form.querySelector('[data-eiq-turnstile]');
    if (!el) return;
    var w = null;
    for (var i = 0; i < widgets.length; i++) if (widgets[i].el === el) w = widgets[i];
    if (!w || !BLOCKING[w.state]) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (w.state === 'pending') showMessage(w, MESSAGES.pending, false);
    else if (w.msg) w.msg.hidden = false;
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, true);

  function load() {
    if (!document.querySelector('[data-eiq-turnstile]')) return;
    var s = document.createElement('script');
    s.src = CONFIG.scriptUrl;
    s.async = true;
    s.defer = true;
    document.head.appendChild(s);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();
