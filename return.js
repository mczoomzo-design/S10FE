const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const DAMAGE = ['จอแตก/ร้าว', 'เปิดไม่ติด / แบตเสีย', 'ตัวเครื่องบุบ/รอยขีดข่วน',
  'ปากกา S Pen หาย/ชำรุด', 'เคส/ที่ชาร์จ ไม่ครบ', 'อื่นๆ'];

const TOKEN = new URLSearchParams(location.search).get('token') || '';
let ROWS = [], TEACHER = null, CUR = null, RPHOTO = null, BUSY = false;

function toast(m, k) {
  const t = $('#toast'); t.textContent = m; t.className = 'toast on ' + (k || '');
  clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast ' + (k || ''), 3200);
}
function thaiDate(iso) { if (!iso) return ''; const p = iso.split('-'); return `${+p[2]}/${+p[1]}/${+p[0] + 543}`; }
function mErr(m) { $('#mErr').innerHTML = m ? `<div class="note err"><i class="ti ti-alert-circle"></i><div>${m}</div></div>` : ''; }

// ---- upload ----
function compress(file, maxW, q) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxW / img.width);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', q)); URL.revokeObjectURL(img.src);
    };
    img.onerror = () => rej(new Error('อ่านไฟล์ภาพไม่สำเร็จ'));
    img.src = URL.createObjectURL(file);
  });
}
function setRing(el, p) {
  const r = el.querySelector('.ring');
  r.querySelector('.fg').style.strokeDashoffset = 113 - 113 * p / 100;
  r.querySelector('b').textContent = Math.round(p) + '%';
}
function readProg(file, cb) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onprogress = e => { if (e.lengthComputable) cb(e.loaded / e.total * 70); };
    fr.onload = () => { cb(70); res(); };
    fr.onerror = () => rej(new Error('อ่านไฟล์ไม่สำเร็จ'));
    fr.readAsArrayBuffer(file);
  });
}

$('#fRet').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || BUSY) return;
  if (!f.type.startsWith('image/')) return toast('รองรับเฉพาะไฟล์รูปภาพ', 'err');
  if (f.size > 12 * 1024 * 1024) return toast('ไฟล์ใหญ่เกิน 12 MB', 'err');

  const box = $('#upRet');
  BUSY = true; box.classList.add('busy'); box.classList.remove('has');
  $('#rBar').classList.remove('hide', 'done');
  try {
    await readProg(f, p => {
      setRing(box, p); $('#rBar i').style.width = p + '%';
      $('#rBarTxt').textContent = 'กำลังประมวลผล — ' + Math.round(p) + '%';
    });
    setRing(box, 85); $('#rBar i').style.width = '85%';
    RPHOTO = await compress(f, 1400, .8);
    setRing(box, 100); $('#rBar i').style.width = '100%';
    $('#rBar').classList.add('done'); $('#rBarTxt').textContent = 'เสร็จสิ้น';
    await new Promise(r => setTimeout(r, 300));
    box.classList.add('has');
    box.querySelector('i').className = 'ti ti-circle-check';
    box.querySelector('span').textContent = 'แนบแล้ว · แตะเพื่อเปลี่ยน';
    $('#rThumbs').innerHTML = `<div class="tw"><img class="thumb" src="${RPHOTO}" alt="ภาพคืนเครื่อง"><button aria-label="ลบภาพ">×</button></div>`;
    $('#rThumbs button').onclick = ev => {
      ev.preventDefault(); RPHOTO = null; $('#rThumbs').innerHTML = '';
      box.classList.remove('has');
      box.querySelector('i').className = 'ti ti-camera';
      box.querySelector('span').textContent = 'แตะเพื่อถ่ายหรือเลือกไฟล์';
    };
    setTimeout(() => { $('#rBar').classList.add('hide'); $('#rBarTxt').textContent = ''; }, 700);
  } catch (err) {
    toast(err.message, 'err'); $('#rBar').classList.add('hide');
  } finally { box.classList.remove('busy'); BUSY = false; }
};

// ---- render ----
function badge(r) {
  if (r.status === 'คืนแล้ว') {
    if (r.condition === 'ชำรุด') return '<span class="bg dmg">ชำรุด</span>';
    if (r.condition === 'สูญหาย') return '<span class="bg lost">สูญหาย</span>';
    return '<span class="bg ret">คืนแล้ว</span>';
  }
  if (r.status === 'กำลังยืม') return '<span class="bg borrow">กำลังยืม</span>';
  return '<span class="bg waive">สละสิทธิ์</span>';
}

function render() {
  const q = $('#q').value.trim().toLowerCase();
  const list = ROWS.filter(r => !q ||
    r.no.includes(q) || r.name.toLowerCase().includes(q) || r.device.toLowerCase().includes(q));
  $('#cnt').textContent = list.length + ' รายการ';

  if (!list.length) {
    $('#rows').innerHTML = '<div class="empty"><i class="ti ti-search-off"></i><p>ไม่พบรายการ</p></div>';
    return;
  }
  $('#rows').innerHTML = list.map((r, i) => `
    <div class="row ${r.status !== 'กำลังยืม' ? 'dim' : ''}" style="animation-delay:${Math.min(i * .03, .4)}s">
      <div class="row-n">${r.no}</div>
      <div class="row-m">
        <b>${r.name}</b>
        <span>${r.device || '—'}${r.returnDate ? ' · คืน ' + thaiDate(r.returnDate) : ''}</span>
      </div>
      ${badge(r)}
      ${r.status === 'กำลังยืม' ? `<button class="sm pri" data-row="${r.row}">บันทึกคืน</button>` : ''}
    </div>`).join('');

  $$('[data-row]').forEach(b => b.onclick = () => open(Number(b.dataset.row)));
}

function stats() {
  const c = { b: 0, r: 0, w: 0, d: 0, l: 0 };
  ROWS.forEach(r => {
    if (r.status === 'กำลังยืม') c.b++;
    if (r.status === 'คืนแล้ว') c.r++;
    if (r.status === 'สละสิทธิ์') c.w++;
    if (r.condition === 'ชำรุด') c.d++;
    if (r.condition === 'สูญหาย') c.l++;
  });
  $('#stats').innerHTML = `
    <div class="stat a"><b>${c.b}</b><span>กำลังยืม</span></div>
    <div class="stat g"><b>${c.r}</b><span>คืนแล้ว</span></div>
    <div class="stat w"><b>${c.d}</b><span>ชำรุด</span></div>
    <div class="stat r"><b>${c.l}</b><span>สูญหาย</span></div>`;
}

// ---- modal ----
function open(row) {
  CUR = ROWS.find(r => r.row === row);
  RPHOTO = null;
  $('#mNo').textContent = CUR.no;
  $('#mName').textContent = CUR.name;
  $('#mDev').textContent = CUR.device + ' · รับ ' + thaiDate(CUR.receiveDate);
  const t = new Date();
  const iso = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  $('#rDate').value = iso;
  $('#rThai').textContent = 'พ.ศ. ' + thaiDate(iso);
  $$('input[name=cond]').forEach(x => x.checked = false);
  $$('.rad').forEach(x => x.classList.remove('on'));
  $('#dmgPane').classList.add('hide');
  $('#otherPane').classList.add('hide');
  $('#dmgOther').value = '';
  $('#rNote').value = '';
  $('#rThumbs').innerHTML = '';
  $('#upRet').classList.remove('has');
  $('#upRet').querySelector('i').className = 'ti ti-camera';
  $('#upRet').querySelector('span').textContent = 'แตะเพื่อถ่ายหรือเลือกไฟล์';
  $('#noteReq').classList.add('hide');
  $('#picReq').classList.add('hide');
  mErr('');
  $('#save').disabled = false;
  $('#save').innerHTML = '<i class="ti ti-check"></i> บันทึกคืน';
  $('#mask').classList.add('on');
  document.body.style.overflow = 'hidden';
}
function close() { $('#mask').classList.remove('on'); document.body.style.overflow = ''; CUR = null; }
$('#close').onclick = close;
$('#cancel').onclick = close;
$('#mask').onclick = e => { if (e.target === $('#mask')) close(); };

$('#dmgList').innerHTML = DAMAGE.map((d, i) =>
  `<label class="chk"><input type="checkbox" value="${d}" data-i="${i}"><span>${d}</span></label>`).join('');
$$('#dmgList input').forEach(c => c.onchange = e => {
  e.target.closest('.chk').classList.toggle('on', e.target.checked);
  if (e.target.value === 'อื่นๆ') $('#otherPane').classList.toggle('hide', !e.target.checked);
});

$('#rDate').onchange = e => $('#rThai').textContent = e.target.value ? 'พ.ศ. ' + thaiDate(e.target.value) : '';

$$('input[name=cond]').forEach(r => r.onchange = e => {
  $$('.rad').forEach(x => x.classList.remove('on'));
  e.target.closest('.rad').classList.add('on');
  const v = e.target.value;
  $('#dmgPane').classList.toggle('hide', v !== 'ชำรุด');
  $('#noteReq').classList.toggle('hide', v !== 'สูญหาย');
  $('#picReq').classList.toggle('hide', v !== 'ชำรุด');
  $('#upPane').classList.toggle('hide', v === 'สูญหาย');
  mErr('');
});

$('#save').onclick = async () => {
  mErr('');
  const cond = ($$('input[name=cond]').find(x => x.checked) || {}).value;
  if (!cond) return mErr('กรุณาเลือกสภาพเครื่อง');
  if (!$('#rDate').value) return mErr('กรุณาระบุวันที่คืน');

  let dmg = [];
  if (cond === 'ชำรุด') {
    dmg = $$('#dmgList input:checked').map(x => x.value);
    if (!dmg.length) return mErr('กรุณาติ๊กรายการชำรุดอย่างน้อย 1 รายการ');
    if (dmg.includes('อื่นๆ')) {
      const o = $('#dmgOther').value.trim();
      if (!o) return mErr('กรุณาระบุรายละเอียด "อื่นๆ"');
      dmg = dmg.filter(x => x !== 'อื่นๆ').concat('อื่นๆ: ' + o);
    }
    if (!RPHOTO) return mErr('กรณีชำรุด ต้องแนบภาพถ่ายตอนคืน');
  }
  if (cond === 'สูญหาย' && !$('#rNote').value.trim()) return mErr('กรณีสูญหาย ต้องกรอกหมายเหตุ');

  const b = $('#save');
  b.disabled = true;
  b.innerHTML = '<span class="spin"></span> กำลังบันทึก…';
  try {
    await api('submitReturn', {
      token: TOKEN, row: CUR.row, returnDate: $('#rDate').value,
      condition: cond, damage: dmg, note: $('#rNote').value, photo: RPHOTO
    });
    toast('บันทึกการคืนเรียบร้อย', 'ok');
    close();
    await load();
  } catch (e) {
    mErr(e.message);
    b.disabled = false;
    b.innerHTML = '<i class="ti ti-check"></i> บันทึกคืน';
  }
};

$('#q').oninput = render;

// ---- load ----
async function load() {
  if (!guardConfig()) return;
  try {
    const d = await api('getClassRoster', { token: TOKEN });
    TEACHER = d.teacher;
    ROWS = d.rows;
    $('#hdSub').textContent = `${TEACHER.grade}/${TEACHER.room} · ${TEACHER.teacher}`;
    $('#loading').classList.add('hide');
    $('#main').classList.remove('hide');
    stats(); render();
  } catch (e) {
    $('#loading').classList.add('hide');
    $('#denied').classList.remove('hide');
    $('#deniedTxt').textContent = e.message;
    $('#hdSub').textContent = 'ไม่มีสิทธิ์เข้าถึง';
  }
}
load();
