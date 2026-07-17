/* ============================================================
   ⚙️  ตั้งค่าที่เดียว — แก้เฉพาะไฟล์นี้ไฟล์เดียวเท่านั้น
   ============================================================

   วิธีหา API_URL:
   1. เปิด Apps Script → ทำให้ใช้งานได้ → การทำให้ใช้งานได้ใหม่
   2. ประเภท: เว็บแอป | ดำเนินการในฐานะ: ฉัน | เข้าถึง: ทุกคน
   3. คัดลอก "URL เว็บแอป" ที่ลงท้ายด้วย /exec
   4. วางแทนที่ข้อความด้านล่าง

   ตัวอย่างที่ถูก:
   const API_URL = 'https://script.google.com/macros/s/AKfycbx...../exec';

   ⚠️ ต้องลงท้ายด้วย /exec เท่านั้น (ห้ามใช้ /dev)
============================================================ */

const API_URL = 'https://script.google.com/macros/s/AKfycbxRUYESz9inDNAXq-Pyy7SANP5c8g1fWQPCD-2TkbW2OHPWZGRsGB4v0JeoQFbLltmUGw/exec';


/* ===== ห้ามแก้ใต้บรรทัดนี้ ===== */

const CFG = {
  ok: false,
  reason: ''
};

(function validate() {
  const u = String(API_URL || '').trim();
  if (!u || u === 'PASTE_YOUR_GAS_WEB_APP_URL_HERE') {
    CFG.reason = 'ยังไม่ได้ตั้งค่า API_URL ในไฟล์ config.js';
  } else if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u)) {
    CFG.reason = u.endsWith('/dev')
      ? 'API_URL ลงท้ายด้วย /dev — ต้องใช้ URL ที่ลงท้ายด้วย /exec เท่านั้น'
      : 'รูปแบบ API_URL ไม่ถูกต้อง ต้องเป็น https://script.google.com/macros/s/.../exec';
  } else {
    CFG.ok = true;
  }
})();

/**
 * เรียก GAS API
 * ใช้ Content-Type: text/plain เพื่อเลี่ยง CORS preflight (GAS ไม่ตอบ OPTIONS)
 */
async function api(action, payload) {
  if (!CFG.ok) throw new Error(CFG.reason);
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, payload: payload || {} }),
      redirect: 'follow'
    });
  } catch (e) {
    throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบอินเทอร์เน็ตหรือ API_URL');
  }
  if (res.status === 405)
    throw new Error('เซิร์ฟเวอร์ปฏิเสธ (405) — ตรวจสอบว่า deploy แบบ "เข้าถึง: ทุกคน" และใช้ URL /exec');
  if (!res.ok)
    throw new Error('เซิร์ฟเวอร์ตอบกลับผิดพลาด (' + res.status + ')');

  const text = await res.text();
  let out;
  try {
    out = JSON.parse(text);
  } catch (e) {
    if (text.indexOf('<!DOCTYPE') === 0 || text.indexOf('<html') > -1)
      throw new Error('ได้รับหน้า HTML แทน JSON — มักเกิดจาก deploy ไม่ได้ตั้ง "เข้าถึง: ทุกคน"');
    throw new Error('อ่านคำตอบจากเซิร์ฟเวอร์ไม่ได้');
  }
  if (!out.ok) throw new Error(out.error || 'เกิดข้อผิดพลาดไม่ทราบสาเหตุ');
  return out.data;
}

/** แสดงแถบเตือนสีแดงถ้ายังไม่ตั้งค่า — เรียกตอนหน้าเว็บโหลด */
function guardConfig() {
  if (CFG.ok) return true;
  const b = document.createElement('div');
  b.style.cssText = 'position:fixed;inset:0;z-index:999;background:#fef2f2;padding:24px;'
    + 'font-family:Sarabun,sans-serif;overflow:auto';
  b.innerHTML =
    '<div style="max-width:520px;margin:40px auto;background:#fff;border:2px solid #fca5a5;'
    + 'border-radius:12px;padding:24px">'
    + '<div style="font-size:32px">⚠️</div>'
    + '<h2 style="margin:8px 0;font-size:18px;color:#7f1d1d">ระบบยังตั้งค่าไม่เสร็จ</h2>'
    + '<p style="font-size:14px;color:#7f1d1d;margin-bottom:14px">' + CFG.reason + '</p>'
    + '<div style="background:#0f172a;color:#e2e8f0;padding:14px;border-radius:8px;'
    + 'font-family:monospace;font-size:12px;line-height:1.7">'
    + 'เปิดไฟล์ <b style="color:#fcd34d">config.js</b><br>'
    + 'แก้บรรทัด<br><br>'
    + "const API_URL = <span style='color:#fca5a5'>'PASTE_YOUR_GAS_WEB_APP_URL_HERE'</span>;<br><br>"
    + 'เป็น URL จริงจาก Apps Script<br>'
    + "(ทำให้ใช้งานได้ → คัดลอก URL ที่ลงท้าย <b style='color:#86efac'>/exec</b>)"
    + '</div></div>';
  document.body.appendChild(b);
  return false;
}
