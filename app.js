const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

let MODE = '', PHOTO = null, CONTRACTS = [], BUSY = false;
let FREE = [], USED = [], DEVICES_LOADED = false;

// ---------- utils ----------
function toast(msg, kind) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast on ' + (kind || '');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.className = 'toast ' + (kind || ''), 3200);
}
function thaiDate(iso) {
  if (!iso) return '';
  const p = iso.split('-');
  return `${+p[2]}/${+p[1]}/${+p[0] + 543}`;
}
function showErr(msg) {
  $('#errBox').innerHTML = `<div class="note err"><i class="ti ti-alert-circle"></i><div>${msg}</div></div>`;
  $('#errBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function clearErr() { $('#errBox').innerHTML = ''; }

// ---------- image compress + progress ----------
function compress(file, maxW, quality) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxW / img.width);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', quality));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => rej(new Error('อ่านไฟล์ภาพไม่สำเร็จ'));
    img.src = URL.createObjectURL(file);
  });
}

function setRing(el, pct) {
  const r = el.querySelector('.ring');
  r.querySelector('.fg').style.strokeDashoffset = 113 - (113 * pct / 100);
  r.querySelector('b').textContent = Math.round(pct) + '%';
}

// อ่านไฟล์พร้อมรายงานเปอร์เซ็นต์จริงจาก FileReader
function readWithProgress(file, onPct) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onprogress = e => { if (e.lengthComputable) onPct(e.loaded / e.total * 70); };
    fr.onload = () => { onPct(70); res(file); };
    fr.onerror = () => rej(new Error('อ่านไฟล์ไม่สำเร็จ'));
    fr.readAsArrayBuffer(file);
  });
}

async function processFile(file, boxEl, onPct) {
  if (!file.type.startsWith('image/')) throw new Error('รองรับเฉพาะไฟล์รูปภาพ');
  if (file.size > 12 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 12 MB');
  await readWithProgress(file, onPct);
  onPct(80);
  const d = await compress(file, 1400, .8);
  onPct(100);
  return d;
}

function renderThumbs() {
  const wrap = $('#thumbs');
  wrap.innerHTML = '';
  const add = (src, label, cb) => {
    const d = document.createElement('div');
    d.className = 'tw';
    d.innerHTML = `<img class="thumb" src="${src}" alt="${label}"><button aria-label="ลบ ${label}">×</button>`;
    d.querySelector('button').onclick = e => { e.preventDefault(); cb(); };
    wrap.appendChild(d);
  };
  if (PHOTO) add(PHOTO, 'ภาพรับเครื่อง', () => {
    PHOTO = null; $('#upPhoto').classList.remove('has');
    resetUp('#upPhoto', 'ti-camera', 'ภาพถ่ายรับเครื่อง', '1 รูป · แตะเพื่อถ่าย');
    renderThumbs(); syncUp();
  });
  CONTRACTS.forEach((c, i) => add(c, 'สัญญาหน้า ' + (i + 1), () => {
    CONTRACTS.splice(i, 1);
    if (!CONTRACTS.length) {
      $('#upCon').classList.remove('has');
      resetUp('#upCon', 'ti-file-text', 'ภาพสัญญา', '2–3 หน้า');
    } else {
      $('#upCon').querySelector('span').textContent = CONTRACTS.length + ' หน้า';
    }
    renderThumbs(); syncUp();
  }));
}

function resetUp(sel, icon, title, sub) {
  const el = $(sel);
  el.querySelector('i').className = 'ti ' + icon;
  el.querySelector('b').textContent = title;
  el.querySelector('span').textContent = sub;
}

function syncUp() {
  let n = 0;
  if (PHOTO) n++;
  if (CONTRACTS.length >= 2) n++;
  $('#upStat').textContent = n + ' / 2';
  $('#upStat').style.color = n === 2 ? 'var(--green)' : 'var(--slate-500)';
}

async function handleUpload(boxSel, files, isMulti) {
  if (BUSY) return;
  const box = $(boxSel);
  const list = [...files];
  if (!list.length) return;

  if (isMulti && (list.length < 2 || list.length > 3)) {
    toast('เลือกภาพสัญญา 2–3 หน้า', 'err'); return;
  }

  BUSY = true;
  box.classList.add('busy');
  box.classList.remove('has');
  $('#bar').classList.remove('hide', 'done');

  try {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const base = i / list.length * 100;
      const span = 100 / list.length;
      const d = await processFile(list[i], box, p => {
        const total = base + p * span / 100;
        setRing(box, total);
        $('#bar i').style.width = total + '%';
        $('#barTxt').textContent = isMulti
          ? `กำลังประมวลผลหน้า ${i + 1} / ${list.length} — ${Math.round(total)}%`
          : `กำลังประมวลผล — ${Math.round(total)}%`;
      });
      out.push(d);
    }
    setRing(box, 100);
    $('#bar i').style.width = '100%';
    $('#bar').classList.add('done');
    $('#barTxt').textContent = 'เสร็จสิ้น';
    await new Promise(r => setTimeout(r, 320));

    if (isMulti) {
      CONTRACTS = out;
      box.querySelector('span').textContent = out.length + ' หน้า · แตะเพื่อเปลี่ยน';
    } else {
      PHOTO = out[0];
      box.querySelector('span').textContent = 'แนบแล้ว · แตะเพื่อเปลี่ยน';
    }
    box.querySelector('i').className = 'ti ti-circle-check';
    box.classList.add('has');
    renderThumbs(); syncUp();
    setTimeout(() => { $('#bar').classList.add('hide'); $('#barTxt').textContent = ''; }, 700);
  } catch (e) {
    toast(e.message, 'err');
    $('#bar').classList.add('hide');
    $('#barTxt').textContent = '';
  } finally {
    box.classList.remove('busy');
    BUSY = false;
  }
}

// ---------- init ----------
let GRADES = [], STUDENTS = [];

async function boot() {
  if (!guardConfig()) return;
  try {
    const d = await api('bootstrap');
    GRADES = d.grades;
    const g = $('#grade');
    GRADES.forEach(x => g.add(new Option(x.grade, x.grade)));
  } catch (e) { showErr('โหลดข้อมูลไม่สำเร็จ: ' + e.message); }

  const t = new Date();
  const iso = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  $('#recvDate').value = iso;
  $('#recvThai').textContent = 'พ.ศ. ' + thaiDate(iso);
}

$('#grade').onchange = e => {
  const g = GRADES.find(x => x.grade === e.target.value);
  const r = $('#room');
  r.innerHTML = '<option value="">— เลือก —</option>';
  r.disabled = !g;
  if (g) g.rooms.forEach(x => r.add(new Option('ห้อง ' + x, x)));
  $('#student').innerHTML = '<option value="">— เลือก —</option>';
  $('#student').disabled = true;
  $('#teacher').value = '';
  $('#dupWarn').classList.add('hide');
};

$('#room').onchange = async e => {
  const s = $('#student');
  s.innerHTML = '<option value="">กำลังโหลด…</option>';
  s.disabled = true;
  $('#teacher').value = '';
  if (!e.target.value) return;
  try {
    const d = await api('getStudents', { grade: $('#grade').value, room: e.target.value });
    STUDENTS = d.students;
    s.innerHTML = '<option value="">— เลือก —</option>';
    STUDENTS.forEach(x => {
      const o = new Option(`${x.no} — ${x.name}${x.done ? ' (' + x.done + ')' : ''}`, x.no);
      if (x.done) o.disabled = true;
      s.add(o);
    });
    s.disabled = false;
  } catch (err) { s.innerHTML = '<option value="">โหลดไม่สำเร็จ</option>'; toast(err.message, 'err'); }
};

$('#student').onchange = e => {
  const st = STUDENTS.find(x => x.no === e.target.value);
  $('#teacher').value = st ? st.teacher : '';
  $('#dupWarn').classList.toggle('hide', !(st && st.done));
  if (st && st.done) $('#dupTxt').textContent = 'สถานะปัจจุบัน: ' + st.done;
  clearErr();
};

/** ตรวจเลขเครื่องที่พิมพ์ แล้วบอกสถานะทันที */
function checkDevice() {
  const v = $('#device').value.trim();
  const el = $('#devCount');
  if (!v) {
    el.textContent = FREE.length
      ? 'เครื่องว่าง ' + FREE.length + ' เครื่อง — พิมพ์เองได้ถ้าไม่มีในรายการ'
      : 'ยังไม่มีรายการเครื่องในระบบ — พิมพ์เลขเครื่องได้เลย';
    el.style.color = '';
    return;
  }
  const taken = USED.find(u => u.device.toLowerCase() === v.toLowerCase());
  if (taken) {
    el.textContent = '⚠ เครื่องนี้อยู่กับ ' + taken.name + ' (' + taken.grade + '/' + taken.room + ')';
    el.style.color = 'var(--red)';
  } else if (FREE.some(x => x.toLowerCase() === v.toLowerCase())) {
    el.textContent = '✓ เครื่องว่าง พร้อมจ่าย';
    el.style.color = 'var(--green)';
  } else {
    el.textContent = 'ℹ ไม่มีเลขนี้ในระบบ — จะบันทึกเป็นเครื่องใหม่';
    el.style.color = 'var(--amber)';
  }
}
$('#device').oninput = checkDevice;

$('#recvDate').onchange = e => $('#recvThai').textContent = e.target.value ? 'พ.ศ. ' + thaiDate(e.target.value) : '';

$$('.mode').forEach(m => m.onclick = async () => {
  $$('.mode').forEach(x => x.classList.remove('on'));
  m.classList.add('on');
  MODE = m.dataset.mode;
  clearErr();
  $('#paneRecv').classList.toggle('hide', MODE !== 'receive');
  $('#paneWaive').classList.toggle('hide', MODE !== 'waive');
  $('#btns').style.display = 'flex';
  $('#submit').className = 'b ' + (MODE === 'waive' ? 'dan' : 'pri');
  $('#submit').innerHTML = MODE === 'waive'
    ? '<i class="ti ti-ban"></i> ยืนยันสละสิทธิ์'
    : '<i class="ti ti-send"></i> ส่งข้อมูล';

  if (MODE === 'receive' && !DEVICES_LOADED) {
    try {
      const d = await api('getFreeDevices');
      FREE = d.devices || [];
      USED = d.used || [];
      DEVICES_LOADED = true;
      $('#devList').innerHTML = FREE.map(x => `<option value="${x}"></option>`).join('');
      $('#devCount').textContent = FREE.length
        ? 'เครื่องว่าง ' + FREE.length + ' เครื่อง — พิมพ์เองได้ถ้าไม่มีในรายการ'
        : 'ยังไม่มีรายการเครื่องในระบบ — พิมพ์เลขเครื่องได้เลย';
      checkDevice();
    } catch (e) {
      $('#devCount').textContent = 'โหลดรายการไม่สำเร็จ — พิมพ์เลขเครื่องเองได้';
    }
  }
});

$('#fPhoto').onchange = e => { handleUpload('#upPhoto', e.target.files, false); e.target.value = ''; };
$('#fCon').onchange = e => { handleUpload('#upCon', e.target.files, true); e.target.value = ''; };

$('#waive').onchange = e => $('#waiveChk').classList.toggle('on', e.target.checked);

$('#submit').onclick = async () => {
  clearErr();
  const grade = $('#grade').value, room = $('#room').value, no = $('#student').value;
  if (!grade || !room || !no) return showErr('กรุณาเลือก ชั้น ห้อง และชื่อนักเรียน');
  const st = STUDENTS.find(x => x.no === no);
  if (!MODE) return showErr('กรุณาเลือกสถานะการรับเครื่อง');

  const p = { grade, room, no, name: st.name, teacher: st.teacher, mode: MODE };

  if (MODE === 'receive') {
    const dev = $('#device').value.trim();
    if (!dev) return showErr('กรุณาระบุเลขเครื่อง VPN');
    if (!PHOTO) return showErr('กรุณาแนบภาพถ่ายรับเครื่อง 1 รูป');
    if (CONTRACTS.length < 2) return showErr('กรุณาแนบภาพสัญญา 2–3 หน้า');
    if (!$('#recvDate').value) return showErr('กรุณาระบุวันที่รับเครื่อง');
    p.device = dev;
    p.photo = PHOTO;
    p.contracts = CONTRACTS;
    p.receiveDate = $('#recvDate').value;
  } else {
    if (!$('#waive').checked) return showErr('กรุณาติ๊กยืนยันการสละสิทธิ์');
    p.waiveConfirm = true;
    p.waiveReason = $('#waiveReason').value;
  }

  const b = $('#submit');
  b.disabled = true;
  b.innerHTML = '<span class="spin"></span> กำลังบันทึก…';
  try {
    const r = await api('submitReceipt', p);
    $('#doneTxt').textContent = `${st.name} · ${grade}/${room} · สถานะ: ${r.status}`;
    $$('.card, #btns, #paneRecv, #paneWaive').forEach(x => x.classList.add('hide'));
    $('#btns').style.display = 'none';
    $('#done').classList.remove('hide');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {
    showErr(e.message);
    toast('บันทึกไม่สำเร็จ', 'err');
    b.disabled = false;
    b.innerHTML = MODE === 'waive' ? '<i class="ti ti-ban"></i> ยืนยันสละสิทธิ์' : '<i class="ti ti-send"></i> ส่งข้อมูล';
  }
};

boot();
