/**
 * before-after.js — Komponente Vorher-Nachher-Produktdemonstration (eiq-ba)
 * Doku: docs/komponenten/vorher-nachher.md
 *
 * 1. Vergroesserung: <button class="eiq-ba__media" data-eiq-ba-full="…" data-eiq-ba-title="…">
 *    oeffnet das Bild in voller Aufloesung in einem <dialog> (Esc, Schliessen-Knopf, Klick daneben).
 * 2. Produktionsschutz: Auf elevoniq.de wird eine Komponente, die noch Platzhalter enthaelt
 *    ([data-eiq-ba-placeholder]), nicht angezeigt. Massgeblich bleibt die Release-Pruefung
 *    `npm run check:release`, die Platzhalter vor dem Merge findet.
 */
(function () {
  'use strict';

  var PRODUCTION_HOSTS = ['elevoniq.de', 'www.elevoniq.de'];

  function isProductionHost(hostname) {
    return PRODUCTION_HOSTS.indexOf(String(hostname || '').toLowerCase()) !== -1;
  }

  // Doppelt eingebundenes Skript nicht zweimal initialisieren
  if (typeof window !== 'undefined' && window.ElevonIQBeforeAfter) return;
  // Fuer Tests (node:test) ohne DOM
  if (typeof window !== 'undefined') window.ElevonIQBeforeAfter = { isProductionHost: isProductionHost };
  if (typeof document === 'undefined') return;

  function hidePlaceholdersInProduction() {
    if (!isProductionHost(window.location.hostname)) return;
    var sections = document.querySelectorAll('.eiq-ba');
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].querySelector('[data-eiq-ba-placeholder]')) {
        sections[i].hidden = true;
        sections[i].setAttribute('aria-hidden', 'true');
      }
    }
  }

  var dialog = null;
  var lastTrigger = null;

  function buildDialog() {
    dialog = document.createElement('dialog');
    dialog.className = 'eiq-ba-dialog';
    dialog.setAttribute('aria-labelledby', 'eiq-ba-dialog-title');
    var bar = document.createElement('div');
    bar.className = 'eiq-ba-dialog__bar';
    var title = document.createElement('span');
    title.className = 'eiq-ba-dialog__title';
    title.id = 'eiq-ba-dialog-title';
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'eiq-ba-dialog__close';
    close.textContent = 'Schließen';
    close.addEventListener('click', function () { dialog.close(); });
    bar.appendChild(title);
    bar.appendChild(close);
    var img = document.createElement('img');
    img.decoding = 'async';
    dialog.appendChild(bar);
    dialog.appendChild(img);
    // Klick auf den abgedunkelten Hintergrund schliesst
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', function () {
      img.removeAttribute('src');
      if (lastTrigger && typeof lastTrigger.focus === 'function') lastTrigger.focus();
    });
    document.body.appendChild(dialog);
  }

  function openZoom(trigger) {
    var full = trigger.getAttribute('data-eiq-ba-full');
    if (!full) return;
    var thumb = trigger.querySelector('img');
    if (!dialog) buildDialog();
    if (typeof dialog.showModal !== 'function') { window.open(full, '_blank', 'noopener'); return; }
    lastTrigger = trigger;
    dialog.querySelector('.eiq-ba-dialog__title').textContent = trigger.getAttribute('data-eiq-ba-title') || (thumb ? thumb.alt : '');
    var img = dialog.querySelector('img');
    img.alt = thumb ? thumb.alt : '';
    img.src = full;
    dialog.showModal();
  }

  function init() {
    hidePlaceholdersInProduction();
    // Delegiert: funktioniert fuer beliebig viele Komponenten je Seite
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('.eiq-ba [data-eiq-ba-full]') : null;
      if (t) openZoom(t);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
