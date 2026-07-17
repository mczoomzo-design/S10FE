# ระบบรับ-คืนเครื่อง Samsung S10 FE

โรงเรียนเลยอนุกูลวิทยา — เว็บอยู่บน GitHub Pages, ข้อมูลอยู่บน Google Sheets + Drive

```
GitHub Pages  ──fetch──>  GAS Web App  ──>  Google Sheets (ข้อมูล)
(หน้าเว็บ)                 (JSON API)         Google Drive  (รูปภาพ)
```

---

## ⚙️ ตั้งค่า — แก้ไฟล์เดียว

เปิด **`config.js`** แล้วแก้บรรทัดเดียว:

```js
const API_URL = 'PASTE_YOUR_GAS_WEB_APP_URL_HERE';
```

เป็น URL จริงจาก Apps Script (ลงท้าย `/exec`):

```js
const API_URL = 'https://script.google.com/macros/s/AKfycb..../exec';
```

> ✅ ทุกหน้าอ่านค่าจากไฟล์นี้ไฟล์เดียว — ไม่ต้องแก้ที่อื่น
> ✅ ถ้าลืมแก้ เว็บจะขึ้นหน้าเตือนสีแดงบอกชัดเจน ไม่ปล่อยให้ error งงๆ

---

## ไฟล์

| ไฟล์ | อยู่ที่ไหน | หน้าที่ |
|---|---|---|
| `Code.gs` | **Apps Script** | Backend JSON API |
| `config.js` | GitHub | ⚙️ ตั้งค่า API_URL (แก้ที่นี่ที่เดียว) |
| `index.html` | GitHub | หน้ารับเครื่อง (นักเรียน) |
| `app.js` | GitHub | JS หน้ารับเครื่อง |
| `return.html` | GitHub | หน้าคืนเครื่อง (ครู) |
| `return.js` | GitHub | JS หน้าคืนเครื่อง |
| `admin.html` | GitHub | หน้าผู้ดูแล |
| `admin.js` | GitHub | JS หน้าผู้ดูแล |
| `style.css` | GitHub | CSS ทั้งระบบ |

---

## ติดตั้ง (ย่อ)

ฉบับเต็ม → [`คู่มือการติดตั้ง.md`](./คู่มือการติดตั้ง.md)

**ฝั่ง Google** (ไม่ต้องแตะ Script Properties)
1. สร้าง Google Sheets → ส่วนขยาย → Apps Script → วางโค้ดจาก `Code.gs`
2. รัน `setupSheets` → ระบบสร้างชีต + โฟลเดอร์ Drive + สุ่มรหัสผ่านให้เอง
3. Deploy → เว็บแอป → **ดำเนินการในฐานะ: ฉัน** | **เข้าถึง: ทุกคน** → คัดลอก URL `/exec`

**ฝั่ง GitHub**
4. อัปไฟล์ทั้งหมด → Settings → Pages → Branch: `main` → Save
5. แก้ `API_URL` ใน `config.js` ให้เป็น URL จากข้อ 3

**ในหน้าเว็บ**
6. เปิด `admin.html` → เข้าสู่ระบบ → กรอก URL เว็บไซต์ในแผงตั้งค่า → สร้าง token ครู

---

## ลิงก์ใช้งาน

| ใคร | URL |
|---|---|
| นักเรียนรับเครื่อง | `https://<user>.github.io/<repo>/` |
| ครูบันทึกคืน | `https://<user>.github.io/<repo>/return.html?token=XXXX` |
| ผู้ดูแล | `https://<user>.github.io/<repo>/admin.html` |

---

## ⚠️ เมื่อแก้โค้ด

| แก้ไฟล์ไหน | ต้องทำอะไร |
|---|---|
| ไฟล์บน GitHub (html/js/css) | commit → เห็นผลใน ~1 นาที |
| `Code.gs` ใน Apps Script | **ต้องสร้างเวอร์ชันใหม่** — ทำให้ใช้งานได้ → จัดการการทำให้ใช้งานได้ → ✏️ → เวอร์ชัน: ใหม่ |

> ❗ อย่ากด "การทำให้ใช้งานได้ใหม่" ซ้ำ เพราะจะได้ URL ใหม่ ต้องไปแก้ `config.js` ใหม่ทั้งหมด

---

## 🔐 ความปลอดภัย

ระบบเก็บ **ข้อมูลส่วนบุคคลของผู้เยาว์** — ชื่อ-สกุล ห้องเรียน รูปถ่าย ภาพสัญญา
(ซึ่งมักมีเลขบัตรประชาชนผู้ปกครอง)

- **ห้าม** commit รหัสผ่าน `ADMIN_PASS` หรือ token ครู
- **ห้าม** commit ไฟล์ CSV ที่ export หรือ screenshot ที่มีชื่อนักเรียนจริง
- **ห้าม** ใส่ Spreadsheet ID / Folder ID ในโค้ด — ใช้ Script Properties เท่านั้น
- เผลอ commit ความลับ → **เปลี่ยนรหัส/สร้าง token ใหม่ทันที** (ลบ commit ไม่พอ git เก็บ history ถาวร)

`API_URL` ใน `config.js` เปิดเผยได้ — เป็น endpoint สาธารณะอยู่แล้ว
การป้องกันอยู่ที่ token ครู และรหัส admin ไม่ใช่การซ่อน URL

---

## เทคนิค

- `Content-Type: text/plain` ตอน POST — เลี่ยง CORS preflight (GAS ไม่ตอบ OPTIONS)
- `config.js` เป็นแหล่งเดียวของ `API_URL` + ตรวจรูปแบบก่อนใช้ (จับ `/dev`, URL ผิด, placeholder)
- ไม่ต้องตั้ง Script Properties เอง — ชีตใช้ `getActiveSpreadsheet()`, โฟลเดอร์ Drive สร้างอัตโนมัติ, `SITE_URL` กรอกในหน้า admin
- แปล error ของ GAS เป็นภาษาไทยที่บอกวิธีแก้ (405 → เช็คสิทธิ์ deploy)
- `LockService` กันเขียนชนกัน
- ตรวจซ้ำ 2 ชั้น: นักเรียนซ้ำไม่ได้ + เลขเครื่องซ้ำไม่ได้
- ย่อรูปฝั่ง client 1400px / 80% ก่อนส่ง
- หลอดเปอร์เซ็นต์จาก `FileReader.onprogress` จริง
- Mobile-first: input 16px กัน iOS ซูม, ปุ่ม ≥48px, safe-area, `prefers-reduced-motion`

---

## License

MIT
