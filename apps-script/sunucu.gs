/**
 * Bütçe Defteri — Apps Script sunucu katmanı (v2, 2026-12-06)
 *
 * Apps Script projesinde Kod.gs'in sonunda durur. Üstteki asıl kodda doGet/doPost
 * _doGetOrig/_doPostOrig olarak yeniden adlandırılmıştır; buradaki fonksiyonlar
 * readAll, writeConfig, getOrCreateSheet, sheetToObjects, clearDataRows'u kullanır.
 * Şifre koda yazılmaz: Proje Ayarları › Komut Dosyası Özellikleri › APP_KEY
 *
 * POST gövdesi: { key, action, ... }
 *  - load                      → { config, expenses, incomes, savings }  (kayıtlarda "by" = kim girdi)
 *  - ops   { ops: [op, ...] }  → tek tek işlem; tekrar gönderilse de güvenli (idempotent)
 *        op = { op:'add'|'update', type:'exp'|'inc'|'sav', entry }
 *           | { op:'delete', type, id }
 *           | { op:'config', config }
 *           | { op:'renameCategory', type:'exp'|'inc', from, to }
 *  - save  { config, expenses, incomes, savings }  → tamamını üzerine yazar (yedekten geri yükleme)
 * GET hiçbir veri döndürmez.
 */

var ENTRY_SHEETS_ = {
  exp: { name: 'Giderler',   headers: ['id', 'tarih', 'tutar', 'kategori', 'aciklama', 'kim'], keys: ['id', 'date', 'amount', 'category', 'description', 'by'], catCol: 4 },
  inc: { name: 'Gelirler',   headers: ['id', 'tarih', 'tutar', 'aciklama', 'kategori', 'kim'], keys: ['id', 'date', 'amount', 'description', 'category', 'by'], catCol: 5 },
  sav: { name: 'Birikimler', headers: ['id', 'tarih', 'miktar', 'arac', 'aciklama', 'kim'],   keys: ['id', 'date', 'amount', 'instrument', 'description', 'by'] }
};
var TZ_ = 'Europe/Istanbul';

function doGet(e) {
  return guvenlikJson_({ ok: false, error: 'unauthorized' });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return guvenlikJson_({ ok: false, error: 'bad_request' });
  }
  var beklenen = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  if (!beklenen) {
    return guvenlikJson_({ ok: false, error: 'APP_KEY ayarlanmamış' });
  }
  if (!body || typeof body.key !== 'string' || body.key !== beklenen) {
    Utilities.sleep(1500); // deneme-yanılmayı yavaşlatır
    return guvenlikJson_({ ok: false, error: 'unauthorized' });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  try {
    if (body.action === 'load') {
      return guvenlikJson_(loadAll_(ss));
    }
    if (body.action === 'ops' || body.action === 'save') {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        if (body.action === 'save') {
          saveAll_(ss, body);
          return guvenlikJson_({ ok: true });
        }
        var ops = Array.isArray(body.ops) ? body.ops : [];
        ops.forEach(function (op) { applyOp_(ss, op); });
        return guvenlikJson_({ ok: true, applied: ops.length });
      } finally {
        lock.releaseLock();
      }
    }
    return guvenlikJson_({ ok: false, error: 'bad_request' });
  } catch (err) {
    return guvenlikJson_({ ok: false, error: String(err && err.message || err) });
  }
}

function guvenlikJson_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- okuma ----------
function loadAll_(ss) {
  var data = readAll(ss);
  data.expenses = readEntries_(ss, 'exp');
  data.incomes = readEntries_(ss, 'inc');
  data.savings = readEntries_(ss, 'sav');
  var cfgSheet = getOrCreateSheet(ss, 'PlanKategoriler', ['kategori', 'planlanan', 'sabit']);
  data.config.categories = sheetToObjects(cfgSheet, ['name', 'planned', 'fixed']).map(function (r) {
    var f = String(r.fixed).toLowerCase();
    return { name: String(r.name), planned: Number(r.planned) || 0, fixed: f === '' ? null : (f === 'evet' || f === 'true') };
  });
  return data;
}

function entrySheet_(ss, type) {
  var spec = ENTRY_SHEETS_[type];
  if (!spec) { throw new Error('bilinmeyen tür: ' + type); }
  var sheet = getOrCreateSheet(ss, spec.name, spec.headers);
  if (sheet.getLastColumn() < spec.headers.length) {
    sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
  }
  return sheet;
}

function cellDate_(v) {
  if (v instanceof Date) { return Utilities.formatDate(v, TZ_, 'yyyy-MM-dd'); }
  return String(v || '').slice(0, 10);
}

function readEntries_(ss, type) {
  var spec = ENTRY_SHEETS_[type];
  var sheet = entrySheet_(ss, type);
  var last = sheet.getLastRow();
  if (last < 2) { return []; }
  return sheet.getRange(2, 1, last - 1, spec.keys.length).getValues()
    .filter(function (row) { return row[0] !== '' && row[0] !== null; })
    .map(function (row) {
      var o = {};
      spec.keys.forEach(function (k, i) { o[k] = row[i]; });
      o.id = String(o.id);
      o.date = cellDate_(o.date);
      o.amount = Number(o.amount) || 0;
      o.by = String(o.by || '');
      return o;
    });
}

// ---------- yazma ----------
function entryRow_(type, e) {
  return ENTRY_SHEETS_[type].keys.map(function (k) {
    if (k === 'amount') { return Number(e.amount) || 0; }
    if (k === 'date') { return String(e.date || '').slice(0, 10); }
    if (k === 'instrument') { return e.instrument || 'TL Nakit'; }
    return e[k] === undefined || e[k] === null ? '' : String(e[k]);
  });
}

function findRow_(sheet, id) {
  var last = sheet.getLastRow();
  if (last < 2) { return -1; }
  var cell = sheet.getRange(2, 1, last - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  return cell ? cell.getRow() : -1;
}

function writeRow_(sheet, rowIndex, row) {
  sheet.getRange(rowIndex, 2).setNumberFormat('@'); // tarih düz metin kalsın
  sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
}

function applyOp_(ss, op) {
  if (!op || !op.op) { return; }
  if (op.op === 'add' || op.op === 'update') {
    if (!op.entry || !op.entry.id) { return; }
    var sheet = entrySheet_(ss, op.type);
    var row = findRow_(sheet, op.entry.id);
    if (row > 0 && op.op === 'add') { return; } // aynı kayıt ikinci kez gelirse yok say
    writeRow_(sheet, row > 0 ? row : sheet.getLastRow() + 1, entryRow_(op.type, op.entry));
    return;
  }
  if (op.op === 'delete') {
    var s = entrySheet_(ss, op.type);
    var r = findRow_(s, op.id);
    if (r > 0) { s.deleteRow(r); }
    return;
  }
  if (op.op === 'config') {
    writeConfigAll_(ss, op.config || {});
    return;
  }
  if (op.op === 'renameCategory') {
    var spec = ENTRY_SHEETS_[op.type];
    if (!spec || !spec.catCol || !op.from || !op.to) { return; }
    var cs = entrySheet_(ss, op.type);
    var last = cs.getLastRow();
    if (last < 2) { return; }
    cs.getRange(2, spec.catCol, last - 1, 1).createTextFinder(String(op.from)).matchEntireCell(true).replaceAllWith(String(op.to));
  }
}

function writeConfigAll_(ss, config) {
  writeConfig(ss, config);
  var cats = config.categories || [];
  var catSheet = getOrCreateSheet(ss, 'PlanKategoriler', ['kategori', 'planlanan', 'sabit']);
  catSheet.getRange(1, 1, 1, 3).setValues([['kategori', 'planlanan', 'sabit']]);
  if (cats.length > 0) {
    catSheet.getRange(2, 3, cats.length, 1).setValues(cats.map(function (c) {
      return [c.fixed === true ? 'evet' : (c.fixed === false ? 'hayır' : '')];
    }));
  }
}

function saveAll_(ss, payload) {
  writeConfigAll_(ss, payload.config || {});
  [['exp', payload.expenses], ['inc', payload.incomes], ['sav', payload.savings]].forEach(function (p) {
    var type = p[0], list = Array.isArray(p[1]) ? p[1] : [];
    var sheet = entrySheet_(ss, type);
    clearDataRows(sheet);
    if (list.length === 0) { return; }
    var rows = list.map(function (e) { return entryRow_(type, e); });
    sheet.getRange(2, 2, rows.length, 1).setNumberFormat('@');
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  });
}
