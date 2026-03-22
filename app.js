// ─── CONFIG ──────────────────────────────────────────────────────────────────
const START_DATE   = new Date('2026-03-23T00:00:00');
const TOTAL_DAYS   = 40;
const TASKS = [
  { id: 'IELTS',                 label: 'IELTS',                  time: '3 hrs'  },
  { id: 'Project',               label: 'Project',                time: '2 hrs'  },
  { id: 'Cybersecurity',         label: 'Cybersecurity',          time: '1 hr'   },
  { id: 'No-Tool-Switching',     label: 'No Tool Switching',      time: null     },
  { id: 'Controlled-College',    label: 'Controlled College Time',time: null     },
];

// ─── STATE ────────────────────────────────────────────────────────────────────
// checklist state lives in localStorage
// proof files live in IndexedDB

// ─── UTILS ───────────────────────────────────────────────────────────────────
function dayOffset(date) {
  const d = new Date(date);
  d.setHours(0,0,0,0);
  const s = new Date(START_DATE);
  s.setHours(0,0,0,0);
  return Math.floor((d - s) / 86400000); // 0-based
}

function todayOffset() {
  return dayOffset(new Date());
}

function offsetToDate(offset) {
  const d = new Date(START_DATE);
  d.setDate(d.getDate() + offset);
  return d;
}

function formatDate(d) {
  const dd = String(d.getDate()).padStart(2,'0');
  const mm = String(d.getMonth()+1).padStart(2,'0');
  const yy = String(d.getFullYear()).slice(2);
  return `${dd}-${mm}-${yy}`;
}

function formatDateLong(d) {
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTimestamp(ts) {
  const d = new Date(ts);
  return d.toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' });
}

// ─── LOCALSTORAGE HELPERS ────────────────────────────────────────────────────
function getChecklist(dayIndex) {
  const raw = localStorage.getItem(`day_${dayIndex}`);
  if (!raw) return {};
  return JSON.parse(raw);
}

function setChecklist(dayIndex, taskId, value) {
  const state = getChecklist(dayIndex);
  state[taskId] = value;
  localStorage.setItem(`day_${dayIndex}`, JSON.stringify(state));
}

// ─── INDEXEDDB SETUP ─────────────────────────────────────────────────────────
let db;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('FortyDayTracker', 1);
    req.onupgradeneeded = e => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains('proofs')) {
        database.createObjectStore('proofs', { keyPath: 'key' });
      }
    };
    req.onsuccess = e => { db = e.target.result; resolve(db); };
    req.onerror   = e => reject(e.target.error);
  });
}

function saveProof(category, dateStr, file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const key = `${category}::${dateStr}`;
      const record = {
        key,
        category,
        dateStr,
        filename: file.name,
        type: file.type,
        data: reader.result,
        timestamp: Date.now(),
      };
      const tx = db.transaction('proofs', 'readwrite');
      tx.objectStore('proofs').put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror    = e => reject(e.target.error);
    };
    reader.readAsDataURL(file);
  });
}

function getProof(category, dateStr) {
  return new Promise((resolve, reject) => {
    const key = `${category}::${dateStr}`;
    const tx  = db.transaction('proofs', 'readonly');
    const req = tx.objectStore('proofs').get(key);
    req.onsuccess = e => resolve(e.target.result || null);
    req.onerror   = e => reject(e.target.error);
  });
}

// ─── TOAST ───────────────────────────────────────────────────────────────────
let toastTimer;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

// ─── HEADER ──────────────────────────────────────────────────────────────────
function updateHeader() {
  const tod = todayOffset();
  const now = new Date();
  document.getElementById('header-date').textContent = formatDateLong(now);
  const badge = document.getElementById('header-day-badge');
  if (tod >= 0 && tod < TOTAL_DAYS) {
    badge.textContent = `DAY ${tod + 1} OF 40`;
  } else if (tod >= TOTAL_DAYS) {
    badge.textContent = 'CHALLENGE COMPLETE 🎉';
  } else {
    badge.textContent = 'STARTING SOON';
  }
  updateOverallProgress();
}

function updateOverallProgress() {
  let total = 0, done = 0;
  const tod = todayOffset();
  for (let i = 0; i < TOTAL_DAYS; i++) {
    if (i > tod) continue; // future days don't count
    const state = getChecklist(i);
    TASKS.forEach(t => {
      total++;
      if (state[t.id]) done++;
    });
  }
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  document.getElementById('overall-pct').textContent = `${pct}%`;
  document.getElementById('overall-bar-fill').style.width = `${pct}%`;
}

// ─── GRID ─────────────────────────────────────────────────────────────────────
function buildGrid() {
  const grid = document.getElementById('day-grid');
  grid.innerHTML = '';
  const tod = todayOffset();

  for (let i = 0; i < TOTAL_DAYS; i++) {
    const date    = offsetToDate(i);
    const state   = getChecklist(i);
    const checked = TASKS.filter(t => state[t.id]).length;

    let status = 'incomplete';
    if (i > tod)         status = 'future';
    else if (i === tod)  status = 'today';
    else if (checked === TASKS.length) status = 'done';
    else if (checked > 0)              status = 'partial';

    const card = document.createElement('div');
    card.className = `day-card ${status}${status !== 'future' ? ' clickable' : ''}`;
    card.style.animationDelay = `${i * 18}ms`;

    // Day number
    const num = document.createElement('div');
    num.className = 'card-day-num';
    num.textContent = String(i + 1).padStart(2, '0');

    // Date
    const dt = document.createElement('div');
    dt.className = 'card-date';
    dt.textContent = formatDate(date);

    // Dots or lock
    let bottom;
    if (status === 'future') {
      bottom = document.createElement('div');
      bottom.className = 'lock-icon';
      bottom.textContent = '🔒';
    } else {
      bottom = document.createElement('div');
      bottom.className = 'card-dots';
      TASKS.forEach(t => {
        const dot = document.createElement('div');
        dot.className = `dot${state[t.id] ? ' done' : (status === 'partial' ? '' : '')}`;
        if (state[t.id]) dot.classList.add('done');
        bottom.appendChild(dot);
      });
    }

    card.appendChild(num);
    card.appendChild(dt);
    card.appendChild(bottom);

    if (status !== 'future') {
      card.addEventListener('click', () => openPanel(i));
    }

    grid.appendChild(card);
  }
}

// ─── PANEL ────────────────────────────────────────────────────────────────────
let currentDayIndex = null;

async function openPanel(dayIndex) {
  currentDayIndex = dayIndex;
  const tod  = todayOffset();
  const date = offsetToDate(dayIndex);
  const isToday = dayIndex === tod;
  const state   = getChecklist(dayIndex);

  document.getElementById('panel-day-label').textContent = `DAY ${dayIndex + 1} OF 40`;
  document.getElementById('panel-date').textContent = formatDateLong(date);

  const container = document.getElementById('tasks-container');
  container.innerHTML = '';

  for (const task of TASKS) {
    const isChecked = !!state[task.id];
    const row = await buildTaskRow(task, isChecked, isToday, dayIndex, formatDate(date));
    container.appendChild(row);
  }

  updatePanelProgress(dayIndex);

  const overlay = document.getElementById('overlay');
  overlay.hidden = false;
}

async function buildTaskRow(task, isChecked, isToday, dayIndex, dateStr) {
  const row = document.createElement('div');
  row.className = `task-row${isChecked ? ' checked' : ''}${!isToday ? ' readonly' : ''}`;
  row.id = `task-row-${task.id}`;

  // ── Top section ──
  const top = document.createElement('div');
  top.className = 'task-top';

  const check = document.createElement('div');
  check.className = `task-check${isChecked ? ' checked' : ''}${!isToday ? ' disabled' : ''}`;
  check.textContent = isChecked ? '✓' : '';

  if (isToday) {
    check.addEventListener('click', () => toggleTask(dayIndex, task.id, check, row));
  }

  const label = document.createElement('div');
  label.className = 'task-label';
  label.textContent = task.label;

  top.appendChild(check);
  top.appendChild(label);

  if (task.time) {
    const t = document.createElement('span');
    t.className = 'task-time';
    t.textContent = task.time;
    top.appendChild(t);
  }

  row.appendChild(top);

  // ── Proof section ──
  const proofSection = document.createElement('div');
  proofSection.className = 'task-proof';

  const existing = await getProof(task.id, dateStr);

  if (existing) {
    const status = document.createElement('div');
    status.className = 'proof-status';
    status.innerHTML = `
      <span class="proof-badge">✓ Proof uploaded</span>
      <span class="proof-ts">${existing.filename} · ${formatTimestamp(existing.timestamp)}</span>
    `;
    proofSection.appendChild(status);

    if (isToday) {
      const reupload = makeUploadBtn(task, dateStr, proofSection, true);
      proofSection.appendChild(reupload);
    }
  } else {
    if (isToday) {
      const btn = makeUploadBtn(task, dateStr, proofSection, false);
      proofSection.appendChild(btn);
    } else {
      const noProof = document.createElement('div');
      noProof.className = 'proof-status';
      noProof.innerHTML = `<span style="color:var(--muted);font-size:0.6rem">No proof uploaded</span>`;
      proofSection.appendChild(noProof);
    }
  }

  row.appendChild(proofSection);
  return row;
}

function makeUploadBtn(task, dateStr, proofSection, isReupload) {
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*,.txt';
  fileInput.className = 'file-input';
  fileInput.id = `file-${task.id}`;

  const btn = document.createElement('label');
  btn.htmlFor = `file-${task.id}`;
  btn.className = `upload-btn${isReupload ? ' uploaded' : ''}`;
  btn.innerHTML = isReupload
    ? `↑ Replace proof`
    : `↑ Upload proof`;

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;

    try {
      await saveProof(task.id, dateStr, file);

      // Clear and re-render proof section
      proofSection.innerHTML = '';

      const status = document.createElement('div');
      status.className = 'proof-status';
      status.innerHTML = `
        <span class="proof-badge">✓ Proof uploaded</span>
        <span class="proof-ts">${file.name} · ${formatTimestamp(Date.now())}</span>
      `;
      proofSection.appendChild(status);

      const newReupload = makeUploadBtn(task, dateStr, proofSection, true);
      proofSection.appendChild(newReupload);

      showToast(`✓ Proof for ${task.label} uploaded successfully`);

      // Auto-tick if not already checked
      const state = getChecklist(currentDayIndex);
      if (!state[task.id]) {
        setChecklist(currentDayIndex, task.id, true);
        const checkEl = document.querySelector(`#task-row-${task.id} .task-check`);
        const rowEl   = document.getElementById(`task-row-${task.id}`);
        if (checkEl) { checkEl.classList.add('checked'); checkEl.textContent = '✓'; }
        if (rowEl)   rowEl.classList.add('checked');
        updatePanelProgress(currentDayIndex);
        updateGrid();
      }
    } catch (err) {
      showToast('Upload failed. Please try again.');
      console.error(err);
    }
  });

  const wrap = document.createElement('div');
  wrap.appendChild(fileInput);
  wrap.appendChild(btn);
  return wrap;
}

function toggleTask(dayIndex, taskId, checkEl, rowEl) {
  const state   = getChecklist(dayIndex);
  const newVal  = !state[taskId];
  setChecklist(dayIndex, taskId, newVal);

  checkEl.classList.toggle('checked', newVal);
  checkEl.textContent = newVal ? '✓' : '';
  rowEl.classList.toggle('checked', newVal);

  updatePanelProgress(dayIndex);
  updateGrid();
}

function updatePanelProgress(dayIndex) {
  const state   = getChecklist(dayIndex);
  const checked = TASKS.filter(t => state[t.id]).length;
  const pct     = (checked / TASKS.length) * 100;
  document.getElementById('panel-progress-fill').style.width = `${pct}%`;
  document.getElementById('panel-progress-text').textContent = `${checked} / ${TASKS.length}`;
  updateOverallProgress();
}

function updateGrid() {
  buildGrid(); // rebuild cards to reflect new state
}

// ─── CLOSE PANEL ─────────────────────────────────────────────────────────────
document.getElementById('close-btn').addEventListener('click', closePanel);
document.getElementById('overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('overlay')) closePanel();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closePanel();
});

function closePanel() {
  document.getElementById('overlay').hidden = true;
  currentDayIndex = null;
}

// ─── INIT ─────────────────────────────────────────────────────────────────────
async function init() {
  await openDB();
  updateHeader();
  buildGrid();
}

init();
