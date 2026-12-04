/**
 * gbu-bedarfscheck.js — Interaktiver Bedarfscheck GBU & Cybersecurity
 * Seite: /einzelleistungen/gefaehrdungsbeurteilung/
 *
 * - Max. drei Fragen, immer nur eine sichtbar, Fortschritt, Zurück, Neustart
 * - Ergebnis A–H nach festgelegter Priorität (siehe evaluate())
 * - Ergebnis-Buttons übergeben die Angaben an das bestehende Anfrageformular
 *   (#anfragen, Feld "nachricht"). Es wird nichts automatisch gesendet.
 * - Keine personenbezogenen Daten; Analytics-Events nur mit Consent.
 *
 * Die reine Entscheidungslogik ist als window.ElevonIQBedarfscheck verfügbar
 * (wird in tests/gbu-bedarfscheck.test.mjs geprüft).
 */
(function () {
  'use strict';

  // ──────────────────────────────────────────────────────────────
  // Fragen
  // ──────────────────────────────────────────────────────────────
  var QUESTIONS = [
    {
      key: 'gbu',
      text: 'Liegt für Ihren Aufzug eine aktuelle Gefährdungsbeurteilung vor?',
      options: [
        { value: 'current', label: 'Ja, innerhalb der letzten zwei Jahre erstellt oder überprüft.' },
        { value: 'old', label: 'Ja, aber die letzte Überprüfung liegt länger als zwei Jahre zurück.' },
        { value: 'missing', label: 'Nein.' },
        { value: 'unknown', label: 'Ich weiß es nicht.' }
      ]
    },
    {
      key: 'cyber',
      text: 'Wurden die Cybergefährdungen Ihres Aufzugs bereits bewertet?',
      hint: 'Die Cybersecurity-Bewertung kann separat oder als Bestandteil Ihrer Gefährdungsbeurteilung vorliegen.',
      options: [
        { value: 'yes', label: 'Ja.' },
        { value: 'no', label: 'Nein.' },
        { value: 'unknown', label: 'Ich weiß es nicht.' }
      ]
    },
    {
      key: 'change',
      text: 'Wurde Ihr Aufzug seit der letzten Bewertung technisch verändert oder modernisiert?',
      options: [
        { value: 'yes', label: 'Ja.' },
        { value: 'no', label: 'Nein.' },
        { value: 'unknown', label: 'Ich weiß es nicht.' }
      ]
    }
  ];

  // Frage 3 nur, wenn mindestens eine Bewertung nach Angabe bereits vorliegt.
  function needsChangeQuestion(a) {
    return a.gbu === 'current' || a.gbu === 'old' || a.cyber === 'yes';
  }

  function labelFor(key, value) {
    for (var i = 0; i < QUESTIONS.length; i++) {
      if (QUESTIONS[i].key !== key) continue;
      for (var j = 0; j < QUESTIONS[i].options.length; j++) {
        if (QUESTIONS[i].options[j].value === value) return QUESTIONS[i].options[j].label;
      }
    }
    return 'nicht abgefragt';
  }

  // Bedarf je Thema: 'create' | 'review' | 'none' | 'unclear'
  function topicNeeds(a) {
    var changed = a.change === 'yes';
    var gbu = { current: changed ? 'review' : 'none', old: 'review', missing: 'create', unknown: 'unclear' }[a.gbu];
    var cyber = { yes: changed ? 'review' : 'none', no: 'create', unknown: 'unclear' }[a.cyber];
    return { gbu: gbu, cyber: cyber };
  }

  function isAction(n) { return n === 'create' || n === 'review'; }

  // ──────────────────────────────────────────────────────────────
  // Entscheidungslogik (Priorität gemäß Vorgabe, Abschnitt 6)
  // Unbekannte Angaben werden nie als "fehlend" gewertet.
  // ──────────────────────────────────────────────────────────────
  function evaluate(a) {
    var needs = topicNeeds(a);
    var unknown = a.gbu === 'unknown' || a.cyber === 'unknown' || a.change === 'unknown';
    var code;

    if (a.gbu === 'missing' && a.cyber === 'no') code = 'A';
    else if (a.change === 'yes') code = 'H';
    else if (unknown) code = 'G';
    else if (a.gbu === 'old' && a.cyber === 'no') code = 'B';
    else if (a.gbu === 'current' && a.cyber === 'no') code = 'C';
    else if (a.gbu === 'missing' && a.cyber === 'yes') code = 'D';
    else if (a.gbu === 'old' && a.cyber === 'yes') code = 'E';
    else if (a.gbu === 'current' && a.cyber === 'yes' && a.change === 'no') code = 'F';
    else code = 'G'; // Sicherheitsnetz, sollte nicht eintreten

    var r = RESULTS[code];
    var combined = isAction(needs.gbu) && isAction(needs.cyber);
    var kind = r.kind === 'auto' ? (combined ? 'combined' : 'single') : r.kind;

    var details = [];
    var detailsTitle = '';
    if (code === 'H') {
      detailsTitle = 'Was wir für Ihren Aufzug empfehlen:';
      details.push({
        create: 'Gefährdungsbeurteilung: liegt nicht vor – Erstellung empfohlen.',
        review: a.gbu === 'old'
          ? 'Gefährdungsbeurteilung: älter als zwei Jahre und technisch verändert – Überprüfung empfohlen.'
          : 'Gefährdungsbeurteilung: Überprüfung wegen der technischen Veränderung empfohlen.',
        unclear: 'Gefährdungsbeurteilung: Stand unklar – klären wir gemeinsam.'
      }[needs.gbu]);
      details.push({
        create: 'Cybersecurity-Bewertung: liegt nicht vor – Ergänzung empfohlen.',
        review: 'Cybersecurity-Bewertung: Überprüfung wegen der technischen Veränderung empfohlen.',
        unclear: 'Cybersecurity-Bewertung: Stand unklar – klären wir gemeinsam.'
      }[needs.cyber]);
    } else if (code === 'G') {
      if (needs.gbu === 'create') details.push('Gefährdungsbeurteilung: liegt nach Ihren Angaben nicht vor – Erstellung empfohlen.');
      if (needs.gbu === 'review') details.push('Gefährdungsbeurteilung: letzte Überprüfung älter als zwei Jahre – Überprüfung empfohlen.');
      if (needs.cyber === 'create') details.push('Cybersecurity-Bewertung: liegt nach Ihren Angaben nicht vor – Ergänzung empfohlen.');
      if (details.length) detailsTitle = 'Bereits erkennbarer Bedarf:';
    }

    var service = r.service;
    if (code === 'H') {
      service = combined
        ? 'Fachliche Überprüfung nach technischer Veränderung – Gefährdungsbeurteilung und Cybersecurity gemeinsam'
        : 'Fachliche Überprüfung nach technischer Veränderung';
    }

    return {
      code: code,
      title: r.title,
      text: r.text,
      button: r.button,
      action: r.action,
      price: r.price || null,
      booking: !!r.booking,
      kind: kind,              // 'combined' | 'single' | 'none'
      combined: kind === 'combined',
      details: details.filter(Boolean),
      detailsTitle: detailsTitle,
      service: service
    };
  }

  var RESULTS = {
    A: {
      title: 'Wir empfehlen eine gemeinsame Erstellung.',
      text: 'Lassen Sie Ihre Gefährdungsbeurteilung und Cybersecurity-Bewertung gemeinsam erstellen. ElevonIQ bündelt die erforderliche Datenerfassung möglichst in einem einzigen Vor-Ort-Termin.',
      price: { amount: 'ab 649 €', note: 'netto pro Aufzug' },
      button: 'Jetzt Kombileistung beauftragen', action: 'form', kind: 'combined',
      service: 'Gefährdungsbeurteilung und Cybersecurity-Bewertung – gemeinsame Erstellung'
    },
    B: {
      title: 'Nutzen Sie einen gemeinsamen Termin.',
      text: 'Ihre Gefährdungsbeurteilung sollte auf Aktualität überprüft und bei Bedarf erneuert werden. Gleichzeitig empfehlen wir die Ergänzung der Cybersecurity-Bewertung. Beide Leistungen können wir möglichst bei einem gemeinsamen Vor-Ort-Termin bearbeiten.',
      button: 'Jetzt Kombileistung beauftragen', action: 'form', kind: 'combined',
      service: 'Überprüfung/Aktualisierung der Gefährdungsbeurteilung und Ergänzung der Cybersecurity-Bewertung'
    },
    C: {
      title: 'Ergänzen Sie Ihre Cybersecurity-Bewertung.',
      text: 'Ihre vorhandene Gefährdungsbeurteilung kann nach fachlicher Prüfung weiterhin berücksichtigt werden. Wir empfehlen, die noch fehlende Bewertung der Cybergefährdungen zu ergänzen.',
      button: 'Cybersecurity beauftragen', action: 'form', kind: 'single',
      service: 'Cybersecurity-Bewertung (Ergänzung)'
    },
    D: {
      title: 'Lassen Sie Ihre Gefährdungsbeurteilung erstellen.',
      text: 'Ihre bereits vorhandene Cybersecurity-Bewertung kann nach fachlicher Prüfung in die weitere Bearbeitung einbezogen werden.',
      button: 'Gefährdungsbeurteilung beauftragen', action: 'form', kind: 'single',
      service: 'Gefährdungsbeurteilung (Erstellung)'
    },
    E: {
      title: 'Lassen Sie die Aktualität Ihrer Gefährdungsbeurteilung überprüfen.',
      text: 'Die letzte Überprüfung Ihrer Gefährdungsbeurteilung liegt länger als zwei Jahre zurück. Wir empfehlen eine fachliche Überprüfung und bei Bedarf eine Aktualisierung. Ihre vorhandene Cybersecurity-Bewertung berücksichtigen wir dabei.',
      button: 'Überprüfung veranlassen', action: 'form', kind: 'single',
      service: 'Überprüfung der Gefährdungsbeurteilung'
    },
    F: {
      title: 'Derzeit kein offensichtlicher Handlungsbedarf.',
      text: 'Nach Ihren Angaben liegen beide Bewertungen vor. Es bestehen derzeit keine offensichtlichen Hinweise auf einen Aktualisierungsbedarf. Regelmäßige Überprüfungen und neue sicherheitsrelevante Erkenntnisse bleiben zu berücksichtigen.',
      button: 'Mehr über unsere Leistungen erfahren', action: 'link', href: '/leistungen/', kind: 'none',
      service: 'Keine – derzeit kein offensichtlicher Handlungsbedarf'
    },
    G: {
      title: 'Wir helfen Ihnen bei der Klärung.',
      text: 'Sie sind sich nicht sicher, welche Bewertungen bereits vorliegen oder noch aktuell sind? Wir unterstützen Sie dabei, den tatsächlichen Handlungsbedarf festzustellen.',
      button: 'Bedarf gemeinsam klären', action: 'form', kind: 'none',
      booking: true,
      service: 'Bedarfsklärung (keine Leistung vorausgewählt)'
    },
    H: {
      title: 'Wir empfehlen eine fachliche Überprüfung.',
      text: 'Technische Veränderungen oder Modernisierungen können eine Aktualisierung vorhandener Bewertungen erforderlich machen. Fehlende Bewertungen können wir möglichst beim selben Vor-Ort-Termin ergänzen.',
      button: 'Überprüfung veranlassen', action: 'form', kind: 'auto',
      service: ''
    }
  };

  // Text für das Nachrichtenfeld des Anfrageformulars
  // Kurzes persönliches Beratungsgespräch (gleiche Buchungsseite wie auf /kontakt/)
  var BOOKING_URL = 'https://outlook.office.com/bookwithme/user/9dab19aff8b8483abddcaff87f267a9f@elevoniq.de/meetingtype/A_6IXzXinEymwIUZ-G7NXQ2?anonymous&ismsaljsauthenabled&ep=mLinkFromTile';

  var BLOCK_START = '--- Angaben aus dem GBU-Bedarfscheck ---';
  var BLOCK_END = '--- Ende Bedarfscheck ---';

  function buildMessageBlock(a, result) {
    return [
      BLOCK_START,
      'Herkunft: GBU-Bedarfscheck',
      'Gefährdungsbeurteilung: ' + labelFor('gbu', a.gbu),
      'Cybersecurity-Bewertung: ' + labelFor('cyber', a.cyber),
      'Technische Veränderungen: ' + (a.change ? labelFor('change', a.change) : 'nicht abgefragt'),
      'Empfohlene Leistung: ' + result.service,
      BLOCK_END
    ].join('\n');
  }

  function mergeMessage(existing, block) {
    existing = existing || '';
    var s = existing.indexOf(BLOCK_START);
    var e = existing.indexOf(BLOCK_END);
    if (s !== -1 && e !== -1 && e > s) {
      return existing.slice(0, s) + block + existing.slice(e + BLOCK_END.length);
    }
    return existing.trim() ? block + '\n\n' + existing : block;
  }

  window.ElevonIQBedarfscheck = {
    QUESTIONS: QUESTIONS,
    evaluate: evaluate,
    needsChangeQuestion: needsChangeQuestion,
    buildMessageBlock: buildMessageBlock,
    mergeMessage: mergeMessage
  };

  if (typeof document === 'undefined') return;

  // ──────────────────────────────────────────────────────────────
  // Tracking — nur mit Analytics-Consent, keine personenbezogenen Daten
  // ──────────────────────────────────────────────────────────────
  function track(name, params) {
    try {
      if (!window.elevoniqConsent || !window.elevoniqConsent.hasAnalytics()) return;
      window.dataLayer = window.dataLayer || [];
      (function () { window.dataLayer.push(arguments); })('event', name, params || {});
    } catch (e) { /* ignorieren */ }
  }

  // ──────────────────────────────────────────────────────────────
  // UI
  // ──────────────────────────────────────────────────────────────
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        if (k === 'text') n.textContent = attrs[k];
        else if (k === 'className') n.className = attrs[k];
        else n.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function init(section) {
    var startBtn = section.querySelector('.js-gbu-check-start');
    var panel = section.querySelector('.js-gbu-check-panel');
    if (!startBtn || !panel) return;

    var answers = {};
    var step = 0;          // Index in QUESTIONS, oder 'result'
    var history = [];      // besuchte Fragen-Indizes

    function stepsTotal() {
      if (answers.gbu && answers.cyber) return needsChangeQuestion(answers) ? 3 : 2;
      return 3;
    }

    function show(node, focusSel) {
      panel.innerHTML = '';
      panel.appendChild(node);
      if (!prefersReducedMotion()) {
        node.classList.add('gbu-check__step--enter');
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { node.classList.remove('gbu-check__step--enter'); });
        });
      }
      var f = focusSel && panel.querySelector(focusSel);
      if (f) f.focus({ preventScroll: false });
    }

    function renderQuestion(i, focusAnswer) {
      step = i;
      var q = QUESTIONS[i];
      var number = history.length + 1;
      var total = stepsTotal();
      var pct = Math.round(((number - 1) / total) * 100);
      var headingId = 'gbu-check-q-' + q.key;

      var list = el('div', { className: 'gbu-check__options', role: 'group', 'aria-labelledby': headingId });
      q.options.forEach(function (o) {
        var selected = answers[q.key] === o.value;
        var b = el('button', {
          type: 'button',
          className: 'gbu-check__option' + (selected ? ' is-selected' : ''),
          'aria-pressed': selected ? 'true' : 'false',
          'data-value': o.value
        }, [
          el('span', { className: 'gbu-check__option-marker', 'aria-hidden': 'true', text: selected ? '✓' : '' }),
          el('span', { className: 'gbu-check__option-label', text: o.label })
        ]);
        b.addEventListener('click', function () { answer(q.key, o.value); });
        list.appendChild(b);
      });

      var nav = null;
      if (history.length > 0) {
        var back = el('button', { type: 'button', className: 'gbu-check__back', text: '← Zurück' });
        back.addEventListener('click', goBack);
        nav = el('div', { className: 'gbu-check__nav' }, [back]);
      }

      var node = el('div', { className: 'gbu-check__step' }, [
        el('div', { className: 'gbu-check__progress' }, [
          el('p', { className: 'gbu-check__progress-text', text: 'Frage ' + number + ' von ' + total }),
          el('div', {
            className: 'gbu-check__progress-bar', role: 'progressbar',
            'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct),
            'aria-label': 'Fortschritt des Bedarfschecks'
          }, [el('span', { className: 'gbu-check__progress-fill', style: 'width:' + pct + '%' })])
        ]),
        el('h3', { className: 'gbu-check__question', id: headingId, tabindex: '-1', text: q.text }),
        q.hint ? el('p', { className: 'gbu-check__hint', text: q.hint }) : null,
        list,
        nav
      ]);
      show(node, focusAnswer ? '.gbu-check__option.is-selected' : '.gbu-check__question');
    }

    function answer(key, value) {
      var idx = -1;
      for (var i = 0; i < QUESTIONS.length; i++) if (QUESTIONS[i].key === key) idx = i;
      var changed = answers[key] !== value;
      answers[key] = value;
      // Geänderte Antwort → nachfolgende Antworten zurücksetzen
      if (changed) {
        for (var j = idx + 1; j < QUESTIONS.length; j++) delete answers[QUESTIONS[j].key];
      }
      history.push(idx);
      if (key === 'gbu') return renderQuestion(1);
      if (key === 'cyber' && needsChangeQuestion(answers)) return renderQuestion(2);
      if (key === 'cyber') delete answers.change;
      renderResult();
    }

    function goBack() {
      var prev = history.pop();
      if (prev === undefined) return;
      renderQuestion(prev, true);
    }

    function renderResult() {
      step = 'result';
      var a = { gbu: answers.gbu, cyber: answers.cyber, change: answers.change };
      var r = evaluate(a);
      track('gbu_check_completed', { result: r.code });

      var parts = [];
      parts.push(el('div', { className: 'gbu-check__progress' }, [
        el('p', { className: 'gbu-check__progress-text', text: 'Auswertung' }),
        el('div', {
          className: 'gbu-check__progress-bar', role: 'progressbar',
          'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '100',
          'aria-label': 'Fortschritt des Bedarfschecks'
        }, [el('span', { className: 'gbu-check__progress-fill', style: 'width:100%' })])
      ]));
      parts.push(el('p', { className: 'gbu-check__result-label', text: 'Ihre Empfehlung' }));
      parts.push(el('h3', { className: 'gbu-check__question', tabindex: '-1', text: r.title }));
      parts.push(el('p', { className: 'gbu-check__result-text', text: r.text }));

      if (r.details.length) {
        var ul = el('ul', { className: 'gbu-check__details' });
        r.details.forEach(function (d) { ul.appendChild(el('li', { text: d })); });
        parts.push(el('div', { className: 'gbu-check__details-box' }, [
          el('p', { className: 'gbu-check__details-title', text: r.detailsTitle }),
          ul
        ]));
      }

      if (r.combined) {
        var cl = el('ul', { className: 'gbu-check__combo-list' });
        ['Gemeinsame Datenerfassung vor Ort', 'Weniger Terminabstimmungen',
         'Aufeinander abgestimmte Bewertungen', 'Reduzierter organisatorischer Aufwand'
        ].forEach(function (t) {
          cl.appendChild(el('li', null, [el('span', { className: 'gbu-check__tick', 'aria-hidden': 'true', text: '✓' }), document.createTextNode(t)]));
        });
        parts.push(el('div', { className: 'gbu-check__combo' }, [
          el('p', { className: 'gbu-check__combo-title', text: 'Zwei Leistungen. Ein Termin. Weniger Aufwand.' }),
          cl,
          el('p', { className: 'gbu-check__combo-note', text: 'Wir bündeln die Termine, soweit es die Anlage und die Gegebenheiten vor Ort zulassen.' })
        ]));
      }

      if (r.price) {
        parts.push(el('div', { className: 'gbu-check__price' }, [
          el('span', { className: 'gbu-check__price-amount', text: r.price.amount }),
          el('span', { className: 'gbu-check__price-note', text: r.price.note })
        ]));
      }

      var cta;
      if (r.action === 'link') {
        cta = el('a', { className: 'btn-primary gbu-check__cta', href: RESULTS[r.code].href, text: r.button });
      } else {
        cta = el('button', { type: 'button', className: 'btn-primary gbu-check__cta', text: r.button });
      }
      cta.addEventListener('click', function () {
        track('gbu_check_result_clicked', { result: r.code });
        if (r.kind === 'combined') track('gbu_combined_service_selected', { result: r.code });
        if (r.kind === 'single') track('gbu_single_service_selected', { result: r.code });
        if (r.action === 'form') handOver(a, r);
      });

      var restart = el('button', { type: 'button', className: 'btn-secondary gbu-check__restart', text: 'Check erneut starten' });
      restart.addEventListener('click', function () { start(true); });
      var back = el('button', { type: 'button', className: 'gbu-check__back', text: '← Zurück' });
      back.addEventListener('click', goBack);

      var booking = null;
      if (r.booking) {
        booking = el('a', {
          className: 'btn-secondary gbu-check__booking', href: BOOKING_URL,
          target: '_blank', rel: 'noopener',
          text: 'Kurzes Beratungsgespräch buchen'
        }, [el('span', { className: 'sr-only', text: ' (öffnet in neuem Fenster)' })]);
        booking.addEventListener('click', function () {
          track('gbu_check_result_clicked', { result: r.code, action: 'booking' });
        });
      }

      if (r.booking) {
        parts.push(el('p', { className: 'gbu-check__booking-note', text: 'Lieber direkt sprechen? Buchen Sie ein kurzes, kostenloses Beratungsgespräch mit uns.' }));
      }
      parts.push(el('div', { className: 'gbu-check__actions' }, [cta, booking, restart]));
      parts.push(el('div', { className: 'gbu-check__nav' }, [back]));

      show(el('div', { className: 'gbu-check__step gbu-check__step--result' }, parts), '.gbu-check__question');
    }

    // Übergabe an das bestehende Anfrageformular
    function handOver(a, r) {
      var formSection = document.getElementById('anfragen');
      if (!formSection) return;
      var form = formSection.querySelector('.js-contact-form');
      var msg = form && form.querySelector('[name="nachricht"]');
      if (msg) msg.value = mergeMessage(msg.value, buildMessageBlock(a, r));

      var note = document.getElementById('gbu-check-uebernahme');
      if (!note && form) {
        note = el('div', { id: 'gbu-check-uebernahme', className: 'gbu-check__handover', role: 'status' });
        form.parentNode.insertBefore(note, form);
      }
      if (note) {
        note.innerHTML = '';
        note.appendChild(el('strong', { text: 'Ihre Angaben aus dem Bedarfscheck sind übernommen.' }));
        note.appendChild(el('span', { text: ' Empfohlene Leistung: ' + r.service + '. Sie finden alle Angaben im Feld „Nachricht“ und können sie dort ergänzen. Die Anfrage ist unverbindlich und wird erst mit „Anfrage senden“ übermittelt.' }));
      }

      formSection.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      var first = form && form.querySelector('input:not([type="hidden"]):not([tabindex="-1"])');
      if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 400);
    }

    function start(isRestart) {
      answers = {};
      history = [];
      startBtn.hidden = true;
      panel.hidden = false;
      if (!isRestart) track('gbu_check_started', {});
      renderQuestion(0);
    }

    startBtn.addEventListener('click', function () { start(false); });

    // Hero-Link "Kostenlos Bedarf prüfen" → Abschnitt + Fokus auf Start
    document.querySelectorAll('a[href="#bedarfscheck"]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        section.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
        var target = startBtn.hidden ? panel.querySelector('.gbu-check__question') : startBtn;
        if (target) setTimeout(function () { target.focus({ preventScroll: true }); }, 400);
        if (window.history && window.history.replaceState) window.history.replaceState(null, '', '#bedarfscheck');
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var s = document.getElementById('bedarfscheck');
    if (s) init(s);
  });
})();
