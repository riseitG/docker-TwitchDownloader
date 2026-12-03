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
    throw new Error(trServer('Not logged in'));
  }
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try { const j = await r.json(); msg = typeof j.detail === 'string' ? trServer(j.detail) : JSON.stringify(j.detail); } catch {}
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
const locale = () => (LANG === 'de' ? 'de-DE' : 'en-GB');
const fmtDate = (v) => v ? new Date(typeof v === 'number' ? v * 1000 : v).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '';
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
      throw new Error(t('common.invalidTime', { v }));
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
        <dt>${t('info.channel')}</dt><dd>${esc(info.channel)}</dd>
        <dt>${t('info.date')}</dt><dd>${fmtDate(info.created)}</dd>
        <dt>${t('info.length')}</dt><dd>${fmtDuration(info.length)}</dd>
        ${info.game ? `<dt>${t('info.game')}</dt><dd>${esc(info.game)}</dd>` : ''}
        <dt>${t('info.views')}</dt><dd>${Number(info.views || 0).toLocaleString(locale())}</dd>
        <dt>ID</dt><dd>${esc(info.id)}</dd>
      </dl>
    </div>`;
}
const metaOf = (info) => ({ title: info.title, channel: info.channel, thumbnail: info.thumbnail });

function fillQualities(select, qualities) {
  select.innerHTML = qualities.length
    ? qualities.map((q) => `<option value="${esc(q.value)}">${esc(q.value === 'audio' ? t('quality.audio') : q.label)}</option>`).join('')
    : `<option value="">${t('common.bestAvailable')}</option>`;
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
    if (!info.qualities.length) toast(t('vod.noQualities'));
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
  toast(t('common.added'), 'ok');
});

async function bulkQueue(kind) {
  const urls = $(`#${kind}-bulk-urls`).value.split(/\s+/).filter(Boolean);
  if (!urls.length) throw new Error(t('bulk.noUrls'));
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
  toast(t('bulk.added', { n: res.created.length }), 'ok');
  res.errors.forEach((e) => toast(`${e.url}: ${trServer(e.error)}`, 'error'));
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
  toast(t('common.added'), 'ok');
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
  toast(t('common.added'), 'ok');
});

/* ================================================================ chat files (update + render) */
async function loadChatFiles() {
  try {
    const files = await api('/api/chatfiles');
    for (const sel of $$('.chatfile-select')) {
      const cur = sel.value;
      sel.innerHTML = files.length
        ? files.map((f) => `<option value="${esc(f.path)}">${esc(f.path)} · ${fmtSize(f.size)}</option>`).join('')
        : `<option value="">${t('common.noChatFiles')}</option>`;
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
      toast(t('common.uploaded'), 'ok');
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
  if (!input) throw new Error(t('common.pickChat'));
  await queueJob({
    verb: 'chatupdate', input, filename: $('#update-filename').value, ext: $('#update-format').value,
    options: collect($('#update-form')), meta: { title: input.split('/').pop() },
  });
  toast(t('common.added'), 'ok');
});

/* ================================================================ Chat render */
const CODECS = {
  '.mp4': { h264: ['H.264', '-c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'], h265: ['H.265 / HEVC', '-c:v libx265 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'] },
  '.mkv': { h264: ['H.264', '-c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'], h265: ['H.265 / HEVC', '-c:v libx265 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'], vp9: ['VP9 (+alpha)', '-c:v libvpx-vp9 -crf 18 -b:v 2M -pix_fmt yuva420p "{save_path}"'] },
  '.webm': { vp9: ['VP9 (+alpha)', '-c:v libvpx-vp9 -crf 18 -b:v 2M -pix_fmt yuva420p "{save_path}"'], vp8: ['VP8 (+alpha)', '-c:v libvpx -crf 18 -b:v 2M -pix_fmt yuva420p -auto-alt-ref 0 "{save_path}"'] },
  '.mov': { prores: ['ProRes 4444 (+alpha)', '-c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le "{save_path}"'], rle: ['QuickTime RLE (+alpha)', '-c:v qtrle -pix_fmt argb "{save_path}"'], h264: ['H.264', '-c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p "{save_path}"'] },
};
const SCALES = ['emote', 'badge', 'emoji', 'avatar', 'username', 'vertical', 'side-padding', 'section-height',
  'word-space', 'emote-space', 'highlight-stroke', 'highlight-indent'];
$('#scale-fields').innerHTML = SCALES
  .map((k) => `<label><span data-i18n="scale.${k}"></span><input type="number" step="0.05" min="0.1" value="1" data-opt="scale-${k}"></label>`).join('');
applyI18n($('#scale-fields'));

function fillCodecs(selected) {
  const container = $('#render-container').value;
  const codecs = CODECS[container];
  $('#render-codec').innerHTML = Object.entries(codecs)
    .map(([k, [label]]) => `<option value="${k}">${label.replace('+alpha', t('render.transparency'))}</option>`).join('');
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
$$('#render-form [data-opt$="-color"]').forEach((field) => field.addEventListener('change', syncColorPickers));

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
  toast(t('render.savedDefault'), 'ok');
});
$('#render-reset').onclick = () => {
  if (!confirm(t('render.confirmReset'))) return;
  // the HTML holds the factory defaults: store an empty state and reload
  localStorage.setItem('render-form', JSON.stringify({ ext: '.mp4', codec: 'h264', options: {} }));
  location.reload();
};
$('#render-queue').onclick = () => busy($('#render-queue'), async () => {
  const input = $('#render-input').value;
  if (!input) throw new Error(t('common.pickChat'));
  const s = renderState();
  await queueJob({ verb: 'chatrender', input, filename: $('#render-filename').value, ext: s.ext, options: s.options, meta: { title: input.split('/').pop() } });
  toast(t('render.added'), 'ok');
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
  const statusLabel = t(`status.${j.status}`);
  const typeLabel = t(`type.${j.verb}`);
  const text = trServer(j.status_text || '');
  const status = j.status === 'running' ? `${pct != null ? pct + '% · ' : ''}${text}` : (text || statusLabel);
  const dl = j.status === 'done' && j.output_rel
    ? `<a class="btn small" href="/api/files/download?path=${encodeURIComponent(j.output_rel)}">${t('common.download')}</a>` : '';
  const actions = [
    dl,
    ['queued', 'running'].includes(j.status) ? `<button class="btn small danger" data-act="cancel">${t('queue.cancel')}</button>` : '',
    ['failed', 'cancelled', 'done'].includes(j.status) ? `<button class="btn small" data-act="retry">${t('queue.retry')}</button>` : '',
    `<button class="btn small" data-act="log">${t('queue.log')}</button>`,
    !['queued', 'running'].includes(j.status) ? `<button class="btn small danger" data-act="remove" title="${t('queue.removeTitle')}">✕</button>` : '',
  ].join('');
  const file = (j.output || '').split('/').pop();
  return `
    <div class="thumb" style="${j.thumbnail ? `background-image:url('${esc(j.thumbnail)}')` : ''}">${j.thumbnail ? '' : esc(typeLabel)}</div>
    <div style="min-width:0">
      <div class="job-title">${esc(j.title)}</div>
      <div class="job-sub"><span class="tag">${esc(typeLabel)}</span>${j.channel ? esc(j.channel) + ' · ' : ''}${esc(file)}${j.created_by && state.me?.auth_enabled ? ' · ' + esc(t('queue.by', { name: j.created_by })) : ''}</div>
      <div class="progress"><div style="width:${j.status === 'done' ? 100 : pct ?? 0}%"></div></div>
      <div class="job-status">${esc(statusLabel)} · ${esc(status)}</div>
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
    if (btn.dataset.act === 'retry') { await api(`/api/jobs/${id}/retry`, { method: 'POST' }); toast(t('queue.requeued'), 'ok'); }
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
      pre.textContent = j.log.join('\n') || t('queue.noOutput');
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
    state.filesFree = res;
    $('#files-free').textContent = t('files.free', { free: fmtSize(res.free), total: fmtSize(res.total) });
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

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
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
    ? `<button class="twisty${open ? ' open' : ''}" data-toggle="${esc(e.path)}" title="${t(open ? 'files.fold' : 'files.unfold')}">▸</button>
       <span class="ficon">📁</span><a class="dir" data-path="${esc(e.path)}" title="${t('files.open')}">${esc(e.name)}</a>`
    : `<span class="twisty-space"></span><span class="ficon">📄</span>
       <a href="/api/files/download?path=${encodeURIComponent(e.path)}&inline=1" target="_blank" draggable="false">${esc(e.name)}</a>`;
  return `
    <tr draggable="true" data-entry="${esc(e.path)}" data-isdir="${e.dir ? 1 : ''}">
      <td class="name"><div class="tree" ${indent}>${name}</div></td>
      <td class="num">${e.dir ? '' : fmtSize(e.size)}</td>
      <td class="num">${fmtDate(e.mtime)}</td>
      <td class="actions">${e.dir ? '' : `<a class="btn small" href="/api/files/download?path=${encodeURIComponent(e.path)}" draggable="false">${t('common.download')}</a>`}
        <button class="btn small" data-rename="${esc(e.path)}">${t('common.rename')}</button>
        <button class="btn small danger" data-delete="${esc(e.path)}" data-dir="${e.dir ? 1 : ''}">${t('common.delete')}</button></td>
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
      if (!sub) rows.push(`<tr class="tree-note"><td colspan="4"><div ${pad}>${t('files.loading')}</div></td></tr>`);
      else if (!sub.length) rows.push(`<tr class="tree-note" data-drop-dir="${esc(e.path)}"><td colspan="4"><div ${pad}>${t('files.emptyShort')}</div></td></tr>`);
      else walk(e.path, depth + 1);
    }
  };
  walk(state.filesPath, 0);
  $('#files-body').innerHTML = rows.length ? rows.join('')
    : `<tr class="tree-note"><td colspan="4" class="muted">${t('files.empty')}</td></tr>`;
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
    if (!confirm(t(del.dataset.dir ? 'files.confirmDeleteDir' : 'files.confirmDeleteFile', { name: del.dataset.delete }))) return;
    try { await api(`/api/files?path=${encodeURIComponent(del.dataset.delete)}`, { method: 'DELETE' }); loadFiles(state.filesPath); }
    catch (err) { toast(err.message, 'error'); }
  }
});
$('#files-refresh').onclick = () => loadFiles(state.filesPath);
$('#files-mkdir').onclick = async () => {
  const name = prompt(t('files.newFolderPrompt'));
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
  const name = prompt(t('files.renamePrompt'), oldName);
  if (name == null || !name.trim() || name.trim() === oldName) return;
  try {
    const res = await api('/api/files/rename', { method: 'POST', body: { path, name: name.trim() } });
    remapExpanded(path, res.path);
    toast(t('files.renamed', { name: res.path.split('/').pop() }), 'ok');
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
  const target = dropTargetFor(e.target);
  if (!target || !canDrop(dragging, target.dest)) { setDropTarget(null); return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  setDropTarget(target.el);
});
$('#page-files').addEventListener('dragleave', (e) => {
  if (!e.relatedTarget || !$('#page-files').contains(e.relatedTarget)) setDropTarget(null);
});
$('#page-files').addEventListener('drop', async (e) => {
  if (dragging == null) return;
  e.preventDefault();
  const src = dragging;
  const target = dropTargetFor(e.target);
  setDropTarget(null);
  dragging = null;
  if (!target || !canDrop(src, target.dest)) return;
  try {
    const res = await api('/api/files/move', { method: 'POST', body: { src, dest_dir: target.dest } });
    remapExpanded(src, res.path);
    if (target.dest !== state.filesPath && isInside(target.dest, state.filesPath)) state.expanded.add(target.dest);
    toast(t('files.moved', { name: src.split('/').pop(), dest: target.dest ? `/${target.dest}` : 'Downloads' }), 'ok');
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
    toast(t('settings.saved'), 'ok');
  } catch (err) { toast(err.message, 'error'); }
});
$('[data-toggle-pw]').onclick = () => { const i = $('[name=oauth]'); i.type = i.type === 'password' ? 'text' : 'password'; };
$('#cache-clear').onclick = () => busy($('#cache-clear'), async () => {
  const r = await api('/api/cache/clear', { method: 'POST' });
  toast(t('settings.cacheCleared', { n: r.removed }), 'ok');
});

/* ================================================================ Users */
const isAdmin = () => (state.me?.role ?? 'admin') === 'admin';
const roleLabel = (role) => t(`role.${role}`);

async function loadUsers() {
  const me = state.me || {};
  $('#me-info').innerHTML = t('users.me', { name: esc(me.username), role: esc(roleLabel(me.role)) });
  $('#password-fields').hidden = !!me.builtin;
  $('#builtin-hint').hidden = !me.builtin;
  if (!isAdmin()) return;
  try {
    const users = await api('/api/users');
    $('#users-body').innerHTML = users.map((u) => {
      const self = u.username === me.username;
      const locked = u.builtin || self;
      return `<tr data-user="${esc(u.username)}">
        <td class="name"><strong>${esc(u.username)}</strong>${u.builtin ? ` <span class="muted small">${t('users.fromTemplate')}</span>` : ''}${self ? ` <span class="muted small">${t('users.you')}</span>` : ''}</td>
        <td>${locked ? `<span class="role ${u.role}">${roleLabel(u.role)}</span>`
          : `<select data-act="role"><option value="user"${u.role === 'user' ? ' selected' : ''}>${roleLabel('user')}</option><option value="admin"${u.role === 'admin' ? ' selected' : ''}>${roleLabel('admin')}</option></select>`}</td>
        <td>${u.disabled ? `<span class="status-off">${t('users.disabled')}</span>` : t('users.active')}</td>
        <td class="num">${u.builtin ? '–' : (fmtDate(u.last_login) || t('users.never'))}</td>
        <td class="actions">${locked ? '' : `
          <button class="btn small" data-act="password">${t('users.setPassword')}</button>
          <button class="btn small" data-act="toggle" data-disable="${u.disabled ? '' : 1}">${t(u.disabled ? 'users.enable' : 'users.disable')}</button>
          <button class="btn small danger" data-act="delete">${t('common.delete')}</button>`}</td>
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
      const pw = prompt(t('users.pwPrompt', { name }));
      if (!pw) return;
      await api(path, { method: 'PATCH', body: { password: pw } });
      toast(t('users.pwChanged', { name }), 'ok');
    } else if (btn.dataset.act === 'toggle') {
      const disable = !!btn.dataset.disable;
      await api(path, { method: 'PATCH', body: { disabled: disable } });
      toast(t(disable ? 'users.disabledMsg' : 'users.enabledMsg', { name }), 'ok');
    } else if (btn.dataset.act === 'delete') {
      if (!confirm(t('users.confirmDelete', { name }))) return;
      await api(path, { method: 'DELETE' });
      toast(t('users.deleted', { name }), 'ok');
    }
  } catch (err) { toast(err.message, 'error'); }
  loadUsers();
});
$('#users-body').addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-act="role"]'); if (!sel) return;
  const name = sel.closest('tr').dataset.user;
  try {
    await api(`/api/users/${encodeURIComponent(name)}`, { method: 'PATCH', body: { role: sel.value } });
    toast(t('users.roleChanged', { name, role: roleLabel(sel.value) }), 'ok');
  } catch (err) { toast(err.message, 'error'); }
  loadUsers();
});
$('#user-create').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await api('/api/users', { method: 'POST', body: { username: f.username.value.trim(), password: f.password.value, role: f.role.value } });
    toast(t('users.created', { name: f.username.value.trim() }), 'ok');
    f.reset();
    loadUsers();
  } catch (err) { toast(err.message, 'error'); }
});
$('#password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.new.value !== f.repeat.value) return toast(t('users.mismatch'), 'error');
  try {
    await api('/api/me/password', { method: 'POST', body: { current: f.current.value, new: f.new.value } });
    toast(t('users.ownChanged'), 'ok');
    f.reset();
  } catch (err) { toast(err.message, 'error'); }
});

$('#logout').onclick = async () => {
  try { await fetch('/api/logout', { method: 'POST' }); } finally { location.href = '/login.html'; }
};

/* ================================================================ language */
function renderWhoami() {
  const me = state.me;
  if (!me?.auth_enabled) return;
  $('#whoami').hidden = false;
  $('#whoami').textContent = t(me.role === 'admin' ? 'auth.whoami.admin' : 'auth.whoami', { name: me.username });
}

function refillQualities(select, info) {
  if (!info) return;
  const current = select.value;
  fillQualities(select, info.qualities);
  select.value = current;
}

// Static texts are switched by applyI18n(); everything built in JS is rebuilt here.
document.addEventListener('langchange', () => {
  renderWhoami();
  for (const [key, info] of [['vod', vod.info], ['clip', clip.info], ['chat', chat.info]]) {
    if (info) $(`#${key}-info`).innerHTML = infoCard(info);
  }
  refillQualities($('#vod-quality'), vod.info);
  refillQualities($('#clip-quality'), clip.info);
  fillCodecs($('#render-codec').value);
  $$('.chatfile-select option[value=""]').forEach((o) => { o.textContent = t('common.noChatFiles'); });
  jobEls.forEach((entry) => { entry.html = ''; });
  renderQueue();
  if (state.filesFree) {
    $('#files-free').textContent = t('files.free', { free: fmtSize(state.filesFree.free), total: fmtSize(state.filesFree.total) });
  }
  if (state.children.size) renderFiles();
  if ($('#page-users').classList.contains('active')) loadUsers();
});

/* ================================================================ init */
(async function init() {
  applyI18n();
  try {
    const [settings, version, me] = await Promise.all([api('/api/settings'), api('/api/version'), api('/api/me')]);
    state.settings = settings;
    state.me = me;
    document.body.classList.toggle('is-admin', me.role === 'admin');
    document.body.classList.toggle('auth-on', !!me.auth_enabled);
    if (me.auth_enabled) {
      $('#whoami').hidden = false;
      renderWhoami();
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
  } catch (e) { toast(t('common.backend', { msg: e.message }), 'error'); }
  showPage();
  loadFonts();
  refreshJobs();
  setInterval(refreshJobs, 1500);
})();
