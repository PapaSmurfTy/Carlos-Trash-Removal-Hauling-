const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let leads = [];
let statuses = [];

/* ---------- api ---------- */
async function api(path, opts = {}) {
  const res = await fetch('/api/' + path, { credentials: 'same-origin', ...opts });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== 'login') { showLogin(); throw new Error('Please log in.'); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}
const send = (path, method, body) =>
  api(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('bad', bad);
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- auth ---------- */
function showLogin() { $('#app-view').hidden = true; $('#login-view').hidden = false; $('#login-form input').focus(); }
function showApp() { $('#login-view').hidden = true; $('#app-view').hidden = false; loadLeads(); loadSpecials(); loadWork(); }

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  $('#login-error').hidden = true;
  try {
    await send('login', 'POST', { username: f.get('username'), password: f.get('password') });
    e.target.reset();
    showApp();
  } catch (err) {
    $('#login-error').textContent = err.message;
    $('#login-error').hidden = false;
  } finally {
    btn.disabled = false;
  }
});

$('#logout').addEventListener('click', async () => { await api('logout', { method: 'POST' }).catch(() => {}); showLogin(); });

/* ---------- tabs ---------- */
$$('.tabs button').forEach((b) => b.addEventListener('click', () => {
  $$('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  $$('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
  window.scrollTo(0, 0);
}));

/* ---------- leads ---------- */
const fmtDate = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const telHref = (p) => 'tel:' + p.replace(/[^\d+]/g, '');

async function loadLeads() {
  try {
    const data = await api('admin/leads');
    leads = data.leads;
    if (!statuses.length) {
      statuses = data.statuses;
      $('#lead-filter').insertAdjacentHTML('beforeend', statuses.map((s) => `<option>${s}</option>`).join(''));
    }
    renderLeads();
  } catch (e) { toast(e.message, true); }
}

function renderLeads() {
  const q = $('#lead-search').value.trim().toLowerCase();
  const st = $('#lead-filter').value;
  const src = $('#lead-source').value;
  const shown = leads.filter((l) =>
    (!st || l.status === st) && (!src || l.source === src) &&
    (!q || [l.name, l.phone, l.email, l.address, l.service, l.details, l.notes].join(' ').toLowerCase().includes(q)));

  const newCount = leads.filter((l) => l.status === 'New').length;
  $('#new-count').textContent = newCount;
  $('#new-count').hidden = !newCount;
  $('#lead-summary').textContent = `${leads.length} total · ${newCount} new`;

  const counts = Object.fromEntries(statuses.map((s) => [s, leads.filter((l) => l.status === s).length]));
  $('#stats').innerHTML = statuses.map((s) => `<button class="stat ${st === s ? 'on' : ''}" data-stat="${s}"><b>${counts[s]}</b><span>${s}</span></button>`).join('');

  $('#lead-list').innerHTML = shown.length ? shown.map((l) => `
    <article class="lead" data-id="${esc(l.id)}" data-status="${esc(l.status)}">
      <div class="lead-top">
        <div>
          <div class="lead-name">${esc(l.name || '(no name)')}<span class="pill ${l.source === 'Newsletter' ? 'news' : ''}">${esc(l.source)}</span></div>
          <div class="lead-meta">${fmtDate(l.createdAt)}${l.service ? ' · ' + esc(l.service) : ''}</div>
        </div>
      </div>
      <dl class="lead-info">
        ${l.phone ? `<div><dt>Phone</dt><dd><a href="${telHref(l.phone)}">${esc(l.phone)}</a></dd></div>` : ''}
        ${l.email ? `<div><dt>Email</dt><dd><a href="mailto:${esc(l.email)}">${esc(l.email)}</a></dd></div>` : ''}
        ${l.address ? `<div><dt>Address</dt><dd><a href="https://maps.google.com/?q=${encodeURIComponent(l.address)}" target="_blank" rel="noopener">${esc(l.address)}</a></dd></div>` : ''}
        ${l.when ? `<div><dt>Wanted</dt><dd>${esc(new Date(l.when).toString() !== 'Invalid Date' ? fmtDate(l.when) : l.when)}</dd></div>` : ''}
      </dl>
      ${l.details ? `<p class="lead-details">${esc(l.details)}</p>` : ''}
      <textarea data-notes placeholder="Notes (saved automatically)">${esc(l.notes)}</textarea>
      <div class="lead-actions">
        <select data-status-select aria-label="Status">${statuses.map((s) => `<option ${s === l.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
        ${l.phone ? `<a class="btn ghost sm" href="${telHref(l.phone)}">Call</a><a class="btn ghost sm" href="sms:${l.phone.replace(/[^\d+]/g, '')}">Text</a>` : ''}
        ${l.email ? `<a class="btn ghost sm" href="mailto:${esc(l.email)}?subject=${encodeURIComponent('Your junk removal quote - Carlos Trash Removal')}">Email</a>` : ''}
        <button class="btn danger sm" data-delete>Delete</button>
      </div>
    </article>`).join('')
    : `<div class="empty">${leads.length ? 'No leads match this filter.' : 'No leads yet. Quote requests from the website will show up here.'}</div>`;
}

$('#lead-search').addEventListener('input', renderLeads);
$('#lead-filter').addEventListener('change', renderLeads);
$('#lead-source').addEventListener('change', renderLeads);
$('#stats').addEventListener('click', (e) => {
  const b = e.target.closest('[data-stat]');
  if (!b) return;
  $('#lead-filter').value = $('#lead-filter').value === b.dataset.stat ? '' : b.dataset.stat;
  renderLeads();
});

$('#lead-list').addEventListener('change', async (e) => {
  const card = e.target.closest('.lead');
  if (!card) return;
  const lead = leads.find((l) => l.id === card.dataset.id);
  try {
    if (e.target.matches('[data-status-select]')) {
      const { lead: upd } = await send('admin/leads/' + encodeURIComponent(lead.id), 'PATCH', { status: e.target.value });
      Object.assign(lead, upd);
      renderLeads();
      toast('Status updated');
    } else if (e.target.matches('[data-notes]')) {
      const { lead: upd } = await send('admin/leads/' + encodeURIComponent(lead.id), 'PATCH', { notes: e.target.value });
      Object.assign(lead, upd);
      toast('Notes saved');
    }
  } catch (err) { toast(err.message, true); }
});

$('#lead-list').addEventListener('click', async (e) => {
  if (!e.target.matches('[data-delete]')) return;
  const card = e.target.closest('.lead');
  const lead = leads.find((l) => l.id === card.dataset.id);
  if (!confirm(`Delete the lead from ${lead.name || lead.email || lead.phone}? This can't be undone.`)) return;
  try {
    await api('admin/leads/' + encodeURIComponent(lead.id), { method: 'DELETE' });
    leads = leads.filter((l) => l.id !== lead.id);
    renderLeads();
    toast('Lead deleted');
  } catch (err) { toast(err.message, true); }
});

$('#export').addEventListener('click', () => {
  const cols = ['createdAt', 'source', 'status', 'name', 'phone', 'email', 'address', 'service', 'when', 'details', 'notes'];
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...leads.map((l) => cols.map((c) => cell(l[c])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `carlos-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
});

/* ---------- specials ---------- */
const todayStr = () => new Date().toLocaleDateString('en-CA');

async function loadSpecials() {
  try {
    const { specials } = await api('admin/specials');
    $('#special-list').innerHTML = specials.length ? specials.map((s) => {
      const expired = s.expires && s.expires < todayStr();
      const tag = !s.active ? '<span class="tag hid">Hidden</span>' : expired ? '<span class="tag exp">Expired</span>' : '<span class="tag live">Live on site</span>';
      return `<div class="card special-item ${s.active && !expired ? '' : 'off'}" data-id="${esc(s.id)}">
        <div>
          <h3>${esc(s.title)} ${tag}</h3>
          ${s.description ? `<p class="muted">${esc(s.description)}</p>` : ''}
          <div class="meta">${s.code ? `Code: <b>${esc(s.code)}</b> · ` : ''}${s.expires ? `Ends ${esc(s.expires)}` : 'No end date'}</div>
        </div>
        <div class="lead-actions">
          <label class="switch"><input type="checkbox" data-toggle ${s.active ? 'checked' : ''}> Show on site</label>
          <button class="btn danger sm" data-remove>Remove</button>
        </div>
      </div>`;
    }).join('') : '<div class="empty">No specials yet. Add one above and it appears on the website.</div>';
  } catch (e) { toast(e.message, true); }
}

$('#special-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  try {
    await send('admin/specials', 'POST', f);
    e.target.reset();
    toast('Special added to the website');
    loadSpecials();
  } catch (err) { toast(err.message, true); }
});

$('#special-list').addEventListener('change', async (e) => {
  if (!e.target.matches('[data-toggle]')) return;
  const id = e.target.closest('[data-id]').dataset.id;
  try {
    await send('admin/specials/' + encodeURIComponent(id), 'PATCH', { active: e.target.checked });
    toast(e.target.checked ? 'Special is showing' : 'Special hidden');
    loadSpecials();
  } catch (err) { toast(err.message, true); }
});

$('#special-list').addEventListener('click', async (e) => {
  if (!e.target.matches('[data-remove]')) return;
  const id = e.target.closest('[data-id]').dataset.id;
  if (!confirm('Remove this special from the website for good?')) return;
  try {
    await api('admin/specials/' + encodeURIComponent(id), { method: 'DELETE' });
    toast('Special removed');
    loadSpecials();
  } catch (err) { toast(err.message, true); }
});

/* ---------- work ---------- */
async function loadWork() {
  try {
    const { work } = await api('admin/work');
    $('#work-list').innerHTML = work.length ? work.map((w) => `
      <div class="work-item" data-id="${esc(w.id)}">
        <div class="work-pics ${w.before ? '' : 'single'}">
          ${w.before ? `<img src="${esc(w.before)}" alt="Before" loading="lazy">` : ''}
          <img src="${esc(w.after)}" alt="After" loading="lazy">
        </div>
        <div class="work-body">
          <strong>${esc(w.title)}</strong>
          ${w.caption ? `<span class="muted small">${esc(w.caption)}</span>` : ''}
          <button class="btn danger sm" data-remove>Remove</button>
        </div>
      </div>`).join('') : '<div class="empty">No jobs showing. Upload one above.</div>';
  } catch (e) { toast(e.message, true); }
}

// Shrink photos in the browser so uploads are fast and small.
async function shrink(file, max = 1600) {
  if (!file || !file.size) return null;
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw new Error('That file is not a photo we can read. Try a JPG or PNG.');
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.82));
  return blob || new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
}

$$('#work-form input[type=file]').forEach((input) => input.addEventListener('change', () => {
  const p = $(`.preview[data-for="${input.name}"]`);
  const file = input.files[0];
  p.style.backgroundImage = file ? `url(${URL.createObjectURL(file)})` : '';
  p.classList.toggle('has', !!file);
}));

$('#work-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector('button[type=submit]');
  const errEl = $('#work-error');
  errEl.hidden = true;
  const before = form.before.files[0];
  const after = form.after.files[0];
  if (!after) { errEl.textContent = 'Add an "after" photo.'; errEl.hidden = false; return; }
  btn.disabled = true;
  btn.textContent = 'Uploading…';
  try {
    const fd = new FormData();
    fd.append('title', form.title.value);
    fd.append('caption', form.caption.value);
    const [b, a] = await Promise.all([shrink(before), shrink(after)]);
    if (b) fd.append('before', b, 'before.' + (b.type === 'image/webp' ? 'webp' : 'jpg'));
    fd.append('after', a, 'after.' + (a.type === 'image/webp' ? 'webp' : 'jpg'));
    await api('admin/work', { method: 'POST', body: fd });
    form.reset();
    $$('.preview').forEach((p) => { p.style.backgroundImage = ''; p.classList.remove('has'); });
    toast('Job added to the website');
    loadWork();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Upload Job';
  }
});

$('#work-list').addEventListener('click', async (e) => {
  if (!e.target.matches('[data-remove]')) return;
  const id = e.target.closest('[data-id]').dataset.id;
  if (!confirm('Remove this job from the website? Its photos will be deleted.')) return;
  try {
    await api('admin/work/' + encodeURIComponent(id), { method: 'DELETE' });
    toast('Job removed');
    loadWork();
  } catch (err) { toast(err.message, true); }
});

/* ---------- start ---------- */
api('me').then((d) => (d.loggedIn ? showApp() : showLogin())).catch(showLogin);
