'use strict';

/* ================================================================ helpers */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, opts = {}) {
  const init = { ...opts };
  if (opts.body && !(opts.body instanceof FormData)) {
    init.body = JSON.stringify(opts.body);
    init.headers = { 'Content-Type': 'application/json' };
  }
  const r = await fetch(path, init);
  if (r.status === 401) {
    location.href = '/login.html';
    throw new Error('Nicht angemeldet');
  }
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try { const j = await r.json(); msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail); } catch {}
    throw new Error(msg);
  }
  return r.json();
}

function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), type === 'error' ? 7000 : 3500);
}

function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
function fmtSize(b) {
  if (b == null) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b.toFixed(i ? 1 : 0)} ${u[i]}`;
}
const fmtDate = (v) => v ? new Date(typeof v === 'number' ? v * 1000 : v).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const TIME_RE = /^(\d+(\.\d+)?(ms|s|m|h)?|(\d+\.)?\d{1,2}(:\d{1,2}){1,2}(\.\d+)?)$/;

async function busy(btn, fn) {
  btn.disabled = true;
  try { return await fn(); } catch (e) { toast(e.message, 'error'); } finally { btn.disabled = false; }
}

/* Collect all [data-opt] fields inside a container into an options object. */
function collect(root) {
  const o = {};
  for (const el of $$('[data-opt]', root)) {
    if (el.closest('[hidden]') && !el.closest('[data-tab-panel]')) continue;
    if (el.dataset.if && !document.getElementById(el.dataset.if).checked) continue;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'number') { if (el.value === '') continue; v = Number(el.value); }
    else { v = el.value; if (v === '') continue; }
    if (['beginning', 'ending'].includes(el.dataset.opt) && !TIME_RE.test(String(v).trim())) {
      throw new Error(`Ungültige Zeitangabe: "${v}" (Format h:mm:ss)`);
    }
    o[el.dataset.opt] = v;
  }
  return o;
}

/* Write an options object back into the [data-opt] fields of a container. */
function apply(root, opts) {
  for (const el of $$('[data-opt]', root)) {
    if (!(el.dataset.opt in opts)) continue;
    const v = opts[el.dataset.opt];
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
    if (el.dataset.if && ['beginning', 'ending'].includes(el.dataset.opt)) document.getElementById(el.dataset.if).checked = true;
  }
}

function infoCard(info) {
  return `
    <div class="thumb" style="background-image:url('${esc(info.thumbnail)}')"><span class="len">${fmtDuration(info.length)}</span></div>
    <div class="body">
      <h2>${esc(info.title)}</h2>
      <dl>
        <dt>Kanal</dt><dd>${esc(info.channel)}</dd>
        <dt>Datum</dt><dd>${fmtDate(info.created)}</dd>
        <dt>Länge</dt><dd>${fmtDuration(info.length)}</dd>
        ${info.game ? `<dt>Kategorie</dt><dd>${esc(info.game)}</dd>` : ''}
        <dt>Aufrufe</dt><dd>${Number(info.views || 0).toLocaleString('de-DE')}</dd>
        <dt>ID</dt><dd>${esc(info.id)}</dd>
      </dl>
    </div>`;
}
const metaOf = (info) => ({ title: info.title, channel: info.channel, thumbnail: info.thumbnail });

function fillQualities(select, qualities) {
  select.innerHTML = qualities.length
    ? qualities.map((q) => `<option value="${esc(q.value)}">${esc(q.label)}</option>`).join('')
    : '<option value="">Beste verfügbare</option>';
}

function linkCheckbox(parent, child) {
  const sync = () => { child.disabled = !parent.checked; if (!parent.checked) child.checked = false; };
  parent.addEventListener('change', sync); sync();
}

async function queueJob(body) {
  const job = await api('/api/jobs', { method: 'POST', body });
  refreshJobs();
  return job;
}

/* ================================================================ state */
const state = { settings: null, jobs: [], filesPath: '', queueFilter: 'all' };

/* ================================================================ navigation */
function showPage() {
  const page = (location.hash || '#vod').slice(1);
  const allowed = (p) => $(`#page-${p}`) && !(p === 'settings' && !isAdmin()) && !(p === 'users' && !state.me?.auth_enabled);
  const target = allowed(page) ? page : 'vod';
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${target}`));
  $$('nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === target));
  if (target === 'files') loadFiles(state.filesPath);
  if (target === 'update' || target === 'render') loadChatFiles();
  if (target === 'queue') renderQueue();
  if (target === 'users') loadUsers();
}
window.addEventListener('hashchange', showPage);

$$('.seg[data-seg]').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('button'); if (!btn) return;
    $$('button', seg).forEach((b) => b.classList.toggle('active', b === btn));
    const name = seg.dataset.seg;
    $$(`[data-mode-panel^="${name}-"]`).forEach((p) => { p.hidden = p.dataset.modePanel !== `${name}-${btn.dataset.mode}`; });
  });
});

/* ================================================================ VOD */
const vod = { info: null };
async function fetchVod() {
  const url = $('#vod-url').value.trim(); if (!url) return;
  await busy($('#vod-fetch'), async () => {
    const info = await api(`/api/info?kind=vod&url=${encodeURIComponent(url)}`);
    vod.info = info;
    $('#vod-info').innerHTML = infoCard(info);
    fillQualities($('#vod-quality'), info.qualities);
    if (!info.qualities.length) toast('Qualitäten konnten nicht geladen werden (Sub-Only? OAuth in den Einstellungen setzen). Es wird die beste verfügbare geladen.');
    $('#vod-filename').value = info.names.vod;
    $('#vod-end').value = fmtDuration(info.length);
    $('#vod-trim-start').checked = $('#vod-trim-end').checked = false;
    $('#vod-quality').dispatchEvent(new Event('change'));
    $('#vod-body').hidden = false;
  });
}
$('#vod-fetch').onclick = fetchVod;
$('#vod-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') fetchVod(); });
$('#vod-quality').addEventListener('change', () => { $('#vod-ext').textContent = $('#vod-quality').value === 'audio' ? '.m4a' : '.mp4'; });
linkCheckbox($('#vod-with-chat'), $('#vod-render'));
linkCheckbox($('#vod-bulk-chat'), $('#vod-bulk-render'));

$('#vod-queue').onclick = () => busy($('#vod-queue'), async () => {
  const info = vod.info;
  const options = collect($('#vod-form'));
  if (!options.quality) delete options.quality;
  await queueJob({
    verb: 'videodownload', source: info.id, filename: $('#vod-filename').value,
    ext: options.quality === 'audio' ? '.m4a' : '.mp4', options, meta: metaOf(info),
  });
  if ($('#vod-with-chat').checked) {
    const chatOpts = { 'embed-images': true };
    if (options.beginning) chatOpts.beginning = options.beginning;
    if (options.ending) chatOpts.ending = options.ending;
    await queueJob({
      verb: 'chatdownload', source: info.id, filename: info.names.chat, ext: '.json',
      options: chatOpts, meta: metaOf(info), render_after: $('#vod-render').checked,
    });
  }
  toast('Zur Warteschlange hinzugefügt', 'ok');
});

async function bulkQueue(kind) {
  const urls = $(`#${kind}-bulk-urls`).value.split(/\s+/).filter(Boolean);
  if (!urls.length) throw new Error('Keine URLs eingetragen');
  const options = collect($(`#${kind}-bulk-form`));
  const withChat = kind === 'vod' && $('#vod-bulk-chat').checked;
  const res = await api('/api/jobs/bulk', {
    method: 'POST',
    body: {
      kind, urls, options, ext: '.mp4', with_chat: withChat,
      chat_options: { 'embed-images': true }, render_after: withChat && $('#vod-bulk-render').checked,
    },
  });
  refreshJobs();
  toast(`${res.created.length} Auftrag/Aufträge hinzugefügt`, 'ok');
  res.errors.forEach((e) => toast(`${e.url}: ${e.error}`, 'error'));
  if (!res.errors.length) $(`#${kind}-bulk-urls`).value = '';
}
$('#vod-bulk-queue').onclick = () => busy($('#vod-bulk-queue'), () => bulkQueue('vod'));
$('#clip-bulk-queue').onclick = () => busy($('#clip-bulk-queue'), () => bulkQueue('clip'));

/* ================================================================ Clip */
const clip = { info: null };
async function fetchClip() {
  const url = $('#clip-url').value.trim(); if (!url) return;
  await busy($('#clip-fetch'), async () => {
    const info = await api(`/api/info?kind=clip&url=${encodeURIComponent(url)}`);
    clip.info = info;
    $('#clip-info').innerHTML = infoCard(info);
    fillQualities($('#clip-quality'), info.qualities);
    $('#clip-filename').value = info.names.clip;
    $('#clip-body').hidden = false;
  });
}
$('#clip-fetch').onclick = fetchClip;
$('#clip-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') fetchClip(); });
linkCheckbox($('#clip-with-chat'), $('#clip-render'));
$('#clip-queue').onclick = () => busy($('#clip-queue'), async () => {
  const info = clip.info;
  const options = collect($('#clip-form'));
  if (!options.quality) delete options.quality;
  await queueJob({ verb: 'clipdownload', source: info.id, filename: $('#clip-filename').value, ext: '.mp4', options, meta: metaOf(info) });
  if ($('#clip-with-chat').checked) {
    await queueJob({
      verb: 'chatdownload', source: info.id, filename: info.names.chat, ext: '.json',
      options: { 'embed-images': true }, meta: metaOf(info), render_after: $('#clip-render').checked,
    });
  }
  toast('Zur Warteschlange hinzugefügt', 'ok');
});

/* ================================================================ Chat download */
const chat = { info: null };
function syncChatForm() {
  const fmt = $('#chat-format').value;
  $('#chat-ext').textContent = fmt === '.json' && $('#chat-form [data-opt=compression]').value === 'Gzip' ? '.json.gz' : fmt;
  $$('[data-show="chat-json"]').forEach((e) => { e.hidden = fmt !== '.json'; });
  $$('[data-show="chat-txt"]').forEach((e) => { e.hidden = fmt !== '.txt'; });
  $$('[data-show="chat-vod"]').forEach((e) => { e.hidden = chat.info?.kind !== 'vod'; });
}
$('#chat-format').addEventListener('change', syncChatForm);
$('#chat-form [data-opt=compression]').addEventListener('change', syncChatForm);
async function fetchChat() {
  const url = $('#chat-url').value.trim(); if (!url) return;
  await busy($('#chat-fetch'), async () => {
    const info = await api(`/api/info?kind=auto&url=${encodeURIComponent(url)}`);
    chat.info = info;
    $('#chat-info').innerHTML = infoCard(info);
    $('#chat-filename').value = info.names.chat;
    $('#chat-end').value = fmtDuration(info.length);
    $('#chat-trim-start').checked = $('#chat-trim-end').checked = false;
    $('#chat-body').hidden = false;
    syncChatForm();
  });
}
$('#chat-fetch').onclick = fetchChat;
$('#chat-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') fetchChat(); });
$('#chat-queue').onclick = () => busy($('#chat-queue'), async () => {
  const fmt = $('#chat-format').value;
  await queueJob({
    verb: 'chatdownload', source: chat.info.id, filename: $('#chat-filename').value, ext: fmt,
    options: collect($('#chat-form')), meta: metaOf(chat.info),
    render_after: fmt === '.json' && $('#chat-render').checked,
  });
  toast('Zur Warteschlange hinzugefügt', 'ok');
});

/* ================================================================ chat files (update + render) */
async function loadChatFiles() {
  try {
    const files = await api('/api/chatfiles');
    for (const sel of $$('.chatfile-select')) {
      const cur = sel.value;
      sel.innerHTML = files.length
        ? files.map((f) => `<option value="${esc(f.path)}">${esc(f.path)} · ${fmtSize(f.size)}</option>`).join('')
        : '<option value="">Keine Chat-Dateien gefunden – zuerst einen Chat herunterladen oder hochladen</option>';
      if (cur && files.some((f) => f.path === cur)) sel.value = cur;
      sel.dispatchEvent(new Event('change'));
    }
  } catch (e) { toast(e.message, 'error'); }
}
$$('[data-refresh-chatfiles]').forEach((b) => { b.onclick = loadChatFiles; });
$$('[data-upload]').forEach((input) => {
  input.addEventListener('change', async () => {
    const file = input.files[0]; if (!file) return;
    const fd = new FormData(); fd.append('file', file);
    try {
      const res = await api('/api/upload', { method: 'POST', body: fd });
      await loadChatFiles();
      const sel = document.getElementById(input.dataset.upload);
      sel.value = res.path; sel.dispatchEvent(new Event('change'));
      toast('Hochgeladen', 'ok');
    } catch (e) { toast(e.message, 'error'); }
    input.value = '';
  });
});
const stemOf = (p) => (p || '').split('/').pop().replace(/\.json(\.gz)?$/i, '');

/* ================================================================ Chat update */
function syncUpdateForm() {
  const fmt = $('#update-format').value;
  $('#update-ext').textContent = fmt === '.json' && $('#update-form [data-opt=compression]').value === 'Gzip' ? '.json.gz' : fmt;
  $$('[data-show="update-json"]').forEach((e) => { e.hidden = fmt !== '.json'; });
  $$('[data-show="update-txt"]').forEach((e) => { e.hidden = fmt !== '.txt'; });
}
$('#update-format').addEventListener('change', syncUpdateForm);
$('#update-form [data-opt=compression]').addEventListener('change', syncUpdateForm);
$('#update-input').addEventListener('change', () => { if ($('#update-input').value) $('#update-filename').value = `${stemOf($('#update-input').value)}_updated`; });
$('#update-queue').onclick = () => busy($('#update-queue'), async () => {
  const input = $('#update-input').value;
  if (!input) throw new Error('Bitte eine Chat-Datei wählen');
  await queueJob({
    verb: 'chatupdate', input, filename: $('#update-filename').value, ext: $('#update-format').value,
    options: collect($('#update-form')), meta: { title: input.split('/').pop() },
  });
  toast('Zur Warteschlange hinzugefügt', 'ok');
});

/* ================================================================ Chat render */
const CODECS = {
  '.mp4': { h264: ['H.264', '-c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'], h265: ['H.265 / HEVC', '-c:v libx265 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'] },
  '.mkv': { h264: ['H.264', '-c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'], h265: ['H.265 / HEVC', '-c:v libx265 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'], vp9: ['VP9 (Transparenz)', '-c:v libvpx-vp9 -crf 18 -b:v 2M -pix_fmt yuva420p "{save_path}"'] },
  '.webm': { vp9: ['VP9 (Transparenz)', '-c:v libvpx-vp9 -crf 18 -b:v 2M -pix_fmt yuva420p "{save_path}"'], vp8: ['VP8 (Transparenz)', '-c:v libvpx -crf 18 -b:v 2M -pix_fmt yuva420p -auto-alt-ref 0 "{save_path}"'] },
  '.mov': { prores: ['ProRes 4444 (Transparenz)', '-c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le "{save_path}"'], rle: ['QuickTime RLE (Transparenz)', '-c:v qtrle -pix_fmt argb "{save_path}"'], h264: ['H.264', '-c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'] },
};
const SCALES = { emote: 'Emotes', badge: 'Badges', emoji: 'Emojis', avatar: 'Avatare', username: 'Benutzernamen', vertical: 'Vertikaler Abstand',
  'side-padding': 'Seitenabstand', 'section-height': 'Zeilenhöhe', 'word-space': 'Wortabstand', 'emote-space': 'Emote-Abstand',
  'highlight-stroke': 'Hervorhebung Strich', 'highlight-indent': 'Hervorhebung Einzug' };
$('#scale-fields').innerHTML = Object.entries(SCALES)
  .map(([k, l]) => `<label>${l}<input type="number" step="0.05" min="0.1" value="1" data-opt="scale-${k}"></label>`).join('');

function fillCodecs(selected) {
  const container = $('#render-container').value;
  const codecs = CODECS[container];
  $('#render-codec').innerHTML = Object.entries(codecs).map(([k, [label]]) => `<option value="${k}">${label}</option>`).join('');
  $('#render-codec').value = selected && codecs[selected] ? selected : Object.keys(codecs)[0];
}
function applyCodec() {
  $('#render-output-args').value = CODECS[$('#render-container').value][$('#render-codec').value][1];
}
$('#render-container').addEventListener('change', () => { fillCodecs($('#render-codec').value); applyCodec(); saveRenderLocal(); });
$('#render-codec').addEventListener('change', () => { applyCodec(); saveRenderLocal(); });

// colour pickers mirror the text fields (which may contain alpha)
function syncColorPickers() {
  $$('[data-color-for]').forEach((picker) => {
    const text = $(`[data-opt="${picker.dataset.colorFor}"]`);
    const m = /^#(?:[0-9a-f]{2})?([0-9a-f]{6})$/i.exec(text.value.trim());
    if (m) picker.value = `#${m[1]}`;
  });
}
$$('[data-color-for]').forEach((picker) => {
  picker.addEventListener('input', () => {
    const text = $(`[data-opt="${picker.dataset.colorFor}"]`);
    const alpha = /^#([0-9a-f]{2})[0-9a-f]{6}$/i.exec(text.value.trim());
    text.value = alpha ? `#${alpha[1]}${picker.value.slice(1)}` : picker.value;
    saveRenderLocal();
  });
});
$$('#render-form [data-opt$="-color"]').forEach((t) => t.addEventListener('change', syncColorPickers));

function syncBadgeBits() {
  $('#badge-filter').value = $$('#badge-bits input:checked').reduce((a, c) => a + Number(c.value), 0);
}
function applyBadgeBits() {
  const v = Number($('#badge-filter').value || 0);
  $$('#badge-bits input').forEach((c) => { c.checked = (v & Number(c.value)) !== 0; });
}
$('#badge-bits').addEventListener('change', () => { syncBadgeBits(); saveRenderLocal(); });

$$('#render-tabs button').forEach((b) => b.addEventListener('click', () => {
  $$('#render-tabs button').forEach((x) => x.classList.toggle('active', x === b));
  $$('[data-tab-panel]').forEach((p) => { p.hidden = p.dataset.tabPanel !== b.dataset.tab; });
}));

function renderState() {
  syncBadgeBits();
  return { ext: $('#render-container').value, codec: $('#render-codec').value, options: collect($('#render-form')) };
}
function loadRenderState(s) {
  if (!s) return;
  if (s.ext && CODECS[s.ext]) $('#render-container').value = s.ext;
  fillCodecs(s.codec);
  applyCodec();
  apply($('#render-form'), s.options || {});
  applyBadgeBits();
  syncColorPickers();
}
function saveRenderLocal() {
  try { localStorage.setItem('render-form', JSON.stringify(renderState())); } catch {}
}
$('#render-form').addEventListener('change', saveRenderLocal);

$('#render-input').addEventListener('change', () => { if ($('#render-input').value) $('#render-filename').value = stemOf($('#render-input').value); });
$('#render-save-default').onclick = () => busy($('#render-save-default'), async () => {
  state.settings = await api('/api/settings', { method: 'PUT', body: { ...state.settings, render_defaults: renderState() } });
  toast('Als Standard für automatisches Rendern gespeichert', 'ok');
});
$('#render-reset').onclick = () => {
  if (!confirm('Alle Render-Einstellungen auf Werkseinstellungen zurücksetzen?')) return;
  // the HTML holds the factory defaults: store an empty state and reload
  localStorage.setItem('render-form', JSON.stringify({ ext: '.mp4', codec: 'h264', options: {} }));
  location.reload();
};
$('#render-queue').onclick = () => busy($('#render-queue'), async () => {
  const input = $('#render-input').value;
  if (!input) throw new Error('Bitte eine Chat-Datei wählen');
  const s = renderState();
  await queueJob({ verb: 'chatrender', input, filename: $('#render-filename').value, ext: s.ext, options: s.options, meta: { title: input.split('/').pop() } });
  toast('Render-Auftrag hinzugefügt', 'ok');
});

async function loadFonts() {
  try {
    const fonts = await api('/api/fonts');
    const sel = $('#render-font'); const cur = sel.value;
    sel.innerHTML = fonts.map((f) => `<option>${esc(f)}</option>`).join('');
    sel.value = fonts.includes(cur) ? cur : 'Inter Embedded';
  } catch {}
}

/* ================================================================ Queue */
const STATUS_LABEL = { queued: 'Wartet', running: 'Läuft', done: 'Fertig', failed: 'Fehler', cancelled: 'Abgebrochen' };
const jobEls = new Map();

async function refreshJobs() {
  try { state.jobs = await api('/api/jobs'); } catch { return; }
  const active = state.jobs.filter((j) => j.status === 'queued' || j.status === 'running').length;
  $('#queue-badge').hidden = !active;
  $('#queue-badge').textContent = active;
  if ($('#page-queue').classList.contains('active')) renderQueue();
}

function jobHtml(j) {
  const pct = j.progress != null ? Math.round(j.progress) : null;
  const status = j.status === 'running' ? `${pct != null ? pct + '% · ' : ''}${j.status_text || ''}` : (j.status_text || STATUS_LABEL[j.status]);
  const dl = j.status === 'done' && j.output_rel
    ? `<a class="btn small" href="/api/files/download?path=${encodeURIComponent(j.output_rel)}">Download</a>` : '';
  const actions = [
    dl,
    ['queued', 'running'].includes(j.status) ? `<button class="btn small danger" data-act="cancel">Abbrechen</button>` : '',
    ['failed', 'cancelled', 'done'].includes(j.status) ? `<button class="btn small" data-act="retry">Wiederholen</button>` : '',
    `<button class="btn small" data-act="log">Log</button>`,
    !['queued', 'running'].includes(j.status) ? `<button class="btn small danger" data-act="remove" title="Aus Liste entfernen">✕</button>` : '',
  ].join('');
  const file = (j.output || '').split('/').pop();
  return `
    <div class="thumb" style="${j.thumbnail ? `background-image:url('${esc(j.thumbnail)}')` : ''}">${j.thumbnail ? '' : esc(j.type_label)}</div>
    <div style="min-width:0">
      <div class="job-title">${esc(j.title)}</div>
      <div class="job-sub"><span class="tag">${esc(j.type_label)}</span>${j.channel ? esc(j.channel) + ' · ' : ''}${esc(file)}${j.created_by && state.me?.auth_enabled ? ' · von ' + esc(j.created_by) : ''}</div>
      <div class="progress"><div style="width:${j.status === 'done' ? 100 : pct ?? 0}%"></div></div>
      <div class="job-status">${esc(STATUS_LABEL[j.status])} · ${esc(status)}</div>
    </div>
    <div class="job-actions">${actions}</div>`;
}

function renderQueue() {
  const f = state.queueFilter;
  const list = [...state.jobs].reverse().filter((j) =>
    f === 'all' || (f === 'active' && ['queued', 'running'].includes(j.status)) || (f === 'done' && j.status === 'done')
    || (f === 'failed' && ['failed', 'cancelled'].includes(j.status)));
  const container = $('#queue-list');
  const seen = new Set();
  list.forEach((j, idx) => {
    seen.add(j.id);
    let entry = jobEls.get(j.id);
    const html = jobHtml(j);
    if (!entry) {
      const el = document.createElement('div');
      el.dataset.id = j.id;
      entry = { el, html: '' };
      jobEls.set(j.id, entry);
    }
    if (entry.html !== html) { entry.el.innerHTML = html; entry.html = html; }
    entry.el.className = `job ${j.status}${j.status === 'running' && j.progress == null ? ' indeterminate' : ''}`;
    if (container.children[idx] !== entry.el) container.insertBefore(entry.el, container.children[idx] || null);
  });
  for (const [id, entry] of jobEls) if (!seen.has(id)) { entry.el.remove(); jobEls.delete(id); }
  $('#queue-empty').hidden = list.length > 0;
}

$('#queue-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]'); if (!btn) return;
  const id = btn.closest('.job').dataset.id;
  try {
    if (btn.dataset.act === 'cancel') await api(`/api/jobs/${id}/cancel`, { method: 'POST' });
    if (btn.dataset.act === 'retry') { await api(`/api/jobs/${id}/retry`, { method: 'POST' }); toast('Erneut eingereiht', 'ok'); }
    if (btn.dataset.act === 'remove') await api(`/api/jobs/${id}`, { method: 'DELETE' });
    if (btn.dataset.act === 'log') return openLog(id);
    refreshJobs();
  } catch (err) { toast(err.message, 'error'); }
});
$('#queue-filter').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  state.queueFilter = b.dataset.filter;
  $$('#queue-filter button').forEach((x) => x.classList.toggle('active', x === b));
  renderQueue();
});
$('#queue-clear').onclick = async () => { await api('/api/jobs-clear', { method: 'POST' }); refreshJobs(); };

let logTimer = null;
async function openLog(id) {
  const dlg = $('#log-dialog');
  const load = async () => {
    try {
      const j = await api(`/api/jobs/${id}`);
      $('#log-title').textContent = j.title;
      $('#log-command').textContent = j.command;
      const pre = $('#log-body');
      const atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 20;
      pre.textContent = j.log.join('\n') || '(noch keine Ausgabe)';
      if (atBottom) pre.scrollTop = pre.scrollHeight;
      if (!['queued', 'running'].includes(j.status)) { clearInterval(logTimer); logTimer = null; }
    } catch (e) { toast(e.message, 'error'); }
  };
  await load();
  if (!dlg.open) dlg.showModal();
  $('#log-body').scrollTop = $('#log-body').scrollHeight;
  clearInterval(logTimer);
  logTimer = setInterval(load, 1500);
}
$('#log-close').onclick = () => $('#log-dialog').close();
$('#log-dialog').addEventListener('close', () => { clearInterval(logTimer); logTimer = null; });

/* ================================================================ Files */
// Tree view: state.children maps a folder path to its entries, state.expanded holds unfolded folders.
state.children = new Map();
state.expanded = new Set();
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const isInside = (p, folder) => folder === '' || p === folder || p.startsWith(`${folder}/`);

async function fetchDir(path) {
  return api(`/api/files?path=${encodeURIComponent(path)}`);
}

async function loadFiles(path = '') {
  try {
    const res = await fetchDir(path);
    state.filesPath = res.path;
    const parts = res.path ? res.path.split('/') : [];
    $('#files-crumbs').innerHTML = [`<a data-path="">Downloads</a>`,
      ...parts.map((p, i) => `<span>/</span><a data-path="${esc(parts.slice(0, i + 1).join('/'))}">${esc(p)}</a>`)].join('');
    $('#files-free').textContent = `${fmtSize(res.free)} frei von ${fmtSize(res.total)}`;
    const children = new Map([[res.path, res.entries]]);
    // reload every unfolded folder below the current one
    const open = [...state.expanded].filter((p) => p !== res.path && isInside(p, res.path));
    await Promise.all(open.map(async (p) => {
      try { children.set(p, (await fetchDir(p)).entries); } catch { state.expanded.delete(p); }
    }));
    state.children = children;
    renderFiles();
  } catch (e) { toast(e.message, 'error'); }
}

async function toggleDir(path) {
  if (state.expanded.has(path)) {
    state.expanded.delete(path);
    return renderFiles();
  }
  state.expanded.add(path);
  renderFiles();
  try {
    state.children.set(path, (await fetchDir(path)).entries);
  } catch (e) {
    state.expanded.delete(path);
    toast(e.message, 'error');
  }
  renderFiles();
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
state.fileSort = (() => {
  try { return JSON.parse(localStorage.getItem('file-sort')) || { key: 'name', dir: 'asc' }; } catch { return { key: 'name', dir: 'asc' }; }
})();

function sortEntries(entries) {
  const { key, dir } = state.fileSort;
  const sign = dir === 'asc' ? 1 : -1;
  return [...(entries || [])].sort((a, b) => {
    if (a.dir !== b.dir) return a.dir ? -1 : 1; // folders always on top
    let r = 0;
    if (key === 'size') r = (a.size ?? 0) - (b.size ?? 0);
    else if (key === 'mtime') r = a.mtime - b.mtime;
    if (r === 0) r = collator.compare(a.name, b.name) * (key === 'name' ? 1 : sign);
    return r * sign;
  });
}

function fileRow(e, depth) {
  const open = state.expanded.has(e.path);
  const indent = `style="padding-left:${depth * 22}px"`;
  const name = e.dir
    ? `<button class="twisty${open ? ' open' : ''}" data-toggle="${esc(e.path)}" title="${open ? 'Zuklappen' : 'Aufklappen'}">▸</button>
       <span class="ficon">📁</span><a class="dir" data-path="${esc(e.path)}" title="Ordner öffnen">${esc(e.name)}</a>`
    : `<span class="twisty-space"></span><span class="ficon">📄</span>
       <a href="/api/files/download?path=${encodeURIComponent(e.path)}&inline=1" target="_blank" draggable="false">${esc(e.name)}</a>`;
  return `
    <tr draggable="true" data-entry="${esc(e.path)}" data-isdir="${e.dir ? 1 : ''}">
      <td class="name"><div class="tree" ${indent}>${name}</div></td>
      <td class="num">${e.dir ? '' : fmtSize(e.size)}</td>
      <td class="num">${fmtDate(e.mtime)}</td>
      <td class="actions">${e.dir ? '' : `<a class="btn small" href="/api/files/download?path=${encodeURIComponent(e.path)}" draggable="false">Download</a>`}
        <button class="btn small" data-rename="${esc(e.path)}">Umbenennen</button>
        <button class="btn small danger" data-delete="${esc(e.path)}" data-dir="${e.dir ? 1 : ''}">Löschen</button></td>
    </tr>`;
}

function renderFiles() {
  const { key, dir } = state.fileSort;
  $$('table.files th[data-sort]').forEach((th) => {
    th.classList.toggle('sorted', th.dataset.sort === key);
    th.classList.toggle('asc', th.dataset.sort === key && dir === 'asc');
    th.classList.toggle('desc', th.dataset.sort === key && dir === 'desc');
  });
  const rows = [];
  const walk = (folder, depth) => {
    for (const e of sortEntries(state.children.get(folder))) {
      rows.push(fileRow(e, depth));
      if (!e.dir || !state.expanded.has(e.path)) continue;
      const sub = state.children.get(e.path);
      const pad = `style="padding-left:${(depth + 1) * 22 + 34}px"`;
      if (!sub) rows.push(`<tr class="tree-note"><td colspan="4"><div ${pad}>lädt …</div></td></tr>`);
      else if (!sub.length) rows.push(`<tr class="tree-note" data-drop-dir="${esc(e.path)}"><td colspan="4"><div ${pad}>leer</div></td></tr>`);
      else walk(e.path, depth + 1);
    }
  };
  walk(state.filesPath, 0);
  $('#files-body').innerHTML = rows.length ? rows.join('')
    : '<tr class="tree-note"><td colspan="4" class="muted">Ordner ist leer</td></tr>';
}

$$('table.files th[data-sort]').forEach((th) => th.addEventListener('click', () => {
  const key = th.dataset.sort;
  const cur = state.fileSort;
  // same column: flip direction; new column: names A→Z, size/date newest/largest first
  state.fileSort = cur.key === key
    ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' }
    : { key, dir: key === 'name' ? 'asc' : 'desc' };
  try { localStorage.setItem('file-sort', JSON.stringify(state.fileSort)); } catch {}
  renderFiles();
}));

$('#page-files').addEventListener('click', async (e) => {
  const toggle = e.target.closest('[data-toggle]');
  if (toggle) { e.preventDefault(); return toggleDir(toggle.dataset.toggle); }
  const nav = e.target.closest('[data-path]');
  if (nav) { e.preventDefault(); return loadFiles(nav.dataset.path); }
  const ren = e.target.closest('[data-rename]');
  if (ren) return renameEntry(ren.dataset.rename);
  const del = e.target.closest('[data-delete]');
  if (del) {
    const what = del.dataset.dir ? 'Ordner samt Inhalt' : 'Datei';
    if (!confirm(`${what} "${del.dataset.delete}" wirklich löschen?`)) return;
    try { await api(`/api/files?path=${encodeURIComponent(del.dataset.delete)}`, { method: 'DELETE' }); loadFiles(state.filesPath); }
    catch (err) { toast(err.message, 'error'); }
  }
});
$('#files-refresh').onclick = () => loadFiles(state.filesPath);
$('#files-mkdir').onclick = async () => {
  const name = prompt('Name des neuen Ordners:');
  if (!name || !name.trim()) return;
  try {
    await api('/api/files/mkdir', { method: 'POST', body: { parent: state.filesPath, name: name.trim() } });
    loadFiles(state.filesPath);
  } catch (err) { toast(err.message, 'error'); }
};

// Keep unfolded folders unfolded after a folder was moved or renamed.
function remapExpanded(oldPath, newPath) {
  for (const p of [...state.expanded]) {
    if (oldPath !== '' && isInside(p, oldPath)) {
      state.expanded.delete(p);
      state.expanded.add(newPath + p.slice(oldPath.length));
    }
  }
}

async function renameEntry(path) {
  const oldName = path.split('/').pop();
  const name = prompt('Neuer Name:', oldName);
  if (name == null || !name.trim() || name.trim() === oldName) return;
  try {
    const res = await api('/api/files/rename', { method: 'POST', body: { path, name: name.trim() } });
    remapExpanded(path, res.path);
    toast(`Umbenannt in „${res.path.split('/').pop()}“`, 'ok');
  } catch (err) { toast(err.message, 'error'); }
  loadFiles(state.filesPath);
}

/* ---------- drag & drop to move files and folders ---------- */
let dragging = null;
let dropEl = null;

function setDropTarget(el) {
  if (dropEl === el) return;
  dropEl?.classList.remove('drop-target');
  dropEl = el;
  dropEl?.classList.add('drop-target');
}

// Which folder would a drop at this element move into (or null if not a drop zone)?
function dropTargetFor(el) {
  const crumb = el.closest('#files-crumbs a[data-path]');
  if (crumb) return { el: crumb, dest: crumb.dataset.path };
  const row = el.closest('#files-body tr[data-entry]');
  if (row) {
    return row.dataset.isdir
      ? { el: row, dest: row.dataset.entry }
      : { el: row, dest: parentOf(row.dataset.entry) }; // file row: its folder
  }
  const empty = el.closest('#files-body tr[data-drop-dir]');
  if (empty) return { el: empty, dest: empty.dataset.dropDir };
  const card = el.closest('#files-card');
  if (card) return { el: card, dest: state.filesPath };
  return null;
}

const canDrop = (src, dest) => src != null && dest !== parentOf(src) && !(dest === src || dest.startsWith(`${src}/`));

$('#files-body').addEventListener('dragstart', (e) => {
  const row = e.target.closest('tr[data-entry]');
  if (!row) return;
  dragging = row.dataset.entry;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragging);
  requestAnimationFrame(() => row.classList.add('dragging'));
});
$('#files-body').addEventListener('dragend', () => {
  dragging = null;
  setDropTarget(null);
  $$('#files-body tr.dragging').forEach((r) => r.classList.remove('dragging'));
});
$('#page-files').addEventListener('dragover', (e) => {
  if (dragging == null) return;
  const t = dropTargetFor(e.target);
  if (!t || !canDrop(dragging, t.dest)) { setDropTarget(null); return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  setDropTarget(t.el);
});
$('#page-files').addEventListener('dragleave', (e) => {
  if (!e.relatedTarget || !$('#page-files').contains(e.relatedTarget)) setDropTarget(null);
});
$('#page-files').addEventListener('drop', async (e) => {
  if (dragging == null) return;
  e.preventDefault();
  const src = dragging;
  const t = dropTargetFor(e.target);
  setDropTarget(null);
  dragging = null;
  if (!t || !canDrop(src, t.dest)) return;
  try {
    const res = await api('/api/files/move', { method: 'POST', body: { src, dest_dir: t.dest } });
    remapExpanded(src, res.path);
    if (t.dest !== state.filesPath && isInside(t.dest, state.filesPath)) state.expanded.add(t.dest);
    toast(`„${src.split('/').pop()}“ verschoben nach ${t.dest ? `/${t.dest}` : 'Downloads'}`, 'ok');
  } catch (err) { toast(err.message, 'error'); }
  loadFiles(state.filesPath);
});

/* ================================================================ Settings */
function fillSettings(s) {
  for (const el of $$('#settings-form [name]')) {
    const v = el.name.split('.').reduce((o, k) => (o ?? {})[k], s);
    el.value = v ?? '';
  }
  // the old default /config/temp now means "automatic"
  if ($('[name=temp_path]').value === '/config/temp') $('[name=temp_path]').value = '';
  $('#temp-effective').textContent = s.temp_effective || '–';
}
$('#settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const s = structuredClone(state.settings);
  for (const el of $$('#settings-form [name]')) {
    const keys = el.name.split('.');
    let o = s; keys.slice(0, -1).forEach((k) => { o = o[k] ??= {}; });
    o[keys.at(-1)] = el.type === 'number' ? Number(el.value) : el.value;
  }
  try {
    state.settings = await api('/api/settings', { method: 'PUT', body: s });
    fillSettings(state.settings);
    toast('Einstellungen gespeichert', 'ok');
  } catch (err) { toast(err.message, 'error'); }
});
$('[data-toggle-pw]').onclick = () => { const i = $('[name=oauth]'); i.type = i.type === 'password' ? 'text' : 'password'; };
$('#cache-clear').onclick = () => busy($('#cache-clear'), async () => {
  const r = await api('/api/cache/clear', { method: 'POST' });
  toast(`Cache geleert (${r.removed} Einträge)`, 'ok');
});

/* ================================================================ Users */
const isAdmin = () => (state.me?.role ?? 'admin') === 'admin';
const ROLE_LABEL = { admin: 'Admin', user: 'Benutzer' };

async function loadUsers() {
  const me = state.me || {};
  $('#me-info').innerHTML = `Angemeldet als <strong>${esc(me.username)}</strong> · ${ROLE_LABEL[me.role] || me.role}`;
  $('#password-fields').hidden = !!me.builtin;
  $('#builtin-hint').hidden = !me.builtin;
  if (!isAdmin()) return;
  try {
    const users = await api('/api/users');
    $('#users-body').innerHTML = users.map((u) => {
      const self = u.username === me.username;
      const locked = u.builtin || self;
      return `<tr data-user="${esc(u.username)}">
        <td class="name"><strong>${esc(u.username)}</strong>${u.builtin ? ' <span class="muted small">(Unraid-Template)</span>' : ''}${self ? ' <span class="muted small">(du)</span>' : ''}</td>
        <td>${locked ? `<span class="role ${u.role}">${ROLE_LABEL[u.role]}</span>`
          : `<select data-act="role"><option value="user"${u.role === 'user' ? ' selected' : ''}>Benutzer</option><option value="admin"${u.role === 'admin' ? ' selected' : ''}>Admin</option></select>`}</td>
        <td>${u.disabled ? '<span class="status-off">Deaktiviert</span>' : 'Aktiv'}</td>
        <td class="num">${u.builtin ? '–' : (fmtDate(u.last_login) || 'noch nie')}</td>
        <td class="actions">${locked ? '' : `
          <button class="btn small" data-act="password">Passwort setzen</button>
          <button class="btn small" data-act="toggle">${u.disabled ? 'Aktivieren' : 'Deaktivieren'}</button>
          <button class="btn small danger" data-act="delete">Löschen</button>`}</td>
      </tr>`;
    }).join('');
  } catch (e) { toast(e.message, 'error'); }
}

$('#users-body').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]'); if (!btn) return;
  const name = btn.closest('tr').dataset.user;
  const path = `/api/users/${encodeURIComponent(name)}`;
  try {
    if (btn.dataset.act === 'password') {
      const pw = prompt(`Neues Passwort für ${name} (mind. 8 Zeichen):`);
      if (!pw) return;
      await api(path, { method: 'PATCH', body: { password: pw } });
      toast(`Passwort für ${name} geändert, alte Sitzungen abgemeldet`, 'ok');
    } else if (btn.dataset.act === 'toggle') {
      const disable = btn.textContent.trim() === 'Deaktivieren';
      await api(path, { method: 'PATCH', body: { disabled: disable } });
      toast(disable ? `${name} deaktiviert` : `${name} aktiviert`, 'ok');
    } else if (btn.dataset.act === 'delete') {
      if (!confirm(`Benutzer "${name}" wirklich löschen?`)) return;
      await api(path, { method: 'DELETE' });
      toast(`${name} gelöscht`, 'ok');
    }
  } catch (err) { toast(err.message, 'error'); }
  loadUsers();
});
$('#users-body').addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-act="role"]'); if (!sel) return;
  const name = sel.closest('tr').dataset.user;
  try {
    await api(`/api/users/${encodeURIComponent(name)}`, { method: 'PATCH', body: { role: sel.value } });
    toast(`${name} ist jetzt ${ROLE_LABEL[sel.value]}`, 'ok');
  } catch (err) { toast(err.message, 'error'); }
  loadUsers();
});
$('#user-create').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await api('/api/users', { method: 'POST', body: { username: f.username.value.trim(), password: f.password.value, role: f.role.value } });
    toast(`Benutzer ${f.username.value.trim()} angelegt`, 'ok');
    f.reset();
    loadUsers();
  } catch (err) { toast(err.message, 'error'); }
});
$('#password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.new.value !== f.repeat.value) return toast('Die neuen Passwörter stimmen nicht überein', 'error');
  try {
    await api('/api/me/password', { method: 'POST', body: { current: f.current.value, new: f.new.value } });
    toast('Passwort geändert. Andere Sitzungen wurden abgemeldet.', 'ok');
    f.reset();
  } catch (err) { toast(err.message, 'error'); }
});

$('#logout').onclick = async () => {
  try { await fetch('/api/logout', { method: 'POST' }); } finally { location.href = '/login.html'; }
};

/* ================================================================ init */
(async function init() {
  try {
    const [settings, version, me] = await Promise.all([api('/api/settings'), api('/api/version'), api('/api/me')]);
    state.settings = settings;
    state.me = me;
    document.body.classList.toggle('is-admin', me.role === 'admin');
    document.body.classList.toggle('auth-on', !!me.auth_enabled);
    if (me.auth_enabled) {
      $('#whoami').hidden = false;
      $('#whoami').textContent = `Angemeldet als ${me.username}${me.role === 'admin' ? ' (Admin)' : ''}`;
    }
    $('#cli-version').textContent = `${version.cli} · build ${version.build}`;
    $('#logout').hidden = !version.auth;
    $('#auth-warning').hidden = !!version.auth;
    fillSettings(settings);
    let renderSaved = null;
    try { renderSaved = JSON.parse(localStorage.getItem('render-form')); } catch {}
    const rd = settings.render_defaults;
    fillCodecs();
    applyCodec();
    loadRenderState(renderSaved || (rd && Object.keys(rd.options || {}).length ? rd : null) || { ext: '.mp4', codec: 'h264', options: {} });
  } catch (e) { toast(`Backend nicht erreichbar: ${e.message}`, 'error'); }
  showPage();
  loadFonts();
  refreshJobs();
  setInterval(refreshJobs, 1500);
})();
