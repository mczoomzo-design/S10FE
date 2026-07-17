/**
 * ระบบรับ-คืนเครื่อง Samsung S10 FE — JSON API
 * โรงเรียนเลยอนุกูลวิทยา
 *
 * ไฟล์นี้อยู่ใน Apps Script เท่านั้น (ไม่ต้องอัป GitHub ก็ได้ แต่แนะนำให้อัปไว้เป็น backup)
 * หน้าเว็บทั้งหมดอยู่บน GitHub Pages และเรียกเข้ามาที่ doPost()
 */

const SHEET_STUDENTS = 'Students';
const SHEET_TEACHERS = 'Teachers';
const SHEET_DEVICES  = 'Devices';
const SHEET_RECORDS  = 'Records';

const ST_BORROWED = 'กำลังยืม';
const ST_RETURNED = 'คืนแล้ว';
const ST_WAIVED   = 'สละสิทธิ์';

function prop(k) { return PropertiesService.getScriptProperties().getProperty(k); }

// ============ ENTRY POINTS ============

/**
 * GET — ใช้เช็คว่า deploy สำเร็จและ URL ถูกต้อง
 * เปิด URL ในเบราว์เซอร์ควรเห็น {"ok":true,"data":{"service":"S10FE API",...}}
 */
function doGet() {
  return json({ ok: true, data: {
    service: 'S10FE API',
    version: '2.0',
    time: new Date().toISOString()
  }});
}

/**
 * POST — ทุกคำสั่งเข้าทางนี้
 * frontend ส่งด้วย Content-Type: text/plain เพื่อเลี่ยง CORS preflight
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents)
      return json({ ok: false, error: 'ไม่พบข้อมูลที่ส่งมา' });
    return json(handle(JSON.parse(e.postData.contents)));
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function handle(body) {
  try {
    const action = body.action;
    const p = body.payload || {};
    const map = {
      ping:            () => ({ pong: true }),
      bootstrap:       () => apiBootstrap(),
      getStudents:     () => apiGetStudents(p),
      getFreeDevices:  () => apiGetFreeDevices(),
      submitReceipt:   () => apiSubmitReceipt(p),
      verifyToken:     () => apiVerifyToken(p),
      getClassRoster:  () => apiGetClassRoster(p),
      submitReturn:    () => apiSubmitReturn(p),
      adminLogin:      () => apiAdminLogin(p),
      adminSummary:    () => apiAdminSummary(p),
      adminRecords:    () => apiAdminRecords(p),
      adminIssueToken: () => apiAdminIssueToken(p),
      adminGetSettings: () => apiAdminGetSettings(p),
      adminSaveSettings: () => apiAdminSaveSettings(p)
    };
    if (!map[action]) throw new Error('ไม่รู้จักคำสั่ง: ' + action);
    return { ok: true, data: map[action]() };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
}

// ============ HELPERS ============

function ss() {
  // สคริปต์ผูกกับ Sheets อยู่แล้ว — ไม่ต้องตั้งค่า SS_ID
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * เรียงลำดับรหัสนักเรียนแบบธรรมชาติ
 * - เลขล้วน   -> 2, 10, 12345 (ไม่ใช่ 10, 12345, 2)
 * - มีตัวอักษร -> S2, S102, S1001 (แยกส่วนตัวอักษร/ตัวเลขมาเทียบทีละท่อน)
 */
function cmpNo(a, b) {
  const x = String(a).trim(), y = String(b).trim();
  if (/^\d+$/.test(x) && /^\d+$/.test(y)) return Number(x) - Number(y);
  // ตัดเป็นท่อนๆ: "S1001" -> ["S", "1001"]
  const rx = /(\d+|\D+)/g;
  const ax = x.match(rx) || [], ay = y.match(rx) || [];
  for (let i = 0; i < Math.max(ax.length, ay.length); i++) {
    const p = ax[i], q = ay[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const np = /^\d+$/.test(p), nq = /^\d+$/.test(q);
    if (np && nq) {
      const d = Number(p) - Number(q);
      if (d !== 0) return d;
    } else {
      const c = p.localeCompare(q, 'th');
      if (c !== 0) return c;
    }
  }
  return 0;
}

/** อ่านข้อมูลทั้งชีตเป็น array ของ object โดยใช้แถวแรกเป็นชื่อคอลัมน์ */
function sheetData(name) {
  const sh = ss().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบชีต: ' + name + ' — กรุณารัน setupSheets');
  const v = sh.getDataRange().getValues();
  if (v.length < 2) return [];
  const head = v[0].map(h => String(h).trim());
  return v.slice(1).filter(r => String(r[0]).trim() !== '').map(r => {
    const o = {};
    head.forEach((h, i) => o[h] = r[i]);
    return o;
  });
}

/** แปลงค่าวันที่จากชีตเป็น yyyy-MM-dd */
function fmtDate(d) {
  if (!d) return '';
  if (Object.prototype.toString.call(d) === '[object Date]')
    return Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd');
  return String(d);
}

/** หาโฟลเดอร์ย่อยตามชื่อ — สร้างใหม่ถ้ายังไม่มี */
function getFolder(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

/**
 * หาโฟลเดอร์เก็บรูป
 * - ถ้าผู้ดูแลตั้ง ROOT_FOLDER_ID เอง (เช่น โฟลเดอร์ที่แชร์มาจาก Gmail อื่น) -> ใช้อันนั้น
 * - ถ้ายังไม่ตั้ง -> สร้างในไดรฟ์ของบัญชีที่รันสคริปต์ให้อัตโนมัติ
 */
function rootFolder() {
  const p = PropertiesService.getScriptProperties();
  const saved = p.getProperty('ROOT_FOLDER_ID');
  if (saved) {
    try {
      return DriveApp.getFolderById(saved);
    } catch (e) {
      throw new Error('เปิดโฟลเดอร์เก็บรูปไม่ได้ — ตรวจสอบว่าแชร์ให้บัญชีนี้เป็น "ผู้แก้ไข" แล้ว '
        + 'หรือ ID ถูกต้อง (แก้ได้ในหน้า admin → ตั้งค่าระบบ)');
    }
  }
  const name = 'S10FE - รูปภาพระบบรับคืนเครื่อง';
  const it = DriveApp.getFoldersByName(name);
  const f = it.hasNext() ? it.next() : DriveApp.createFolder(name);
  p.setProperty('ROOT_FOLDER_ID', f.getId());
  return f;
}

/** ทดสอบว่าโฟลเดอร์ใช้งานได้จริง — เขียนไฟล์ทดสอบแล้วลบทิ้ง */
function testFolder(id) {
  let f;
  try {
    f = DriveApp.getFolderById(id);
  } catch (e) {
    throw new Error('ไม่พบโฟลเดอร์ หรือบัญชีนี้ยังไม่มีสิทธิ์เข้าถึง');
  }
  let tmp;
  try {
    tmp = f.createFile('__ทดสอบสิทธิ์เขียน__.txt', 'test', MimeType.PLAIN_TEXT);
  } catch (e) {
    throw new Error('เข้าถึงโฟลเดอร์ได้ แต่เขียนไฟล์ไม่ได้ — ต้องแชร์เป็น "ผู้แก้ไข (Editor)"');
  }
  try { tmp.setTrashed(true); } catch (e) {}
  return { name: f.getName(), owner: (function(){ try { return f.getOwner().getEmail(); } catch(e){ return '(ไม่ทราบ)'; } })() };
}

function saveImage(dataUrl, path, filename) {
  if (!dataUrl) return '';
  const m = String(dataUrl).match(/^data:([^;]+);base64,(.*)$/);
  if (!m) return '';
  const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], filename);
  let folder = rootFolder();
  path.forEach(seg => { folder = getFolder(folder, String(seg)); });
  const f = folder.createFile(blob);
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return f.getUrl();
}

function randToken() {
  const c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += c.charAt(Math.floor(Math.random() * c.length));
  return s;
}

// ============ API: PUBLIC FORM ============

function apiBootstrap() {
  const tree = {};
  sheetData(SHEET_STUDENTS).forEach(s => {
    const g = String(s['ชั้น']).trim(), r = String(s['ห้อง']).trim();
    if (!g || !r) return;
    if (!tree[g]) tree[g] = {};
    tree[g][r] = true;
  });
  return { grades: Object.keys(tree).sort().map(g => ({
    grade: g,
    rooms: Object.keys(tree[g]).sort((a, b) => Number(a) - Number(b))
  }))};
}

function apiGetStudents(p) {
  const grade = String(p.grade).trim(), room = String(p.room).trim();
  const taken = {};
  sheetData(SHEET_RECORDS).forEach(r => {
    if (String(r['สถานะ']) !== ST_RETURNED)
      taken[[r['ชั้น'], r['ห้อง'], r['รหัสนักเรียน']].join('|')] = String(r['สถานะ']);
  });
  return { students: sheetData(SHEET_STUDENTS)
    .filter(s => String(s['ชั้น']).trim() === grade && String(s['ห้อง']).trim() === room)
    .map(s => ({
      no: String(s['รหัสนักเรียน']).trim(),
      name: String(s['ชื่อ-สกุล']).trim(),
      teacher: String(s['ครูที่ปรึกษา']).trim(),
      done: taken[[grade, room, String(s['รหัสนักเรียน']).trim()].join('|')] || ''
    }))
    .sort((a, b) => cmpNo(a.no, b.no)) };
}

function apiGetFreeDevices() {
  const used = {};
  sheetData(SHEET_RECORDS).forEach(r => {
    if (String(r['สถานะ']) === ST_BORROWED) used[String(r['เลขเครื่อง']).trim()] = true;
  });
  return { devices: sheetData(SHEET_DEVICES)
    .map(d => String(d['เลขเครื่อง']).trim())
    .filter(d => d && !used[d]) };
}

function apiSubmitReceipt(p) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = ss().getSheetByName(SHEET_RECORDS);
    const recs = sheetData(SHEET_RECORDS);

    const dup = recs.find(r =>
      String(r['ชั้น']) === p.grade && String(r['ห้อง']) === p.room &&
      String(r['รหัสนักเรียน']) === p.no && String(r['สถานะ']) !== ST_RETURNED);
    if (dup) throw new Error('นักเรียนคนนี้บันทึกไว้แล้ว (สถานะ: ' + dup['สถานะ'] + ')');

    let devUrl = '', conUrls = [], recvDate = '', device = '', status = ST_WAIVED;

    if (p.mode === 'receive') {
      device = String(p.device || '').trim();
      if (!device) throw new Error('กรุณาระบุเลขเครื่อง');
      const dd = recs.find(r =>
        String(r['เลขเครื่อง']).trim() === device && String(r['สถานะ']) === ST_BORROWED);
      if (dd) throw new Error('เลขเครื่อง ' + device + ' ถูกจ่ายให้ ' + dd['ชื่อ-สกุล'] + ' แล้ว');
      if (!p.photo) throw new Error('กรุณาแนบภาพถ่ายรับเครื่อง');
      if (!p.contracts || p.contracts.length < 2) throw new Error('กรุณาแนบภาพสัญญาอย่างน้อย 2 หน้า');
      if (!p.receiveDate) throw new Error('กรุณาระบุวันที่รับเครื่อง');

      const path = [p.grade, 'ห้อง ' + p.room, 'รหัส ' + p.no + ' - ' + p.name];
      devUrl = saveImage(p.photo, path, 'รับเครื่อง.jpg');
      conUrls = p.contracts.map((c, i) => saveImage(c, path, 'สัญญา-' + (i + 1) + '.jpg'));
      recvDate = p.receiveDate;
      status = ST_BORROWED;
    } else {
      if (!p.waiveConfirm) throw new Error('กรุณายืนยันการสละสิทธิ์');
    }

    sh.appendRow([
      new Date(), p.grade, p.room, p.no, p.name, p.teacher,
      device, status, recvDate, devUrl, conUrls.join('\n'),
      '', '', '', '', '', '',
      p.mode === 'receive' ? '' : String(p.waiveReason || '')
    ]);
    return { status: status };
  } finally {
    lock.releaseLock();
  }
}

// ============ API: TEACHER RETURN ============

function apiVerifyToken(p) {
  const tk = String(p.token || '').trim().toUpperCase();
  if (!tk) throw new Error('ไม่พบ token');
  const t = sheetData(SHEET_TEACHERS).find(x =>
    String(x['token']).trim().toUpperCase() === tk &&
    String(x['สถานะ']).trim() === 'ใช้งาน');
  if (!t) throw new Error('ลิงก์ไม่ถูกต้องหรือหมดอายุ ติดต่อผู้ดูแลระบบ');
  return {
    teacher: String(t['ชื่อครู']).trim(),
    grade: String(t['ชั้น']).trim(),
    room: String(t['ห้อง']).trim()
  };
}

function apiGetClassRoster(p) {
  const t = apiVerifyToken(p);
  return { teacher: t, rows: sheetData(SHEET_RECORDS)
    .map((r, i) => ({ r: r, row: i + 2 }))
    .filter(x => String(x.r['ชั้น']) === t.grade && String(x.r['ห้อง']) === t.room)
    .map(x => ({
      row: x.row,
      no: String(x.r['รหัสนักเรียน']),
      name: String(x.r['ชื่อ-สกุล']),
      device: String(x.r['เลขเครื่อง']),
      status: String(x.r['สถานะ']),
      receiveDate: fmtDate(x.r['วันที่รับ']),
      returnDate: fmtDate(x.r['วันที่คืน']),
      condition: String(x.r['สภาพเครื่อง'] || ''),
      damage: String(x.r['รายการชำรุด'] || '')
    }))
    .sort((a, b) => cmpNo(a.no, b.no)) };
}

function apiSubmitReturn(p) {
  const t = apiVerifyToken(p);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = ss().getSheetByName(SHEET_RECORDS);
    const row = Number(p.row);
    if (!row || row < 2) throw new Error('แถวข้อมูลไม่ถูกต้อง');
    const cur = sh.getRange(row, 1, 1, 18).getValues()[0];

    if (String(cur[1]) !== t.grade || String(cur[2]) !== t.room)
      throw new Error('ไม่มีสิทธิ์แก้ไขข้อมูลห้องอื่น');
    if (String(cur[7]) !== ST_BORROWED)
      throw new Error('รายการนี้ไม่ได้อยู่ในสถานะกำลังยืม');

    const cond = String(p.condition || '');
    if (['ปกติ', 'ชำรุด', 'สูญหาย'].indexOf(cond) === -1) throw new Error('กรุณาเลือกสภาพเครื่อง');
    if (!p.returnDate) throw new Error('กรุณาระบุวันที่คืน');

    let damage = '';
    if (cond === 'ชำรุด') {
      const list = p.damage || [];
      if (!list.length) throw new Error('กรุณาติ๊กรายการชำรุดอย่างน้อย 1 รายการ');
      if (!p.photo) throw new Error('กรณีชำรุด ต้องแนบภาพถ่ายตอนคืน');
      damage = list.join(', ');
    }
    if (cond === 'สูญหาย' && !String(p.note || '').trim())
      throw new Error('กรณีสูญหาย ต้องกรอกหมายเหตุ');

    let url = '';
    if (p.photo)
      url = saveImage(p.photo, [t.grade, 'ห้อง ' + t.room, 'รหัส ' + cur[3] + ' - ' + cur[4]], 'คืนเครื่อง.jpg');

    sh.getRange(row, 8).setValue(ST_RETURNED);
    sh.getRange(row, 12, 1, 6).setValues([[
      p.returnDate, cond, damage, String(p.note || ''), url, t.teacher
    ]]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// ============ API: ADMIN ============

function apiAdminLogin(p) {
  if (String(p.user) !== prop('ADMIN_USER') || String(p.pass) !== prop('ADMIN_PASS'))
    throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  const key = Utilities.getUuid();
  CacheService.getScriptCache().put('sess_' + key, '1', 21600);
  return { session: key };
}

function guard(p) {
  if (CacheService.getScriptCache().get('sess_' + String(p.session)) !== '1')
    throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
}

function apiAdminSummary(p) {
  guard(p);
  const map = {};
  sheetData(SHEET_STUDENTS).forEach(s => {
    const k = String(s['ชั้น']) + '|' + String(s['ห้อง']);
    if (!map[k]) map[k] = { grade: String(s['ชั้น']), room: String(s['ห้อง']),
      total: 0, borrowed: 0, returned: 0, waived: 0, pending: 0, damaged: 0, lost: 0 };
    map[k].total++;
  });
  sheetData(SHEET_RECORDS).forEach(r => {
    const k = String(r['ชั้น']) + '|' + String(r['ห้อง']);
    if (!map[k]) return;
    const st = String(r['สถานะ']);
    if (st === ST_BORROWED) map[k].borrowed++;
    if (st === ST_RETURNED) map[k].returned++;
    if (st === ST_WAIVED)   map[k].waived++;
    if (String(r['สภาพเครื่อง']) === 'ชำรุด')  map[k].damaged++;
    if (String(r['สภาพเครื่อง']) === 'สูญหาย') map[k].lost++;
  });
  const rooms = Object.keys(map).map(k => {
    const m = map[k];
    m.pending = m.total - m.borrowed - m.returned - m.waived;
    return m;
  }).sort((a, b) => a.grade.localeCompare(b.grade) || Number(a.room) - Number(b.room));

  const totals = rooms.reduce((a, m) => ({
    total: a.total + m.total, borrowed: a.borrowed + m.borrowed,
    returned: a.returned + m.returned, waived: a.waived + m.waived,
    pending: a.pending + m.pending, damaged: a.damaged + m.damaged, lost: a.lost + m.lost
  }), { total: 0, borrowed: 0, returned: 0, waived: 0, pending: 0, damaged: 0, lost: 0 });

  return { rooms: rooms, totals: totals };
}

function apiAdminRecords(p) {
  guard(p);
  return { rows: sheetData(SHEET_RECORDS).map(r => ({
    ts: fmtDate(r['Timestamp']),
    grade: String(r['ชั้น']), room: String(r['ห้อง']),
    no: String(r['รหัสนักเรียน']), name: String(r['ชื่อ-สกุล']),
    teacher: String(r['ครูที่ปรึกษา']), device: String(r['เลขเครื่อง']),
    status: String(r['สถานะ']),
    receiveDate: fmtDate(r['วันที่รับ']),
    photo: String(r['ลิงก์ภาพรับเครื่อง'] || ''),
    contracts: String(r['ลิงก์ภาพสัญญา'] || ''),
    returnDate: fmtDate(r['วันที่คืน']),
    condition: String(r['สภาพเครื่อง'] || ''),
    damage: String(r['รายการชำรุด'] || ''),
    note: String(r['หมายเหตุ'] || ''),
    returnPhoto: String(r['ลิงก์ภาพคืนเครื่อง'] || ''),
    receiver: String(r['ผู้รับคืน'] || ''),
    waiveReason: String(r['เหตุผลสละสิทธิ์'] || '')
  })) };
}

function apiAdminIssueToken(p) {
  guard(p);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = ss().getSheetByName(SHEET_TEACHERS);
    const v = sh.getDataRange().getValues();
    const tk = randToken();
    for (let i = 1; i < v.length; i++) {
      if (String(v[i][1]).trim() === String(p.grade) && String(v[i][2]).trim() === String(p.room)) {
        sh.getRange(i + 1, 4).setValue(tk);
        sh.getRange(i + 1, 5).setValue('ใช้งาน');
        const base = (prop('SITE_URL') || '').replace(/\/+$/, '');
        return {
          token: tk,
          url: base ? base + '/return.html?token=' + tk : '',
          needSiteUrl: !base
        };
      }
    }
    throw new Error('ไม่พบครูที่ปรึกษาของ ' + p.grade + '/' + p.room + ' ในชีต Teachers');
  } finally {
    lock.releaseLock();
  }
}

/** อ่านค่าตั้งค่าปัจจุบัน (หน้า admin) */
function apiAdminGetSettings(p) {
  guard(p);
  const props = PropertiesService.getScriptProperties();
  let folderUrl = '', folderName = '', folderOwner = '', folderErr = '';
  try {
    const f = rootFolder();
    folderUrl = f.getUrl();
    folderName = f.getName();
    try { folderOwner = f.getOwner().getEmail(); } catch (e) { folderOwner = '(ไม่ทราบ)'; }
  } catch (e) { folderErr = e.message; }
  return {
    siteUrl: props.getProperty('SITE_URL') || '',
    adminUser: props.getProperty('ADMIN_USER') || 'admin',
    folderId: props.getProperty('ROOT_FOLDER_ID') || '',
    folderUrl: folderUrl,
    folderName: folderName,
    folderOwner: folderOwner,
    folderErr: folderErr,
    scriptAccount: Session.getEffectiveUser().getEmail()
  };
}

/** บันทึกค่าตั้งค่าจากหน้า admin */
function apiAdminSaveSettings(p) {
  guard(p);
  const props = PropertiesService.getScriptProperties();

  if (p.siteUrl !== undefined) {
    const u = String(p.siteUrl).trim().replace(/\/+$/, '');
    if (u && !/^https?:\/\/[^\s]+$/.test(u))
      throw new Error('URL เว็บไซต์ไม่ถูกต้อง ต้องขึ้นต้นด้วย https://');
    props.setProperty('SITE_URL', u);
  }

  if (p.folderId !== undefined) {
    let id = String(p.folderId).trim();
    if (id) {
      // รองรับทั้ง ID เปล่าๆ และ URL เต็ม
      const m = id.match(/[-\w]{25,}/);
      if (!m) throw new Error('ID โฟลเดอร์ไม่ถูกต้อง');
      id = m[0];
      testFolder(id);            // เขียนไม่ได้ -> โยน error ออกไปเลย ไม่บันทึก
      props.setProperty('ROOT_FOLDER_ID', id);
    }
  }

  if (p.newPass !== undefined && String(p.newPass).trim()) {
    const np = String(p.newPass).trim();
    if (np.length < 8) throw new Error('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร');
    props.setProperty('ADMIN_PASS', np);
  }
  return { ok: true };
}

// ============ SETUP ============

function setupSheets() {
  const s = SpreadsheetApp.getActiveSpreadsheet();
  const defs = {
    'Students': ['ชั้น', 'ห้อง', 'รหัสนักเรียน', 'ชื่อ-สกุล', 'ครูที่ปรึกษา'],
    'Teachers': ['ชื่อครู', 'ชั้น', 'ห้อง', 'token', 'สถานะ'],
    'Devices':  ['เลขเครื่อง', 'หมายเหตุ'],
    'Records':  ['Timestamp', 'ชั้น', 'ห้อง', 'รหัสนักเรียน', 'ชื่อ-สกุล', 'ครูที่ปรึกษา',
      'เลขเครื่อง', 'สถานะ', 'วันที่รับ', 'ลิงก์ภาพรับเครื่อง', 'ลิงก์ภาพสัญญา',
      'วันที่คืน', 'สภาพเครื่อง', 'รายการชำรุด', 'หมายเหตุ', 'ลิงก์ภาพคืนเครื่อง',
      'ผู้รับคืน', 'เหตุผลสละสิทธิ์']
  };
  Object.keys(defs).forEach(n => {
    const sh = s.getSheetByName(n) || s.insertSheet(n);
    sh.clear();
    sh.getRange(1, 1, 1, defs[n].length).setValues([defs[n]])
      .setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  });

  // ตัวอย่างข้อมูล — ให้เห็นรูปแบบที่ถูกต้อง ลบทิ้งได้เลย
  s.getSheetByName('Students').getRange(2, 1, 2, 5).setValues([
    ['ม.4', '1', '12345', 'ตัวอย่าง ชื่อนักเรียน', 'ตัวอย่าง ครูที่ปรึกษา'],
    ['ม.4', '1', '12346', 'ลบ 2 แถวนี้ทิ้งได้', 'ตัวอย่าง ครูที่ปรึกษา']
  ]);
  s.getSheetByName('Teachers').getRange(2, 1, 1, 5)
    .setValues([['ตัวอย่าง ครูที่ปรึกษา', 'ม.4', '1', '', 'ใช้งาน']]);
  s.getSheetByName('Devices').getRange(2, 1, 2, 2)
    .setValues([['LAK-S10-0001', 'ลบแถวตัวอย่างทิ้งได้'], ['LAK-S10-0002', '']]);

  const props = PropertiesService.getScriptProperties();
  let pass = props.getProperty('ADMIN_PASS');
  if (!props.getProperty('ADMIN_USER')) props.setProperty('ADMIN_USER', 'admin');
  if (!pass) {
    pass = randToken() + randToken().slice(0, 4);
    props.setProperty('ADMIN_PASS', pass);
  }

  // สร้างโฟลเดอร์เก็บรูปให้อัตโนมัติ
  let folderUrl = '(สร้างไม่สำเร็จ)';
  try { folderUrl = rootFolder().getUrl(); } catch (e) { folderUrl = 'ผิดพลาด: ' + e.message; }

  const msg =
    '✅ ติดตั้งเรียบร้อย — ไม่ต้องตั้งค่าอะไรเพิ่มใน Apps Script\n\n'
    + '━━━━━━━━━━━━━━━━━━━━━━━━━━\n'
    + '🔑 รหัสผ่านผู้ดูแล (บันทึกไว้)\n'
    + '━━━━━━━━━━━━━━━━━━━━━━━━━━\n'
    + 'ชื่อผู้ใช้: admin\n'
    + 'รหัสผ่าน: ' + pass + '\n\n'
    + '(ลืมได้ — ดูซ้ำที่เมนู ⚙️ ระบบ S10 FE → ดูรหัสผ่าน)\n\n'
    + '📁 โฟลเดอร์เก็บรูป (สร้างให้แล้ว):\n' + folderUrl + '\n\n'
    + '━━━━━━━━━━━━━━━━━━━━━━━━━━\n'
    + 'ขั้นต่อไป\n'
    + '━━━━━━━━━━━━━━━━━━━━━━━━━━\n'
    + '1. กรอกชีต Students / Teachers / Devices\n'
    + '2. Deploy → เว็บแอป → เข้าถึง: ทุกคน → คัดลอก URL\n'
    + '3. เอา URL ไปใส่ใน config.js บน GitHub\n';

  try {
    SpreadsheetApp.getUi().alert(msg);
  } catch (e) {
    Logger.log('\\n' + '='.repeat(50) + '\\n' + msg + '='.repeat(50));
  }
}

/**
 * สร้างเมนู "⚙️ ระบบ S10 FE" ในหน้า Sheets
 * รันอัตโนมัติทุกครั้งที่เปิดไฟล์ Sheets
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('⚙️ ระบบ S10 FE')
    .addItem('สร้างชีตเริ่มต้น (setupSheets)', 'setupSheets')
    .addItem('ดูรหัสผ่าน / URL ที่ตั้งไว้', 'showConfig')
    .addToUi();
}

/** ดูรหัสผ่าน / ค่าที่ตั้งไว้ */
function showConfig() {
  const p = PropertiesService.getScriptProperties();
  let folderUrl = '(ยังไม่สร้าง)';
  try { folderUrl = rootFolder().getUrl(); } catch (e) {}
  const msg =
    '🔑 ชื่อผู้ใช้: ' + (p.getProperty('ADMIN_USER') || 'admin') + '\n'
    + '🔑 รหัสผ่าน: ' + (p.getProperty('ADMIN_PASS') || '(ยังไม่ได้รัน setupSheets)') + '\n\n'
    + '📁 โฟลเดอร์รูป:\n' + folderUrl + '\n\n'
    + '🌐 URL เว็บไซต์: ' + (p.getProperty('SITE_URL') || '(ยังไม่ตั้ง — ตั้งได้ในหน้า admin)');
  try {
    SpreadsheetApp.getUi().alert(msg);
  } catch (e) {
    Logger.log('\\n' + '='.repeat(50) + '\\n' + msg + '\\n' + '='.repeat(50));
  }
}

