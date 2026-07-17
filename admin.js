const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

let SESS = '', SUM = null, RECS = [];

// แนบ session ให้ทุกคำสั่งอัตโนมัติ
const call = (action, payload) => api(action, Object.assign({ session: SESS }, payload || {}));

function toast(m, k) {
  const t = $('#toast'); t.textContent = m; t.className = 'toast on ' + (k || '');
  clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast ' + (k || ''), 3200);
}
function thaiDate(iso) { if (!iso) return '—'; const p = iso.split('-'); return `${+p[2]}/${+p[1]}/${+p[0] + 543}`; }

// ---- login ----
$('#go').onclick = async () => {
  const b = $('#go');
  $('#lErr').innerHTML = '';
  b.disabled = true; b.innerHTML = '<span class="spin"></span> กำลังตรวจสอบ…';
  try {
    const d = await call('adminLogin', { user: $('#u').value, pass: $('#p').value });
    SESS = d.session;
    $('#login').classList.add('hide');
    $('#app').classList.remove('hide');
    await load();
  } catch (e) {
    $('#lErr').innerHTML = `<div class="note err"><i class="ti ti-alert-circle"></i><div>${e.message}</div></div>`;
    b.disabled = false; b.innerHTML = '<i class="ti ti-login"></i> เข้าสู่ระบบ';
  }
};
$('#p').onkeydown = e => { if (e.key === 'Enter') $('#go').click(); };


// ---- ตั้งค่าระบบ ----
$('#setToggle').onclick = () => {
  const p = $('#setPane');
  const open = p.classList.toggle('hide');
  $('#setToggle').textContent = open ? 'แสดง' : 'ซ่อน';
};

async function loadSettings() {
  try {
    const d = await call('adminGetSettings');
    $('#siteUrl').value = d.siteUrl || '';
    $('#scriptAcct').textContent = d.scriptAccount || '(ไม่ทราบ)';

    // แสดงโฟลเดอร์ปัจจุบัน
    const fn = $('#folderNow');
    if (d.folderErr) {
      fn.className = 'note err';
      fn.style.marginTop = '0';
      fn.innerHTML = '<i class="ti ti-alert-circle"></i><div><b>โฟลเดอร์มีปัญหา</b><div>'
        + d.folderErr + '</div></div>';
      $('#setPane').classList.remove('hide');
      $('#setToggle').textContent = 'ซ่อน';
    } else {
      fn.className = 'note info';
      fn.style.marginTop = '0';
      fn.innerHTML = '<i class="ti ti-folder"></i><div><b>' + (d.folderName || '—') + '</b>'
        + '<div>เจ้าของ: ' + (d.folderOwner || '—')
        + (d.folderUrl ? ' · <a href="' + d.folderUrl + '" target="_blank">เปิดดู</a>' : '')
        + '</div></div>';
    }
    if (!d.siteUrl) {
      $('#setPane').classList.remove('hide');
      $('#setToggle').textContent = 'ซ่อน';
      $('#siteWarn').innerHTML = '<div class="note warn"><i class="ti ti-alert-triangle"></i>'
        + '<div><b>ยังไม่ได้ตั้ง URL เว็บไซต์</b><div>ปุ่มสร้าง token ครูจะยังคัดลอกลิงก์ไม่ได้'
        + ' — กรอก URL ด้านล่างแล้วกดบันทึก</div></div></div>';
    } else {
      $('#siteWarn').innerHTML = '';
    }
  } catch (e) { /* เงียบไว้ ไม่ใช่เรื่องคอขาดบาดตาย */ }
}

$('#setSave').onclick = async () => {
  const b = $('#setSave');
  $('#setErr').innerHTML = '';
  b.disabled = true;
  b.innerHTML = '<span class="spin"></span> กำลังบันทึก…';
  try {
    const movedFolder = !!$('#folderId').value.trim();
    await call('adminSaveSettings', {
      siteUrl: $('#siteUrl').value,
      folderId: $('#folderId').value,
      newPass: $('#newPass').value
    });
    const changed = !!$('#newPass').value.trim();
    $('#newPass').value = '';
    $('#folderId').value = '';
    $('#siteWarn').innerHTML = '';
    await loadSettings();
    toast(movedFolder ? 'ย้ายโฟลเดอร์เก็บรูปแล้ว'
        : changed ? 'บันทึกแล้ว — รหัสผ่านใหม่มีผลครั้งหน้า'
        : 'บันทึกการตั้งค่าแล้ว', 'ok');
  } catch (e) {
    $('#setErr').innerHTML = '<div class="note err"><i class="ti ti-alert-circle"></i><div>'
      + e.message + '</div></div>';
  }
  b.disabled = false;
  b.innerHTML = '<i class="ti ti-device-floppy"></i> บันทึกการตั้งค่า';
};

// ---- render ----
function stat(cls, n, label) {
  return `<div class="stat ${cls}"><b>${n}</b><span>${label}</span></div>`;
}

function renderSum() {
  const t = SUM.totals;
  $('#tot').innerHTML =
    stat('', t.total, 'นักเรียนทั้งหมด') +
    stat('', t.pending, 'ยังไม่ทำรายการ') +
    stat('a', t.borrowed, 'กำลังยืม') +
    stat('g', t.returned, 'คืนแล้ว');
  $('#tot2').innerHTML =
    stat('', t.waived, 'สละสิทธิ์') +
    stat('w', t.damaged, 'ชำรุด') +
    stat('r', t.lost, 'สูญหาย') +
    stat('g', t.total ? Math.round((t.borrowed + t.returned + t.waived) / t.total * 100) + '%' : '0%', 'ความคืบหน้า');

  $('#roomTb').innerHTML = SUM.rooms.map(r => `
    <tr>
      <td><b>${r.grade}</b></td>
      <td class="mono">${r.room}</td>
      <td class="mono">${r.total}</td>
      <td class="mono">${r.pending ? '<span class="bg pend">' + r.pending + '</span>' : '0'}</td>
      <td class="mono">${r.borrowed}</td>
      <td class="mono">${r.returned}</td>
      <td class="mono">${r.waived}</td>
      <td class="mono">${r.damaged ? '<span class="bg dmg">' + r.damaged + '</span>' : '0'}</td>
      <td class="mono">${r.lost ? '<span class="bg lost">' + r.lost + '</span>' : '0'}</td>
      <td><button class="sm" data-g="${r.grade}" data-r="${r.room}"><i class="ti ti-key"></i> สร้าง</button></td>
    </tr>`).join('');

  $$('[data-g]').forEach(b => b.onclick = async () => {
    b.disabled = true; b.innerHTML = '<span class="spin" style="border-top-color:var(--slate-700)"></span>';
    try {
      const d = await call('adminIssueToken', { grade: b.dataset.g, room: b.dataset.r });
      if (d.needSiteUrl) {
        $('#setPane').classList.remove('hide');
        $('#setToggle').textContent = 'ซ่อน';
        $('#siteUrl').focus();
        toast('สร้าง token แล้ว แต่ยังไม่ได้ตั้ง URL เว็บไซต์', 'err');
      } else {
        await navigator.clipboard.writeText(d.url).catch(() => {});
        toast('คัดลอกลิงก์ครู ' + b.dataset.g + '/' + b.dataset.r + ' แล้ว', 'ok');
      }
      b.innerHTML = '<i class="ti ti-copy"></i> ' + d.token;
    } catch (e) { toast(e.message, 'err'); b.innerHTML = '<i class="ti ti-key"></i> สร้าง'; }
    b.disabled = false;
  });

  const g = [...new Set(SUM.rooms.map(r => r.grade))];
  g.forEach(x => $('#fg').add(new Option(x, x)));
}

function badge(r) {
  if (r.status === 'กำลังยืม') return '<span class="bg borrow">กำลังยืม</span>';
  if (r.status === 'คืนแล้ว') return '<span class="bg ret">คืนแล้ว</span>';
  return '<span class="bg waive">สละสิทธิ์</span>';
}
function condBadge(r) {
  if (r.condition === 'ชำรุด') return `<span class="bg dmg" title="${r.damage}">ชำรุด</span>`;
  if (r.condition === 'สูญหาย') return '<span class="bg lost">สูญหาย</span>';
  if (r.condition === 'ปกติ') return '<span class="bg ret">ปกติ</span>';
  return '—';
}

function filtered() {
  const g = $('#fg').value, r = $('#fr').value, s = $('#fs').value, q = $('#fq').value.trim().toLowerCase();
  return RECS.filter(x => {
    if (g && x.grade !== g) return false;
    if (r && x.room !== r) return false;
    if (s === '__d' && x.condition !== 'ชำรุด') return false;
    if (s === '__l' && x.condition !== 'สูญหาย') return false;
    if (s && !s.startsWith('__') && x.status !== s) return false;
    if (q && !(x.name.toLowerCase().includes(q) || x.device.toLowerCase().includes(q) || x.teacher.toLowerCase().includes(q))) return false;
    return true;
  });
}

function renderRecs() {
  const list = filtered();
  $('#rCnt').textContent = list.length + ' รายการ';
  if (!list.length) {
    $('#recTb').innerHTML = '<tr><td colspan="9"><div class="empty"><i class="ti ti-inbox"></i><p>ไม่พบรายการ</p></div></td></tr>';
    return;
  }
  $('#recTb').innerHTML = list.map(r => {
    const cls = r.condition === 'สูญหาย' ? 'rl' : (r.condition === 'ชำรุด' ? 'rd' : '');
    const files = [
      r.photo ? `<a href="${r.photo}" target="_blank" title="ภาพรับ"><i class="ti ti-camera"></i></a>` : '',
      r.contracts ? r.contracts.split('\n').filter(Boolean).map((u, i) =>
        `<a href="${u}" target="_blank" title="สัญญา ${i + 1}"><i class="ti ti-file-text"></i></a>`).join('') : '',
      r.returnPhoto ? `<a href="${r.returnPhoto}" target="_blank" title="ภาพคืน"><i class="ti ti-arrow-back-up"></i></a>` : ''
    ].join(' ');
    return `<tr class="${cls}">
      <td><b>${r.grade}</b>/${r.room}</td>
      <td class="mono">${r.no}</td>
      <td>${r.name}</td>
      <td class="mono">${r.device || '—'}</td>
      <td>${badge(r)}</td>
      <td class="mono">${thaiDate(r.receiveDate)}</td>
      <td class="mono">${thaiDate(r.returnDate)}</td>
      <td>${condBadge(r)}</td>
      <td style="white-space:nowrap;font-size:15px">${files || '—'}</td>
    </tr>`;
  }).join('');
}

$('#fg').onchange = () => {
  const g = $('#fg').value;
  const r = $('#fr');
  r.innerHTML = '<option value="">ทั้งหมด</option>';
  if (g) SUM.rooms.filter(x => x.grade === g).forEach(x => r.add(new Option('ห้อง ' + x.room, x.room)));
  renderRecs();
};
$('#fr').onchange = renderRecs;
$('#fs').onchange = renderRecs;
$('#fq').oninput = renderRecs;

// ---- export ----
$('#exp').onclick = () => {
  const H = ['ชั้น', 'ห้อง', 'รหัสนักเรียน', 'ชื่อ-สกุล', 'ครูที่ปรึกษา', 'เลขเครื่อง', 'สถานะ',
    'วันที่รับ', 'วันที่คืน', 'สภาพเครื่อง', 'รายการชำรุด', 'หมายเหตุ', 'ผู้รับคืน', 'เหตุผลสละสิทธิ์'];
  const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = filtered().map(r => [r.grade, r.room, r.no, r.name, r.teacher, r.device, r.status,
    thaiDate(r.receiveDate), thaiDate(r.returnDate), r.condition, r.damage, r.note, r.receiver, r.waiveReason]
    .map(esc).join(','));
  const csv = '\uFEFF' + [H.map(esc).join(','), ...rows].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'S10FE_' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('ดาวน์โหลด ' + rows.length + ' รายการ', 'ok');
};

async function load() {
  try {
    SUM = await call('adminSummary');
    renderSum();
    const d = await call('adminRecords');
    RECS = d.rows;
    renderRecs();
    loadSettings();
  } catch (e) { toast(e.message, 'err'); }
}

guardConfig();
