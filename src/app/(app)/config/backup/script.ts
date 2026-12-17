/** ব্যবহারকারীর নিজের Google Apps Script-এ পেস্ট করার কোড। প্রথম function-টাই Run চাপলে চলে */
export const appsScript = (erp: string, key: string) => `/* ERP-র ব্যাকআপ প্রতি শুক্রবার ভোরে Google Drive-এর "ERP Backup" ফোল্ডারে রাখে।
   এই লেখার ভেতরে গোপন চাবি আছে। কাউকে দেখাবেন না, পাঠাবেন না। */
function shuruKorun() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('erpBackup').timeBased().onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(4).inTimezone('Asia/Dhaka').create();
  erpBackup();
  Logger.log('সব ঠিক আছে। প্রথম ব্যাকআপ Drive-এর "ERP Backup" ফোল্ডারে জমা হয়েছে।');
}

var ERP = '${erp}';
var KEY = '${key}';

function erpBackup() {
  var err;
  for (var n = 0; n < 3; n++) {
    try { return nao(); } catch (e) { err = e; if (String(e).indexOf('চাবি') >= 0) break; Utilities.sleep(20000); }
  }
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'ERP ব্যাকআপ হয়নি',
    'এই সপ্তাহের ব্যাকআপ Google Drive-এ জমা হয়নি।\\n\\nকারণ: ' + err + '\\n\\nERP-তে ঢুকে কনফিগ > ব্যাকআপ থেকে হাতে একটা নামিয়ে রাখুন।');
  throw err;
}

function nao() {
  var opt = { headers: { Authorization: 'Bearer ' + KEY }, muteHttpExceptions: true, followRedirects: false };
  var r = UrlFetchApp.fetch(ERP + '/api/backup/drive', opt);
  if (r.getResponseCode() === 401) throw new Error('চাবি মেলেনি। ERP-তে নতুন চাবি বানানো হয়ে থাকলে নতুন লেখাটা এখানে পেস্ট করুন।');
  if (r.getResponseCode() !== 200) throw new Error('ERP সাড়া দেয়নি (' + r.getResponseCode() + ')');
  var h = {}, all = r.getAllHeaders();
  for (var k in all) h[k.toLowerCase()] = String(all[k]);
  var size = r.getContent().length;
  if (!size || size !== Number(h['x-backup-bytes'])) throw new Error('ফাইল পুরো আসেনি');

  var dir = folder();
  dir.createFile(r.getBlob().setContentType('application/zip').setName(h['x-backup-name']));
  UrlFetchApp.fetch(ERP + '/api/backup/drive', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ bytes: size }), headers: opt.headers, muteHttpExceptions: true });
  gochhano(dir);
}

function folder() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('dir');
  if (id) { try { var d = DriveApp.getFolderById(id); if (!d.isTrashed()) return d; } catch (e) {} }
  var f = DriveApp.createFolder('ERP Backup');
  p.setProperty('dir', f.getId());
  return f;
}

// শেষ ১২টা, আর তার আগের প্রতি মাসের প্রথমটা থাকে। বাকিগুলো ট্র্যাশে (৩০ দিন পর্যন্ত ফেরানো যায়)
function gochhano(dir) {
  var l = [], it = dir.getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^erp-backup-\\d{4}-\\d{2}-\\d{2}-\\d{4}\\.zip$/.test(f.getName())) l.push(f); }
  l.sort(function (a, b) { return a.getName() < b.getName() ? -1 : 1; });
  var mash = {};
  l.forEach(function (f, i) {
    var m = f.getName().slice(11, 18), first = !mash[m];
    mash[m] = true;
    if (!first && i < l.length - 12) f.setTrashed(true);
  });
}
`;
