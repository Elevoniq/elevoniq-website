/*
 * assets/js/upload-form.js — gemeinsame Upload-Fehlerbehandlung fuer alle Dokumenten-Uploads
 * (Pruefbericht-Check, Angebotspruefung, Frequenzumrichter).
 *
 * - erkennt nicht unterstuetzte Dateien schon bei der Auswahl (Dateiendung, MIME-Typ, erste Bytes)
 * - wandelt Fotos (JPG, PNG; HEIC, wo der Browser es lesen kann) im Browser in ein PDF um,
 *   weil das Hub-Backend nur PDF annimmt (Sha, 11.12.2026: HTTP 400 PDF_REQUIRED).
 *   Die Umwandlung passiert lokal; das Foto verlaesst das Geraet nur als PDF ueber /api/upload.
 * - uebersetzt Fehlercodes von /api/upload in verstaendliche Meldungen mit Loesungsvorschlag
 * - zeigt Fehler am betroffenen Feld und zusaetzlich beim Absende-Button
 * - laesst alle Eingaben stehen; zaehlt keine Conversion bei Fehlern
 *
 * Sicherheit: Servertexte werden nie als HTML gesetzt (nur textContent). Keine Personendaten
 * oder Dateinamen in Analytics-Ereignissen. Die Pruefungen hier ersetzen keine Serverpruefung.
 */
(function (global) {
  'use strict';

  var MAX_FILES = 5;
  var MAX_TOTAL_BYTES = 4 * 1024 * 1024; // Vercel nimmt max. 4,5 MB je Anfrage an
  var MAX_FILE_BYTES = 4000000;          // Backend: DOCUMENT_TOO_LARGE ab 4.000.000 Byte je Datei
  var MAX_REQUEST_BYTES = 4500000;       // ganze Anfrage inkl. Multipart-Overhead (Vercel-Grenze)
  var MAX_IMAGE_PX = 2400;               // lange Kante des umgewandelten Fotos
  var JPEG_QUALITY = 0.85;
  var MAIL = 'documents@elevoniq.de';
  var FORMAT_HINT = 'PDF, JPG oder PNG. Fotos wandeln wir beim Hochladen automatisch in ein PDF um.';

  var KEEP = ' Ihre übrigen Angaben bleiben erhalten.';
  var MESSAGES = {
    PDF_REQUIRED: { field: 'file', message: 'Diese Datei können wir nur als PDF annehmen.', fix: 'Bitte wählen Sie die Datei erneut aus: Fotos (JPG, PNG) wandeln wir dabei automatisch in ein PDF um. Andere Dokumente speichern Sie bitte als PDF.' },
    FILE_TYPE: { field: 'file', message: 'Dieses Dateiformat können wir nicht verarbeiten.', fix: 'Möglich sind PDF, JPG und PNG. Bitte speichern Sie das Dokument als PDF und wählen Sie es erneut aus.' },
    FILE_TYPE_OFFICE: { field: 'file', message: 'Word- und Excel-Dateien können wir nicht direkt verarbeiten.', fix: 'Speichern Sie das Dokument bitte als PDF (Datei > Speichern unter > PDF) und wählen Sie es erneut aus.' },
    FILE_TYPE_HEIC: { field: 'file', message: 'Dieses Foto liegt im iPhone-Format HEIC vor, das Ihr Browser nicht umwandeln kann.', fix: 'Wählen Sie das Foto direkt auf dem iPhone aus oder exportieren Sie es als JPG (Mac: Vorschau > Exportieren).' },
    IMAGE_CONVERSION_FAILED: { field: 'file', message: 'Das Foto konnte nicht in ein PDF umgewandelt werden.', fix: 'Bitte wählen Sie ein anderes Foto aus oder senden Sie es per E-Mail.', mail: true },
    FILE_EMPTY: { field: 'file', message: 'Die ausgewählte Datei ist leer.', fix: 'Bitte wählen Sie die Datei erneut aus.' },
    FILE_REQUIRED: { field: 'file', message: 'Bitte wählen Sie eine Datei aus.', fix: 'Tippen Sie auf das Upload-Feld und wählen Sie ein PDF oder Foto aus.' },
    COVERAGE_FILES: { field: 'file', message: 'Für den Angebotsabgleich brauchen wir genau einen Prüfbericht und genau ein Angebot.', fix: 'Wählen Sie je eine Datei aus: oben den Prüfbericht, darunter das Reparaturangebot. Mehrseitige Unterlagen bitte als ein PDF.' },
    TOO_MANY_FILES: { field: 'file', message: 'Es sind zu viele Dateien ausgewählt.', fix: 'Möglich sind bis zu 5 Dateien. Wählen Sie die wichtigsten aus; weitere können Sie per E-Mail senden.', mail: true },
    FILE_TOO_LARGE: { field: 'file', message: 'Eine Datei ist größer als 4 MB.', fix: 'Fotos verkleinern wir automatisch. Bei großen PDFs laden Sie bitte nur die nötigen Seiten hoch oder senden die Unterlagen per E-Mail.', mail: true },
    PAYLOAD_TOO_LARGE: { field: 'file', message: 'Die Dateien sind zusammen zu groß.', fix: 'Möglich sind 4 MB. Fotos verkleinern wir automatisch. Bei großen PDFs laden Sie bitte nur die nötigen Seiten hoch oder senden die Unterlagen per E-Mail.', mail: true },
    PDF_ACTIVE_CONTENT: { field: 'file', message: 'Das PDF enthält aktive Inhalte (zum Beispiel Skripte) und wurde aus Sicherheitsgründen abgelehnt.', fix: 'Öffnen Sie das PDF und speichern Sie es über „Drucken > Als PDF speichern“ neu. Diese Kopie können Sie hochladen.' },
    EMAIL_INVALID: { field: 'email', message: 'Die E-Mail-Adresse ist nicht gültig.', fix: 'Bitte prüfen Sie die Schreibweise, zum Beispiel name@firma.de.' },
    TURNSTILE_MISSING: { field: 'security', message: 'Die Sicherheitsprüfung ist noch nicht abgeschlossen.', fix: 'Bitte warten Sie, bis die Sicherheitsprüfung über dem Button bestätigt ist, und senden Sie erneut.' + KEEP },
    TURNSTILE_FAILED: { field: 'security', message: 'Die Sicherheitsprüfung ist abgelaufen oder fehlgeschlagen.', fix: 'Bitte bestätigen Sie die Sicherheitsprüfung erneut und senden Sie noch einmal.' + KEEP },
    TURNSTILE_UNAVAILABLE: { field: 'security', message: 'Die Sicherheitsprüfung ist gerade nicht erreichbar.', fix: 'Bitte senden Sie in einigen Minuten erneut.' + KEEP },
    RATE_LIMIT: { field: 'form', message: 'In dieser Stunde wurden bereits viele Uploads gesendet.', fix: 'Bitte senden Sie später erneut. Tipp: Pro Upload können Sie bis zu 5 Dateien gleichzeitig senden. Eilige Unterlagen schicken Sie gern per E-Mail.' + KEEP, mail: true },
    RATE_LIMIT_UNAVAILABLE: { field: 'form', message: 'Der Upload ist gerade vorübergehend nicht möglich.', fix: 'Bitte senden Sie in wenigen Minuten erneut oder schicken Sie die Unterlagen per E-Mail.' + KEEP, mail: true },
    RATE_LIMIT_DAY: { field: 'form', message: 'Für heute sind keine weiteren Uploads möglich.', fix: 'Morgen geht es wieder. Tipp: Pro Upload können Sie bis zu 5 Dateien gleichzeitig senden. Für viele Anlagen schicken Sie die Unterlagen gern per E-Mail.' + KEEP, mail: true },
    RATE_LIMIT_SHORT: { field: 'form', message: 'Es wurden gerade sehr viele Uploads gesendet.', fix: 'Bitte warten Sie eine Minute und senden Sie dann erneut.' + KEEP },
    UPLOAD_IN_PROGRESS: { field: 'form', message: 'Ihr Upload wird noch verarbeitet.', fix: 'Bitte warten Sie einen Moment. Senden Sie nur erneut, wenn sich nach einer Minute nichts tut.' + KEEP },
    PENDING_CONFIRMATION_LIMIT: { field: 'form', message: 'Für diese E-Mail-Adresse warten bereits mehrere Uploads auf Bestätigung.', fix: 'Bitte bestätigen Sie zuerst die Links in den E-Mails, die wir Ihnen geschickt haben. Danach können Sie weitere Unterlagen senden.' + KEEP, mail: true },
    UPLOAD_BLOCKED: { field: 'form', message: 'Uploads sind vorübergehend gesperrt.', fix: 'Aus Sicherheitsgründen sind Uploads von diesem Anschluss pausiert. Bitte schreiben Sie uns, wenn es eilt.', mail: true },
    UPLOAD_INFECTED: { field: 'file', message: 'In einer Datei wurde Schadsoftware gefunden. Es wurde nichts gespeichert.', fix: 'Bitte senden Sie diese Datei nicht erneut. Ihr Gerät oder der ursprüngliche Absender der Datei könnte betroffen sein; lassen Sie es prüfen.' },
    VIRUS_SCAN_UNAVAILABLE: { field: 'form', message: 'Die Virenprüfung ist gerade nicht verfügbar. Es wurde nichts gespeichert.', fix: 'Bitte senden Sie in einigen Minuten unverändert erneut.' + KEEP },
    UPLOAD_PARTIAL: { field: 'form', message: 'Ein Teil Ihrer Dateien konnte nicht gespeichert werden.', fix: 'Bitte senden Sie die Anfrage unverändert erneut; bereits angekommene Dateien werden nicht doppelt gespeichert.' + KEEP, mail: true },
    IDEMPOTENCY_CONFLICT: { field: 'form', message: 'Die Anfrage konnte nicht zugeordnet werden.', fix: 'Bitte senden Sie die Anfrage noch einmal.' + KEEP, mail: true },
    NETWORK: { field: 'form', message: 'Die Verbindung ist abgebrochen.', fix: 'Bitte prüfen Sie Ihre Internetverbindung und senden Sie erneut.' + KEEP },
    UPSTREAM_UNAVAILABLE: { field: 'form', message: 'Der Dokumenten-Service ist vorübergehend nicht erreichbar.', fix: 'Bitte senden Sie in einigen Minuten erneut oder schicken Sie die Unterlagen per E-Mail.' + KEEP, mail: true },
    UPSTREAM_REJECTED: { field: 'form', message: 'Die Unterlagen konnten gerade nicht angenommen werden.', fix: 'Bitte senden Sie erneut oder schicken Sie die Unterlagen per E-Mail.' + KEEP, mail: true },
    SERVER_CONFIG: { field: 'form', message: 'Der Upload ist vorübergehend nicht verfügbar.', fix: 'Bitte schicken Sie die Unterlagen per E-Mail; wir kümmern uns darum.' + KEEP, mail: true },
    ORIGIN_DENIED: { field: 'form', message: 'Die Anfrage konnte nicht gesendet werden.', fix: 'Bitte laden Sie die Seite über elevoniq.de neu oder schicken Sie die Unterlagen per E-Mail.', mail: true },
    FORM_INVALID: { field: 'form', message: 'Die Anfrage konnte nicht verarbeitet werden.', fix: 'Bitte prüfen Sie Ihre Angaben und senden Sie erneut oder schicken Sie die Unterlagen per E-Mail.' + KEEP, mail: true },
    UNKNOWN: { field: 'form', message: 'Beim Senden ist ein Fehler aufgetreten.', fix: 'Bitte senden Sie erneut oder schicken Sie die Unterlagen per E-Mail.' + KEEP, mail: true }
  };

  // Wartezeit aus Retry-After (Sekunden) als kurze deutsche Angabe
  function formatWait(seconds) {
    var s = Number(seconds);
    if (!(s > 0)) return '';
    var min = Math.ceil(s / 60);
    if (min <= 1) return 'in etwa einer Minute';
    if (min < 90) return 'in etwa ' + min + ' Minuten';
    return 'in etwa ' + Math.round(min / 60) + ' Stunden';
  }

  function formatMb(bytes) {
    var v = Math.max(Math.round(bytes / 1048576 * 10) / 10, 0.1);
    return v.toFixed(1).replace('.', ',');
  }

  // Liefert { code, message, fix, field, mail } fuer einen Fehlercode; detail ergaenzt die Meldung.
  function describe(code, detail) {
    var def = MESSAGES[code] || MESSAGES.UNKNOWN;
    return {
      code: MESSAGES[code] ? code : 'UNKNOWN',
      field: def.field,
      message: detail ? def.message.replace(/\.$/, '') + ': ' + detail + '.' : def.message,
      fix: def.fix,
      mail: !!def.mail
    };
  }

  /* ---------- Dateiart erkennen ---------- */

  var OFFICE_EXT = /\.(docx?|xlsx?|pptx?|odt|ods|rtf|pages|numbers)$/i;
  var HEIC = /\.(heic|heif)$/i;

  function startsWith(bytes, sig) {
    for (var i = 0; i < sig.length; i++) if (bytes[i] !== sig[i]) return false;
    return true;
  }

  // Erkennt die Dateiart anhand der ersten Bytes (verlaesslicher als Endung oder MIME-Typ).
  function sniff(bytes, name, type) {
    if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return 'pdf';
    if (startsWith(bytes, [0xFF, 0xD8, 0xFF])) return 'jpeg';
    if (startsWith(bytes, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'png';
    // ISO-BMFF "ftyp" mit Marke heic/heix/heif/mif1/msf1 (iPhone-Fotos); Videos (mp4, qt) nicht
    if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      var brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
      if (/^(heic|heix|heif|hevc|mif1|msf1)$/.test(brand)) return 'heic';
      return 'unknown';
    }
    if (HEIC.test(name || '') || /hei[cf]/i.test(type || '')) return 'heic';
    if (OFFICE_EXT.test(name || '') || startsWith(bytes, [0x50, 0x4B, 0x03, 0x04]) || startsWith(bytes, [0xD0, 0xCF, 0x11, 0xE0])) return 'office';
    if (/^image\//i.test(type || '')) return 'image';
    return 'unknown';
  }

  function readHead(file) {
    if (file.slice && file.slice(0, 16).arrayBuffer) {
      return file.slice(0, 16).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    }
    return new Promise(function (resolve) {
      var r = new FileReader();
      r.onload = function () { resolve(new Uint8Array(r.result)); };
      r.onerror = function () { resolve(new Uint8Array(0)); };
      r.readAsArrayBuffer(file.slice(0, 16));
    });
  }

  function inspect(file) {
    return readHead(file).then(function (head) {
      return { file: file, kind: file.size === 0 ? 'empty' : sniff(head, file.name, file.type) };
    });
  }

  // Prueft eine Auswahl vor dem Absenden. Gibt null oder einen beschriebenen Fehler zurueck.
  function checkSelection(items) {
    if (items.length > MAX_FILES) return describe('TOO_MANY_FILES', items.length + ' ausgewählt, möglich sind ' + MAX_FILES);
    var pdfBytes = 0;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var name = '„' + it.file.name + '“';
      if (it.kind === 'empty') return describe('FILE_EMPTY', name);
      if (it.kind === 'office') return describe('FILE_TYPE_OFFICE', name);
      if (it.kind === 'unknown') return describe('FILE_TYPE', name);
      if (it.kind === 'pdf') {
        if (it.file.size > MAX_FILE_BYTES) return describe('FILE_TOO_LARGE', name + ' hat ' + formatMb(it.file.size) + ' MB');
        pdfBytes += it.file.size;
      }
    }
    if (pdfBytes > MAX_TOTAL_BYTES) return describe('PAYLOAD_TOO_LARGE', 'zusammen ' + formatMb(pdfBytes) + ' MB');
    return null;
  }

  /* ---------- Foto -> PDF ---------- */

  function bytesOf(str) {
    var out = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xFF;
    return out;
  }

  // Baut ein einseitiges PDF 1.4 mit einem JPEG-Bild (DCTDecode, keine Skripte, keine Aktionen).
  // Seitengroesse: lange Kante 842 pt (A4), Seitenverhaeltnis wie das Foto.
  function buildPdfFromJpeg(jpeg, width, height) {
    var longSide = 842;
    var pw = width >= height ? longSide : Math.round(longSide * width / height);
    var ph = width >= height ? Math.round(longSide * height / width) : longSide;
    var content = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q\n';
    var chunks = [];
    var offsets = [];
    var length = 0;
    function push(part) { var b = typeof part === 'string' ? bytesOf(part) : part; chunks.push(b); length += b.length; }
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    function obj(n, body, stream) {
      offsets[n] = length;
      push(n + ' 0 obj\n' + body + '\n');
      if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
      push('endobj\n');
    }
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
    obj(4, '<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>', jpeg);
    obj(5, '<< /Length ' + content.length + ' >>', bytesOf(content));
    var xref = length;
    var x = 'xref\n0 6\n0000000000 65535 f \n';
    for (var i = 1; i <= 5; i++) x += ('0000000000' + offsets[i]).slice(-10) + ' 00000 n \n';
    push(x + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(length);
    var pos = 0;
    for (var c = 0; c < chunks.length; c++) { out.set(chunks[c], pos); pos += chunks[c].length; }
    return out;
  }

  // createImageBitmap braucht keine Objekt-URL (CSP img-src erlaubt kein blob:).
  // Fallback: Data-URL ueber FileReader, die die CSP (data:) zulaesst.
  function decodeImage(file) {
    if (global.createImageBitmap) {
      return global.createImageBitmap(file, { imageOrientation: 'from-image' })
        .catch(function () { return global.createImageBitmap(file); })
        .catch(function () { return decodeWithImg(file); });
    }
    return decodeWithImg(file);
  }

  function decodeWithImg(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('read')); };
      reader.onload = function () {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error('decode')); };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function pdfName(name) {
    var base = String(name || 'foto').replace(/\.[^.]+$/, '') || 'foto';
    return base + '.pdf';
  }

  function imageToPdf(file) {
    return decodeImage(file).then(function (img) {
      var w = img.width || img.naturalWidth;
      var h = img.height || img.naturalHeight;
      if (!w || !h) throw new Error('size');
      var scale = Math.min(1, MAX_IMAGE_PX / Math.max(w, h));
      var cw = Math.max(1, Math.round(w * scale));
      var ch = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; // transparente PNG-Bereiche weiss statt schwarz
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      if (img.close) img.close();
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error('encode')); }, 'image/jpeg', JPEG_QUALITY);
      }).then(function (blob) { return blob.arrayBuffer(); }).then(function (buf) {
        var pdf = buildPdfFromJpeg(new Uint8Array(buf), cw, ch);
        return new File([pdf], pdfName(file.name), { type: 'application/pdf', lastModified: Date.now() });
      });
    });
  }

  // Wandelt Fotos um; PDFs bleiben unveraendert. Ergebnis: { files } oder { error }.
  function prepare(items) {
    return items.reduce(function (chain, it) {
      return chain.then(function (acc) {
        if (acc.error) return acc;
        if (it.kind === 'pdf') { acc.files.push(it.file); return acc; }
        return imageToPdf(it.file).then(function (pdf) {
          acc.files.push(pdf);
          acc.converted++;
          return acc;
        }, function () {
          acc.error = describe(it.kind === 'heic' ? 'FILE_TYPE_HEIC' : 'IMAGE_CONVERSION_FAILED', '„' + it.file.name + '“');
          return acc;
        });
      });
    }, Promise.resolve({ files: [], converted: 0, error: null }));
  }

  /* ---------- Anzeige ---------- */

  function fieldBox(input) {
    return (input.closest && (input.closest('.ev-field-upload') || input.closest('.form-group') || input.closest('label'))) || input;
  }

  function errorElFor(input) {
    var id = (input.id || input.name || 'feld') + '-eiq-error';
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('p');
      el.id = id;
      el.className = 'eiq-field-error';
      el.setAttribute('role', 'alert');
      var box = fieldBox(input);
      box.parentNode.insertBefore(el, box.nextSibling);
    }
    return el;
  }

  function addDescribedBy(input, id, on) {
    var ids = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    var i = ids.indexOf(id);
    if (on && i < 0) ids.push(id);
    if (!on && i >= 0) ids.splice(i, 1);
    if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
    else input.removeAttribute('aria-describedby');
  }

  function fill(el, info) {
    el.textContent = '';
    var strong = document.createElement('strong');
    strong.textContent = info.message;
    el.appendChild(strong);
    el.appendChild(document.createTextNode(' ' + info.fix));
    if (info.mail) {
      el.appendChild(document.createTextNode(' E-Mail: '));
      var a = document.createElement('a');
      a.href = 'mailto:' + MAIL;
      a.textContent = MAIL;
      el.appendChild(a);
    }
  }

  function showFieldError(input, info) {
    if (!input) return;
    var el = errorElFor(input);
    fill(el, info);
    el.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    addDescribedBy(input, el.id, true);
    var box = fieldBox(input);
    if (box && box.classList) box.classList.add('eiq-has-error');
  }

  function clearFieldError(input) {
    if (!input) return;
    var el = document.getElementById((input.id || input.name || 'feld') + '-eiq-error');
    if (el) { el.hidden = true; el.textContent = ''; addDescribedBy(input, el.id, false); }
    input.removeAttribute('aria-invalid');
    var box = fieldBox(input);
    if (box && box.classList) box.classList.remove('eiq-has-error');
  }

  function showSummary(el, info) {
    if (!el) return;
    fill(el, info);
    el.style.display = 'block';
  }

  function focusField(input) {
    if (!input) return;
    var target = fieldBox(input);
    try { input.focus({ preventScroll: true }); } catch (_) { try { input.focus(); } catch (__) {} }
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ---------- Tracking (nur mit Einwilligung, ohne Personendaten) ---------- */

  function track(name, params, done) {
    var finished = false;
    function finish() { if (finished) return; finished = true; if (typeof done === 'function') done(); }
    try {
      if (!global.elevoniqConsent || !global.elevoniqConsent.hasAnalytics()) { finish(); return; }
      global.dataLayer = global.dataLayer || [];
      var p = {};
      for (var k in params) if (Object.prototype.hasOwnProperty.call(params, k)) p[k] = params[k];
      if (typeof done === 'function') { p.event_callback = finish; p.event_timeout = 2000; setTimeout(finish, 2000); }
      // gtag.js liest arguments-Objekte; gleiche Form wie die uebrigen Seiten
      (function () { global.dataLayer.push(arguments); })('event', name, p);
    } catch (e) { finish(); }
  }

  /* ---------- Auswahl beobachten ---------- */

  // Prueft die Auswahl sofort beim Waehlen und zeigt Hinweis oder Fehler am Feld.
  function watch(input, statusEl) {
    if (!input) return;
    input.addEventListener('change', function () {
      clearFieldError(input);
      var files = input.files ? Array.prototype.slice.call(input.files) : [];
      if (statusEl) statusEl.textContent = '';
      if (!files.length) return;
      Promise.all(files.map(inspect)).then(function (items) {
        var error = checkSelection(items);
        if (error) { showFieldError(input, error); if (statusEl) statusEl.textContent = ''; return; }
        if (!statusEl) return;
        var photos = items.filter(function (it) { return it.kind !== 'pdf'; }).length;
        var names = files.map(function (f) { return f.name; }).join(', ');
        statusEl.textContent = (files.length === 1 ? '1 Datei ausgewählt: ' : files.length + ' Dateien ausgewählt: ') + names +
          (photos ? (photos === 1 ? '. Das Foto wird als PDF übertragen.' : '. Die Fotos werden als PDF übertragen.') : '');
      });
    });
  }

  /* ---------- Absenden ---------- */

  function resetTurnstile() {
    if (global.turnstile && typeof global.turnstile.reset === 'function') {
      try { global.turnstile.reset(); } catch (_) {}
    }
  }

  // Idempotency-Key (Backend-Handoff 17.12.2026): einmal je Absendung erzeugt und bei jeder
  // Wiederholung derselben Anfrage wiederverwendet. Jede Aenderung im Formular, ein Erfolg oder
  // ein Konflikt beendet die Absendung; der naechste Versuch bekommt einen neuen Schluessel.
  var submissionKeys = typeof WeakMap === 'function' ? new WeakMap() : null;
  function newKey() {
    var c = global.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    var bytes = new Uint8Array(16);
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
    else for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    var hex = '';
    for (var j = 0; j < bytes.length; j++) hex += (bytes[j] < 16 ? '0' : '') + bytes[j].toString(16);
    return hex;
  }
  function submissionKey(form) {
    if (!submissionKeys || !form) return newKey();
    var entry = submissionKeys.get(form);
    if (!entry) {
      entry = { key: null };
      submissionKeys.set(form, entry);
      var reset = function () { entry.key = null; };
      form.addEventListener('input', reset);
      form.addEventListener('change', reset);
    }
    if (!entry.key) entry.key = newKey();
    return entry.key;
  }
  function endSubmission(form) {
    var entry = submissionKeys && form ? submissionKeys.get(form) : null;
    if (entry) entry.key = null;
  }

  // Codes, bei denen die Wartezeit aus Retry-After angezeigt wird
  var WAIT_CODES = ['RATE_LIMIT', 'RATE_LIMIT_SHORT', 'UPLOAD_BLOCKED', 'VIRUS_SCAN_UNAVAILABLE'];

  /*
   * opts: form, button, busyText, summary (Element beim Button), queueType, produkt,
   *       fileInputs [input], emailInput, buildFormData(fd) -> fd (optional),
   *       onSuccess(result) (Conversion + Weiterleitung, nur nach HTTP 2xx);
   *       result.pendingVerification: Verarbeitung startet erst nach Bestaetigung der E-Mail-Adresse
   */
  function submit(opts) {
    var form = opts.form;
    var button = opts.button;
    var idleText = button ? button.textContent : '';
    var fileInputs = (opts.fileInputs || []).filter(Boolean);

    fileInputs.concat([opts.emailInput]).forEach(clearFieldError);
    if (opts.summary) opts.summary.style.display = 'none';

    function setBusy(text) { if (button) { button.disabled = true; button.textContent = text; } }
    function idle() { if (button) { button.disabled = false; button.textContent = idleText; } }

    function fail(info, input, phase) {
      var target = input;
      if (!target && info.field === 'file') target = fileInputs[0];
      if (!target && info.field === 'email') target = opts.emailInput;
      if (target) showFieldError(target, info);
      showSummary(opts.summary, info);
      if (phase === 'server') resetTurnstile(); // Token ist nach einem Serverversuch verbraucht
      idle();
      focusField(target || button);
      track('form_upload_fehler', { produkt: opts.produkt || '', fehler_code: info.code, phase: phase });
    }

    var perInput = fileInputs.map(function (input) {
      return { input: input, files: input.files ? Array.prototype.slice.call(input.files) : [] };
    });

    setBusy('Dateien werden geprüft…');
    return Promise.all(perInput.map(function (p) {
      return Promise.all(p.files.map(inspect)).then(function (items) { p.items = items; return p; });
    })).then(function () {
      var all = [];
      for (var i = 0; i < perInput.length; i++) {
        var err = checkSelection(perInput[i].items);
        if (err) { fail(err, perInput[i].input, 'client'); return; }
        all = all.concat(perInput[i].items);
      }
      if (all.length > MAX_FILES) { fail(describe('TOO_MANY_FILES', all.length + ' ausgewählt, möglich sind ' + MAX_FILES), fileInputs[0], 'client'); return; }
      var hasPhotos = all.some(function (it) { return it.kind !== 'pdf'; });
      if (hasPhotos) setBusy('Fotos werden vorbereitet…');
      return Promise.all(perInput.map(function (p) {
        return prepare(p.items).then(function (r) { p.prepared = r; return p; });
      })).then(function () {
        var total = 0;
        var tooBig = null;
        for (var j = 0; j < perInput.length; j++) {
          if (perInput[j].prepared.error) { fail(perInput[j].prepared.error, perInput[j].input, 'client'); return; }
          perInput[j].prepared.files.forEach(function (f) { total += f.size; if (f.size > MAX_FILE_BYTES && !tooBig) tooBig = { f: f, input: perInput[j].input }; });
        }
        if (tooBig) {
          fail(describe('FILE_TOO_LARGE', '„' + tooBig.f.name + '“ hat ' + formatMb(tooBig.f.size) + ' MB'), tooBig.input, 'client');
          return;
        }
        if (total > MAX_TOTAL_BYTES) {
          fail(describe('PAYLOAD_TOO_LARGE', 'zusammen ' + formatMb(total) + ' MB'), fileInputs[0], 'client');
          return;
        }
        var fd = new FormData(form);
        perInput.forEach(function (p) {
          var name = p.input.getAttribute('name');
          fd.delete(name);
          p.prepared.files.forEach(function (f) { fd.append(name, f, f.name); });
        });
        fd.set('queueType', opts.queueType);
        if (typeof opts.buildFormData === 'function') fd = opts.buildFormData(fd) || fd;
        setBusy(opts.busyText || 'Wird hochgeladen…');
        // Exakte Groesse der Anfrage inkl. Multipart-Overhead pruefen, bevor gesendet wird
        return new Response(fd).blob().then(function (b) { return b.size; }, function () { return 0; }).then(function (requestBytes) {
          if (requestBytes > MAX_REQUEST_BYTES) {
            fail(describe('PAYLOAD_TOO_LARGE', 'zusammen ' + formatMb(requestBytes) + ' MB'), fileInputs[0], 'client');
            return;
          }
          return fetch('/api/upload', { method: 'POST', body: fd, headers: { 'Idempotency-Key': submissionKey(form) } });
        }).then(function (r) {
          if (!r) return;
          if (r.ok) {
            return r.json().catch(function () { return {}; }).then(function (body) {
              endSubmission(form);
              var result = { pendingVerification: !!(body && body.pendingVerification === true) };
              if (typeof opts.onSuccess === 'function') opts.onSuccess(result);
            });
          }
          return r.json().catch(function () { return {}; }).then(function (body) {
            var code = body && typeof body.code === 'string' ? body.code : '';
            if (!code) code = r.status === 413 ? 'PAYLOAD_TOO_LARGE' : r.status === 429 ? 'RATE_LIMIT' : 'UNKNOWN';
            if (code === 'IDEMPOTENCY_CONFLICT') endSubmission(form);
            var info = describe(code);
            var wait = formatWait(r.headers.get('Retry-After') || (body && body.retryAfter));
            if (wait && WAIT_CODES.indexOf(code) !== -1) info.fix = 'Bitte senden Sie ' + wait + ' erneut. ' + info.fix.replace(/^(Bitte|Aus Sicherheitsgründen) [^.]*\.\s*/, '');
            fail(info, null, 'server');
          });
        }, function () {
          fail(describe('NETWORK'), null, 'server');
        });
      });
    }).catch(function () {
      fail(describe('UNKNOWN'), null, 'client');
    });
  }

  // Ziel der Danke-Seite; bei ausstehender E-Mail-Bestaetigung mit Hinweis (bestaetigung=1)
  function thanksUrl(produkt, result) {
    return '/danke/?produkt=' + encodeURIComponent(produkt) + (result && result.pendingVerification ? '&bestaetigung=1' : '');
  }

  global.EIQUpload = {
    FORMAT_HINT: FORMAT_HINT,
    thanksUrl: thanksUrl,
    MAX_FILES: MAX_FILES,
    MAX_TOTAL_BYTES: MAX_TOTAL_BYTES,
    MESSAGES: MESSAGES,
    describe: describe,
    sniff: sniff,
    checkSelection: checkSelection,
    buildPdfFromJpeg: buildPdfFromJpeg,
    imageToPdf: imageToPdf,
    showFieldError: showFieldError,
    clearFieldError: clearFieldError,
    watch: watch,
    track: track,
    submit: submit
  };
})(typeof window !== 'undefined' ? window : globalThis);
