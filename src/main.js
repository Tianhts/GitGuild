import './base.css';
import './style.css';
import './workspace.css';
import { createScene } from './scene.js';
import { buildDesks } from './desks.js';
import { ReplayEngine, parseEventsJsonl } from './replay.js';
import { icon } from './icons.js';
import { layout } from './layout.js';
import { AGENTS, getAgent } from './agents.js';

const $ = (selector) => document.querySelector(selector);
const base = import.meta.env.BASE_URL;
document.getElementById('app').innerHTML = layout;

const build = __DEVRADAR_BUILD__;
if (build) {
  const buildLink = $('#deployment-build');
  buildLink.href = `https://github.com/${build.repository}/commit/${build.sha}`;
  buildLink.textContent = `Build ${build.sha.slice(0, 7)}`;
  buildLink.title = `Commit ${build.sha}`;
  buildLink.hidden = false;
}

let office = null;
let desks = {};
let animationId;
let lastTime = 0;
let elapsed = 0;
let latestState = { status: 'empty', currentStep: 0, totalEvents: 0, speed: 1 };
let metrics = null;
let market = null;
let report = null;
let security = null;
let mission = null;
let currentRepo = '';
let sourceFile = '';
const localReplays = new Map();
let loading = false;
let toastTimer;
let quality = 'auto';
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 4500);
}
function text(selector, value) { $(selector).textContent = value; }
function number(value) { return value != null && Number.isFinite(Number(value)) ? new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(Number(value)) : '—'; }
function setEvidence(selector, found) {
  const node = $(selector);
  if (typeof found !== 'boolean') {
    node.textContent = 'Tidak tersedia';
    node.className = '';
    return;
  }
  node.textContent = found ? 'Terdeteksi' : 'Belum ditemukan';
  node.className = found ? 'evidence-found' : 'evidence-missing';
}
function resetResults() {
  metrics = market = report = security = mission = null;
  text('#playback-stage', 'Menunggu event');
  ['ccn', 'nloc', 'p90', 'max', 'high'].forEach((key) => text(`#metric-${key}`, '—'));
  text('#metric-files', 'NLOC dianalisis');
  text('#metric-functions', 'kompleksitas fungsi');
  text('#profile-state', 'Menunggu audit');
  text('#evidence-tests', 'Menunggu');
  text('#evidence-ci', 'Menunggu');
  $('#evidence-tests').className = '';
  $('#evidence-ci').className = '';
  text('#market-sample', 'SNAPSHOT');
  text('#snapshot-description', 'Permintaan teknologi dari snapshot lokal.');
  $('#market-bars').replaceChildren();
  const empty = document.createElement('p');
  empty.className = 'market-empty';
  empty.textContent = 'Menunggu pencocokan snapshot';
  $('#market-bars').append(empty);
  text('#market-footnote', 'Persentase adalah kecocokan kata kunci, bukan ukuran seluruh pasar kerja.');
  text('#mission-text', 'Tim merangkum bukti repositori menjadi satu misi. Temuan credential mendapat prioritas pertama.');
  text('#mission-mode', 'RULES FIRST');
  updateMissionAi();
  text('#mission-status', 'Menunggu analisis');
  $('#mission-findings').replaceChildren();
  $('#event-log').replaceChildren();
  text('#log-count', '0');
  $('#export-report').disabled = true;
  $('#download-mission').disabled = true;
  $('#copy-mission').disabled = true;
  $('#blueprint-content').hidden = true;
  $('#blueprint-empty').hidden = false;
  text('#blueprint-priority', 'MENUNGGU ARCHITECT');
  $('#blueprint-priority').dataset.priority = '';
  $('#blueprint-steps').replaceChildren();
  $('#blueprint-acceptance').replaceChildren();
  $('#security-banner').hidden = true;
  text('#security-state', 'Menunggu');
  $('#security-panel').classList.remove('has-findings');
  text('#security-count', '—');
  text('#security-scope', 'Pemindaian belum dilakukan');
  text('#security-gitignore', '—');
  text('#security-license', '—');
  text('#security-summary-text', 'Sentry mencari pola credential yang dikenal pada file saat ini.');
  text('#security-history', 'Riwayat Git belum dipindai. Keberadaan .gitignore tidak membuktikan semua file sensitif diabaikan.');
  $('#security-findings').replaceChildren();
  for (const agent of AGENTS) {
    const card = $(`#agent-${agent.id}`);
    card.classList.remove('working', 'success', 'error', 'selected');
    const included = !replay.events.length || replay.events.some((event) => event.agent_id === agent.id);
    card.querySelector('.agent-status span').textContent = included ? 'Siap' : 'Tidak direkam';
    text(`#agent-detail-${agent.id}`, included ? 'Menunggu giliran' : 'Tidak tersedia pada replay ini');
    desks[agent.deskId]?.setStatus?.('IDLE');
  }
  if (replay.events.length && !replay.events.some((event) => event.agent_id === 'security_sentry')) {
    text('#security-state', 'Tidak direkam');
    text('#security-summary-text', 'Replay lama ini belum memuat pemeriksaan Security Sentry.');
  }
}
function applyMetrics(payload) {
  metrics = payload;
  text('#profile-state', 'Audit selesai');
  text('#metric-ccn', number(payload.avg_ccn));
  text('#metric-nloc', number(payload.total_nloc ?? payload.nloc));
  text('#metric-functions', `${number(payload.total_functions ?? payload.functions_analyzed ?? 0)} fungsi dianalisis`);
  text('#metric-files', `${number(payload.total_files_analyzed ?? payload.files_analyzed ?? 0)} file sumber`);
  text('#metric-p90', number(payload.p90_ccn));
  text('#metric-max', number(payload.max_ccn));
  text('#metric-high', number(payload.high_complexity_funcs ?? payload.high_ccn_count));
  setEvidence('#evidence-tests', payload.has_tests);
  setEvidence('#evidence-ci', payload.has_ci);
  text('#repo-language', payload.primary_language || 'Repository');
  text('#agent-detail-profiler', `${number(payload.total_files_analyzed ?? payload.files_analyzed ?? 0)} file · CCN ${number(payload.avg_ccn)}`);
}
function applySecurity(payload, illustrative = false) {
  security = payload;
  const findings = payload.findings || [];
  const findingCount = payload.total_findings ?? findings.length;
  const scanned = payload.scanned !== false;
  const hasFindings = scanned && findingCount > 0;
  text('#security-state', !scanned ? 'Tidak dipindai' : hasFindings ? 'Perlu ditinjau' : 'Pola tidak ditemukan');
  text('#security-count', scanned ? String(findingCount) : '—');
  text('#security-scope', `${number(payload.scanned_files)} file · ${illustrative ? 'data ilustratif' : payload.tracked_files_only ? 'file terlacak saat ini' : 'file saat ini'}`);
  text('#security-gitignore', payload.has_gitignore == null ? 'Tidak tercatat' : payload.has_gitignore ? 'Ditemukan' : 'Belum ditemukan');
  text('#security-license', payload.license || 'Belum teridentifikasi');
  let summary = 'Tidak ditemukan pola secret yang dikenal pada file dalam cakupan pemindaian.';
  if (!scanned) summary = 'Pemindaian belum dilakukan untuk sumber ini.';
  else if (findings.length) summary = 'Ada pola atau file sensitif yang perlu diperiksa. Nilai credential tidak disertakan.';
  else if (hasFindings) summary = 'Replay ini hanya mencatat jumlah temuan.';
  text('#security-summary-text', summary);
  text('#security-history', `Riwayat Git ${payload.history_scanned ? 'dipindai oleh sumber replay' : 'belum dipindai'}. .gitignore dan lisensi hanya diperiksa dari bukti file.${payload.warnings?.length ? ` ${payload.warnings.join(' ')}` : ''}`);
  $('#security-panel').classList.toggle('has-findings', hasFindings);
  $('#security-banner').hidden = !hasFindings;
  text('#security-banner-title', `${findingCount} temuan keamanan perlu ditinjau${illustrative ? ' · contoh ilustratif' : ''}`);
  const list = $('#security-findings');
  list.replaceChildren();
  for (const finding of findings.slice(0, 8)) {
    const item = document.createElement('li');
    const type = document.createElement('strong');
    type.textContent = finding.type.replaceAll('_', ' ');
    const location = document.createElement('span');
    location.textContent = `${finding.file}${finding.line ? `:${finding.line}` : ''}`;
    const masked = document.createElement('code');
    masked.textContent = '[REDACTED]';
    item.append(type, location, masked);
    list.append(item);
  }
  text('#agent-detail-security_sentry', `${findingCount} temuan · riwayat ${payload.history_scanned ? 'dipindai' : 'belum dipindai'}`);
}
function applyMarket(payload) {
  market = payload;
  const date = payload.snapshot_date || 'tanpa tanggal';
  const illustrative = payload.snapshot_kind === 'illustrative' || payload.is_illustrative || String(payload.source || '').toLowerCase().includes('illustrat');
  text('#market-sample', `${payload.sample_size ?? 0} SAMPEL`);
  text('#snapshot-description', `${illustrative ? 'Data ilustratif' : 'Snapshot lokal'} · ${date}`);
  text('#market-footnote', illustrative ? 'Persentase dihitung dari contoh lowongan sintetis.' : 'Persentase dihitung dari kecocokan kata kunci dalam snapshot lokal.');
  const bars = $('#market-bars');
  bars.replaceChildren();
  const demands = payload.skill_demand || [];
  const rows = Array.isArray(demands) ? demands : Object.entries(demands).map(([skill, value]) => ({ skill, ...(typeof value === 'object' ? value : { percentage: value }) }));
  for (const demand of rows.slice(0, 4)) {
    const row = document.createElement('div');
    row.className = 'market-row';
    const line = document.createElement('div');
    line.className = 'market-row-label';
    const label = document.createElement('span');
    label.textContent = demand.skill || demand.name || 'Teknologi';
    const value = document.createElement('b');
    const percentage = Math.min(100, Math.max(0, Number(demand.percentage ?? demand.percent ?? 0) || 0));
    value.textContent = `${number(percentage)}%`;
    line.append(label, value);
    const track = document.createElement('div');
    track.className = 'market-track';
    const fill = document.createElement('span');
    fill.style.width = `${percentage}%`;
    track.append(fill);
    row.append(line, track);
    bars.append(row);
  }
  if (!rows.length) {
    const note = document.createElement('p');
    note.className = 'market-empty';
    note.textContent = (payload.benchmark_skills || []).slice(0, 4).join(' · ') || 'Snapshot tidak memuat sinyal yang cocok.';
    bars.append(note);
  }
  text('#agent-detail-market_hunter', `${payload.sample_size ?? 0} sampel · ${(payload.benchmark_skills || []).length} sinyal`);
}
function updateMissionAi(payload = {}) {
  const explanation = payload.generation_mode === 'gemini' ? payload.ai_explanation?.trim() : '';
  $('#mission-ai').hidden = !explanation;
  text('#mission-ai-text', explanation || '');

  const fallback = explanation ? '' : payload.fallback_reason?.replace(/\s+/g, ' ').trim().slice(0, 240);
  $('#mission-ai-status').hidden = !fallback;
  text('#mission-ai-status', fallback || '');
  return Boolean(explanation);
}

function applyReport(payload) {
  report = payload;
  text('#mission-text', payload.actionable_mission || 'Tinjau bukti repositori untuk memilih langkah berikutnya.');
  const hasGeminiSummary = updateMissionAi(payload);
  text('#mission-mode', hasGeminiSummary ? 'GEMINI' : payload.generation_mode === 'cache' ? 'CACHE' : 'TEMPLATE');
  text('#mission-status', 'Misi siap dikerjakan');
  const findings = $('#mission-findings');
  findings.replaceChildren();
  const strength = (payload.strengths || payload.rule_based_strengths || [])[0];
  const gap = (payload.observed_gaps || payload.rule_based_gaps || [])[0];
  for (const [value, kind] of [[strength, 'strength'], [gap, 'gap']]) {
    if (!value) continue;
    const node = document.createElement('div');
    node.className = `finding ${kind}`;
    const marker = document.createElement('span');
    marker.textContent = kind === 'strength' ? '✓' : '↗';
    const description = document.createElement('p');
    description.textContent = value;
    node.append(marker, description);
    findings.append(node);
  }
  text('#agent-detail-gap_analyst', `Prioritas ${priorityLabel(payload.priority)}`);
  $('#export-report').disabled = false;
}
function priorityLabel(priority) {
  return { security: 'Keamanan', tests: 'Pengujian', complexity: 'Kompleksitas', ci: 'Otomasi CI', stack: 'Evaluasi stack', maintenance: 'Pemeliharaan' }[priority] || 'Berbasis bukti';
}
function applyBlueprint(payload) {
  mission = payload;
  $('#blueprint-content').hidden = false;
  $('#blueprint-empty').hidden = true;
  text('#blueprint-title', payload.title);
  text('#blueprint-priority', priorityLabel(payload.priority).toUpperCase());
  $('#blueprint-priority').dataset.priority = payload.priority;
  const steps = $('#blueprint-steps');
  steps.replaceChildren();
  for (const step of payload.steps) {
    const item = document.createElement('li');
    const title = document.createElement('h3');
    title.textContent = step.title;
    const description = document.createElement('p');
    description.textContent = step.instructions;
    item.append(title, description);
    if (step.path) {
      const path = document.createElement('div');
      path.className = 'blueprint-path';
      const status = document.createElement('span');
      status.textContent = { existing: 'Sudah ada', create: 'Buat baru', not_applicable: 'Tanpa perubahan file' }[step.path_status];
      status.dataset.status = step.path_status;
      const value = document.createElement('code');
      value.textContent = step.path;
      path.append(status, value);
      item.append(path);
    }
    steps.append(item);
  }
  const acceptance = $('#blueprint-acceptance');
  acceptance.replaceChildren();
  for (const criterion of payload.acceptance_criteria) {
    const item = document.createElement('li');
    item.textContent = criterion;
    acceptance.append(item);
  }
  $('#download-mission').disabled = false;
  $('#copy-mission').disabled = false;
  $('#export-report').disabled = false;
  text('#mission-status', 'Blueprint siap diunduh');
  text('#agent-detail-mission_architect', `${payload.steps.length} langkah · file .md siap`);
}
function appendLog(event, index) {
  const row = document.createElement('div');
  row.className = `log-row ${event.status.toLowerCase()}`;
  const sequence = document.createElement('span');
  sequence.className = 'log-index';
  sequence.textContent = String(index + 1).padStart(2, '0');
  const dot = document.createElement('i');
  dot.className = `log-dot desk-${event.desk_id}`;
  const name = document.createElement('strong');
  name.textContent = getAgent(event.agent_id)?.shortName || event.agent_id;
  const message = document.createElement('span');
  message.className = 'log-message';
  message.textContent = event.bubble_text;
  const status = document.createElement('span');
  status.className = 'log-status';
  status.textContent = { SUCCESS: 'Selesai', WORKING: 'Bekerja', ERROR: 'Gagal' }[event.status];
  row.append(sequence, dot, name, message, status);
  $('#event-log').prepend(row);
  text('#log-count', String(index + 1));
}
const replay = new ReplayEngine({
  onEvent(event, index, options = {}) {
    currentRepo = event.repo || currentRepo;
    const agent = getAgent(event.agent_id);
    const deskId = agent?.deskId;
    const card = $(`#agent-${event.agent_id}`);
    if (card) {
      card.classList.remove('working', 'success', 'error');
      card.classList.add(event.status.toLowerCase());
      card.querySelector('.agent-status span').textContent = { WORKING: 'Bekerja', SUCCESS: 'Selesai', ERROR: 'Gagal' }[event.status];
    }
    desks[deskId]?.setStatus?.(event.status);
    desks[deskId]?.updateDisplay?.({ status: event.status, payload: event.payload });
    if (desks[deskId]?.bubbleDiv) desks[deskId].bubbleDiv.textContent = event.bubble_text;
    if (!options.reconstruct && $('#follow-camera').checked && !reduceMotion) office?.focusDesk?.(deskId);
    text('#playback-stage', `${agent?.shortName || event.agent_id} · ${event.status === 'SUCCESS' ? 'Selesai' : event.status === 'ERROR' ? 'Gagal' : 'Bekerja'}`);
    if (event.status === 'SUCCESS') {
      if (event.agent_id === 'profiler') applyMetrics(event.payload);
      if (event.agent_id === 'security_sentry') applySecurity(event.payload, Boolean(event.demo || event.data_kind === 'illustrative' || event.payload.demo));
      if (event.agent_id === 'market_hunter') applyMarket(event.payload);
      if (event.agent_id === 'gap_analyst') applyReport(event.payload);
      if (event.agent_id === 'mission_architect') applyBlueprint(event.payload);
    }
    if (event.status === 'ERROR') {
      text(`#agent-detail-${event.agent_id}`, 'Lihat detail pada activity log');
      text('#mission-text', event.bubble_text);
      text('#mission-status', 'Pipeline berhenti dengan error');
      toast(event.bubble_text);
    }
    appendLog(event, index);
  },
  onStateChange(state) {
    latestState = state;
    if (state.reset) resetResults();
    const playing = state.status === 'playing';
    $('#play-pause').innerHTML = icon(playing ? 'pause' : 'play', 16);
    $('#play-pause').setAttribute('aria-label', playing ? 'Jeda replay' : 'Putar replay');
    const playLabel = $('#repo-select').value.startsWith('demo/') ? 'Jalankan demo' : 'Putar hasil';
    $('#start-demo').innerHTML = `${icon(playing ? 'pause' : 'play', 17)}<span>${playing ? 'Jeda replay' : state.status === 'complete' ? 'Putar lagi' : playLabel}</span>`;
    const labels = { ready: 'Siap diputar', playing: 'Replay berjalan', paused: 'Replay dijeda', complete: 'Replay selesai', error: 'Gagal memuat', empty: 'Menyiapkan replay' };
    text('#scene-status', labels[state.status] || 'Siap diputar');
    $('.replay-indicator').classList.toggle('is-playing', playing);
    const progress = $('#event-progress');
    progress.max = state.totalEvents || 1;
    progress.value = state.currentStep || 0;
    progress.disabled = !state.totalEvents || loading;
    progress.style.setProperty('--progress', `${state.totalEvents ? state.currentStep / state.totalEvents * 100 : 0}%`);
    text('#event-count', `${String(state.currentStep || 0).padStart(2, '0')} / ${String(state.totalEvents || 0).padStart(2, '0')}`);
    text('#speed', `${state.speed || 1}×`);
  },
  onError(error) { toast(`Replay tidak dapat dimuat: ${error.message}`); },
});

try {
  office = createScene($('#scene-container'));
  desks = buildDesks(office.scene);
  function animate(time) {
    const delta = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 0;
    lastTime = time;
    elapsed += delta;
    if (!document.hidden) {
      office.update?.(delta, elapsed);
      Object.values(desks).forEach((desk) => desk.update?.(reduceMotion ? 0 : elapsed));
      office.renderer.render(office.scene, office.camera);
      office.labelRenderer.render(office.scene, office.camera);
    }
    animationId = requestAnimationFrame(animate);
  }
  animationId = requestAnimationFrame(animate);
} catch (error) {
  $('#scene-fallback').hidden = false;
  $('#scene-container').hidden = true;
  console.warn('DevRadar: WebGL unavailable.', error);
}
function setQuality(value) {
  quality = value;
  office?.setQuality?.(value);
  $('#quality-select').value = value;
  text('#quality-toggle', { auto: 'HD', high: 'HD+', low: 'ECO' }[value]);
  $('#quality-toggle').setAttribute('aria-label', `Kualitas render: ${{ auto: 'Otomatis', high: 'HD', low: 'Hemat daya' }[value]}`);
  toast(`Kualitas render: ${{ auto: 'otomatis', high: 'HD', low: 'hemat daya' }[value]}`);
}
function sourceLabel(source, events) {
  if (source === 'audit') return 'AUDIT LOKAL';
  const demo = source.startsWith('demo/') || events?.some(event =>
    event.demo === true || event.data_kind === 'illustrative' || event.repo?.startsWith('demo/'),
  );
  if (demo) return 'DATA ILUSTRATIF';
  return source === 'imported' ? 'FILE LOKAL' : 'PIPELINE LOKAL';
}
async function loadSelected(autoPlay = true) {
  loading = true;
  $('#repo-select').disabled = true;
  replay.pause();
  resetResults();
  const selectedSource = $('#repo-select').value;
  const local = localReplays.get(selectedSource);
  sourceFile = local?.name || selectedSource;
  const languages = { 'demo/python-api.jsonl': 'Python', 'demo/typescript-service.jsonl': 'TypeScript', 'demo/go-service.jsonl': 'Go' };
  text('#repo-language', languages[sourceFile] || 'Repository');
  text('#source-label', sourceLabel(selectedSource));
  try {
    const events = local
      ? replay.load(local.events, { autoPlay })
      : await replay.loadEvents(`${base}${selectedSource}`, { autoPlay });
    if ($('#repo-select').value === selectedSource) {
      currentRepo = events?.[0]?.repo || '';
      text('#source-label', sourceLabel(selectedSource, events));
    }
  } finally {
    loading = false;
    $('#repo-select').disabled = false;
    $('#event-progress').disabled = !latestState.totalEvents;
  }
}
function togglePlay() {
  if (loading) return;
  if (latestState.status === 'playing') replay.pause();
  else if (latestState.status === 'complete') replay.restart();
  else if (['empty', 'error'].includes(latestState.status)) loadSelected();
  else replay.play();
}
$('#play-pause').addEventListener('click', togglePlay);
$('#start-demo').addEventListener('click', togglePlay);
$('#restart').addEventListener('click', () => { if (!loading) replay.restart({ autoPlay: true }); });
$('#repo-select').addEventListener('change', () => loadSelected(true));
$('#event-progress').addEventListener('input', (event) => {
  // pause() notifies the view synchronously and updates the range's value.
  const targetStep = Number(event.target.value);
  replay.pause();
  replay.seek(targetStep);
});
$('#speed').addEventListener('click', () => { const speeds = [0.5, 1, 1.5, 2]; replay.setSpeed(speeds[(speeds.indexOf(latestState.speed) + 1) % speeds.length]); });
$('#reset-camera').addEventListener('click', () => office?.resetView?.());
$('#show-security').addEventListener('click', () => $('#security-panel').scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'center' }));
$('#quality-toggle').addEventListener('click', () => { const values = ['auto', 'high', 'low']; setQuality(values[(values.indexOf(quality) + 1) % 3]); });
$('#quality-select').addEventListener('change', (event) => setQuality(event.target.value));
$('#fullscreen').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if ($('#scene-shell').requestFullscreen) await $('#scene-shell').requestFullscreen();
    else toast('Layar penuh belum didukung browser ini.');
  } catch { toast('Browser tidak mengizinkan mode layar penuh.'); }
});
for (const button of document.querySelectorAll('[data-desk]')) button.addEventListener('click', () => {
  document.querySelectorAll('.agent-card').forEach((card) => card.classList.remove('selected'));
  button.classList.add('selected');
  office?.focusDesk?.(Number(button.dataset.desk));
});
$('#nav-office').addEventListener('click', () => { window.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' }); office?.resetView?.(); });
$('#nav-activity').addEventListener('click', () => $('#activity-panel').scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'center' }));
for (const button of document.querySelectorAll('[data-dialog]')) button.addEventListener('click', () => {
  $('#theme-select').value = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  document.getElementById(button.dataset.dialog).showModal();
});
$('#theme-select').addEventListener('change', (event) => {
  document.documentElement.dataset.theme = event.target.value;
  try { localStorage.setItem('devradar-theme', event.target.value); } catch { /* Theme still works without storage. */ }
});
for (const button of document.querySelectorAll('.close-dialog')) button.addEventListener('click', () => button.closest('dialog').close());
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
});
$('#export-report').addEventListener('click', () => {
  const output = { schema_version: '2.0', exported_at: new Date().toISOString(), repo: currentRepo, source: sourceFile.startsWith('demo/') ? 'illustrative demo' : 'local replay', data_kind: market?.snapshot_kind || 'unknown', metrics, security, market, report, mission };
  const url = URL.createObjectURL(new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `devradar-${(currentRepo || 'report').replace(/[^a-z0-9_-]/gi, '-')}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Laporan JSON berhasil diunduh.');
});
function downloadMission() {
  if (!mission?.markdown) return;
  const url = URL.createObjectURL(new Blob([mission.markdown], { type: 'text/markdown;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'MISSION_CHALLENGE.md';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('#download-mission').addEventListener('click', () => { downloadMission(); toast('MISSION_CHALLENGE.md diunduh.'); });
$('#copy-mission').addEventListener('click', async () => {
  if (!mission?.markdown) return;
  try { await navigator.clipboard.writeText(mission.markdown); toast('Blueprint berhasil disalin.'); }
  catch { downloadMission(); toast('Akses clipboard tidak tersedia. Blueprint diunduh sebagai file .md.'); }
});
function loadLocalReplay(source, events, name, { autoPlay = false } = {}) {
  const select = $('#repo-select');
  let option = select.querySelector(`option[value="${source}"]`);
  if (!option) {
    option = document.createElement('option');
    option.value = source;
    select.append(option);
  }
  localReplays.set(source, { events, name });
  sourceFile = name;
  currentRepo = events[0]?.repo || name;
  option.textContent = currentRepo;
  select.value = source;
  text('#source-label', sourceLabel(source, events));
  text('#repo-language', source === 'audit' ? 'Repository' : 'Impor');
  replay.load(events, { autoPlay });
}
$('#import-trigger').addEventListener('click', () => { if (!loading) $('#import-file').click(); });
$('#import-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw new Error('Batas ukuran replay adalah 1 MB.');
    const events = parseEventsJsonl(await file.text());
    loadLocalReplay('imported', events, file.name);
    toast('Replay dimuat. Klik putar untuk mulai.');
  } catch (error) { toast(`Impor gagal: ${error.message}`); }
  event.target.value = '';
});

const auditEndpoint = `${base}api/audit`;
const auditDialog = $('#audit-dialog');
const auditForm = $('#audit-form');
const auditStatus = $('#audit-status');
const auditFields = $('#audit-fields');
const auditRepository = $('#audit-repository');
const auditTarget = $('#audit-target');
const auditUseAi = $('#audit-use-ai');
const auditFallback = $('#audit-import-fallback');
let auditRequest = null;

function setAuditStatus(message, error = false) {
  auditStatus.dataset.error = String(error);
  auditStatus.hidden = !message;
  auditStatus.textContent = message;
}

$('#audit-entry').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (auditDialog.open) return;
  const request = new AbortController();
  auditRequest = request;
  auditForm.reset();
  auditForm.hidden = true;
  auditFallback.hidden = true;
  auditTarget.textContent = auditRepository.value.trim();
  setAuditStatus('Memeriksa layanan audit lokal…');
  auditDialog.showModal();
  try {
    const response = await fetch(auditEndpoint, { cache: 'no-store', signal: request.signal });
    const availability = await response.json();
    if (!response.ok || availability?.available !== true) {
      throw new Error('Layanan audit lokal tidak tersedia.');
    }
    if (request.signal.aborted) return;
    const aiAvailable = availability.aiAvailable === true;
    text('#audit-mode', aiAvailable ? 'Gemini tersedia' : 'Aturan audit');
    $('#audit-ai-option').hidden = !aiAvailable;
    $('#audit-ai-help').hidden = !aiAvailable;
    auditUseAi.disabled = !aiAvailable;
    auditForm.hidden = false;
    setAuditStatus('');
    $('#audit-confirm').focus();
  } catch {
    if (request.signal.aborted) return;
    setAuditStatus('Untuk menjalankan audit, buka GitGuild lewat npm.cmd run dev di komputer Anda. Anda juga bisa mengimpor events.jsonl.', true);
    auditFallback.hidden = false;
  } finally {
    if (auditRequest === request) auditRequest = null;
  }
});

auditDialog.addEventListener('close', () => {
  if (auditDialog.open) return;
  auditRequest?.abort();
  auditRequest = null;
  auditFields.disabled = false;
  auditForm.removeAttribute('aria-busy');
});

auditFallback.addEventListener('click', () => {
  auditDialog.close();
  $('#import-trigger').click();
});

auditForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (auditRequest || !$('#audit-confirm').checked) return;
  const body = { repository: auditTarget.textContent };
  if (!auditUseAi.disabled && auditUseAi.checked) body.useAi = true;
  const request = new AbortController();
  auditRequest = request;
  auditFields.disabled = true;
  auditForm.setAttribute('aria-busy', 'true');
  setAuditStatus('Mengunduh snapshot dari GitHub dan menganalisisnya…');
  try {
    const response = await fetch(auditEndpoint, {
      method: 'POST',
      headers: { 'X-GitGuild-Audit': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: request.signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || typeof result?.eventsJsonl !== 'string') {
      throw new Error(typeof result?.error === 'string' ? result.error : 'Layanan audit tidak mengirim hasil replay.');
    }
    if (request.signal.aborted) return;
    const events = parseEventsJsonl(result.eventsJsonl);
    loadLocalReplay('audit', events, 'events.jsonl', { autoPlay: !reduceMotion });
    auditForm.reset();
    auditDialog.close();
    toast(reduceMotion ? 'Audit selesai. Klik putar untuk melihat hasil.' : 'Audit selesai. Replay diputar.');
  } catch (error) {
    if (!request.signal.aborted) setAuditStatus(`Audit gagal. ${error.message}`, true);
  } finally {
    if (auditRequest === request) {
      auditRequest = null;
      auditFields.disabled = false;
      auditForm.removeAttribute('aria-busy');
    }
  }
});

function dispose() {
  auditRequest?.abort();
  replay.dispose();
  cancelAnimationFrame(animationId);
  clearTimeout(toastTimer);
  office?.dispose?.();
}
window.addEventListener('pagehide', dispose, { once: true });
if (import.meta.hot) import.meta.hot.dispose(dispose);
loadSelected(!reduceMotion);
