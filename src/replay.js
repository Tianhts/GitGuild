import { AGENT_BY_ID, LEGACY_DESKS } from './agents.js';

const STATUSES = new Set(['WORKING', 'SUCCESS', 'ERROR']);
const PRIORITIES = new Set(['security', 'tests', 'complexity', 'ci', 'stack', 'maintenance']);
const PATH_STATUSES = new Set(['existing', 'create', 'not_applicable']);
const RAW_SECRET = /(?:\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b|-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----)/;
const noop = () => {};

function validatePayload(payload, index, { agent, status, legacy } = {}) {
  const invalid = (field) => { throw new Error(`Event ${index + 1}: payload.${field} tidak valid.`); };
  const stringLists = [
    'benchmark_skills', 'detected_in_code', 'missing_market_skills', 'detected_dependencies',
    'detected_skills', 'strengths', 'observed_gaps', 'rule_based_strengths', 'rule_based_gaps',
    'warnings', 'acceptance_criteria', 'stack',
  ];
  for (const field of stringLists) {
    if (payload[field] != null && (!Array.isArray(payload[field]) || payload[field].some(value => typeof value !== 'string'))) invalid(field);
  }
  for (const field of ['repo_name', 'primary_language', 'snapshot_date', 'snapshot_kind', 'source', 'generation_mode', 'actionable_mission', 'ai_explanation', 'fallback_reason', 'scan_scope', 'license', 'filename', 'title', 'markdown', 'priority']) {
    if (payload[field] != null && typeof payload[field] !== 'string') invalid(field);
  }
  for (const field of ['has_tests', 'has_ci', 'is_illustrative', 'has_gitignore', 'history_scanned', 'tracked_files_only', 'scanned', 'gitignore_effectiveness_verified', 'license_verified', 'findings_truncated']) {
    if (payload[field] != null && typeof payload[field] !== 'boolean') invalid(field);
  }
  const numericFields = [
    'avg_ccn', 'p90_ccn', 'max_ccn', 'total_nloc', 'nloc', 'total_functions', 'functions_analyzed',
    'total_files_analyzed', 'files_analyzed', 'high_complexity_funcs', 'high_ccn_count', 'sample_size',
    'scanned_files', 'skipped_files', 'total_findings',
  ];
  for (const field of numericFields) {
    if (payload[field] != null && (!Number.isFinite(payload[field]) || payload[field] < 0)) invalid(field);
  }
  if (agent?.id === 'security_sentry' && payload.findings_count != null
      && (!Number.isSafeInteger(payload.findings_count) || payload.findings_count < 0)) invalid('findings_count');
  if (payload.priority != null && !PRIORITIES.has(payload.priority)) invalid('priority');
  if (payload.findings != null) {
    if (!Array.isArray(payload.findings)) invalid('findings');
    for (const finding of payload.findings) {
      if (!finding || typeof finding !== 'object' || Array.isArray(finding)) invalid('findings');
      for (const field of ['type', 'file', 'masked']) if (typeof finding[field] !== 'string' || !finding[field]) invalid(`findings.${field}`);
      if (finding.masked !== '[REDACTED]') invalid('findings.masked');
      if (!Number.isInteger(finding.line) || finding.line < 1) invalid('findings.line');
      if (finding.severity != null && !['high', 'review'].includes(finding.severity)) invalid('findings.severity');
      if (finding.file.startsWith('/') || finding.file.startsWith('\\') || finding.file.includes(':') || finding.file.split(/[\\/]/).includes('..') || /[\x00-\x1f]/.test(finding.file)) invalid('findings.file');
    }
  }
  if (payload.steps != null) {
    if (!Array.isArray(payload.steps)) invalid('steps');
    for (const step of payload.steps) {
      if (!step || typeof step !== 'object' || Array.isArray(step)) invalid('steps');
      for (const field of ['title', 'instructions']) if (typeof step[field] !== 'string' || !step[field].trim()) invalid(`steps.${field}`);
      if (!PATH_STATUSES.has(step.path_status)) invalid('steps.path_status');
      if (step.path_status === 'not_applicable') {
        // Python serializes manual actions as null; accept old empty-string demos too.
        if (step.path !== null && step.path !== '') invalid('steps.path');
      } else {
        if (typeof step.path !== 'string' || !step.path.trim()) invalid('steps.path');
        if (step.path.startsWith('/') || step.path.startsWith('\\') || step.path.includes(':') || step.path.split(/[\\/]/).includes('..') || /[\x00-\x1f]/.test(step.path)) invalid('steps.path');
      }
    }
  }
  if (!legacy && agent?.id === 'mission_architect' && status === 'SUCCESS') {
    if (payload.filename !== 'MISSION_CHALLENGE.md') invalid('filename');
    for (const field of ['title', 'markdown']) if (typeof payload[field] !== 'string' || !payload[field].trim()) invalid(field);
    if (!PRIORITIES.has(payload.priority)) invalid('priority');
    if (!Array.isArray(payload.steps) || payload.steps.length === 0) invalid('steps');
    if (!Array.isArray(payload.acceptance_criteria) || payload.acceptance_criteria.length === 0 || payload.acceptance_criteria.some(value => typeof value !== 'string' || !value.trim())) invalid('acceptance_criteria');
  }
  if (payload.skill_demand != null) {
    const demand = payload.skill_demand;
    if (typeof demand !== 'object') invalid('skill_demand');
    const rows = Array.isArray(demand) ? demand : Object.values(demand);
    for (const row of rows) {
      // Older replay files may use { Redis: 45 } instead of a row array.
      if (!Array.isArray(demand) && Number.isFinite(row) && row >= 0 && row <= 100) continue;
      if (!row || typeof row !== 'object' || Array.isArray(row)) invalid('skill_demand');
      for (const field of ['skill', 'name']) if (row[field] != null && typeof row[field] !== 'string') invalid(`skill_demand.${field}`);
      for (const field of ['percentage', 'percent', 'count']) {
        if (row[field] != null && (!Number.isFinite(row[field]) || row[field] < 0 || (field !== 'count' && row[field] > 100))) invalid(`skill_demand.${field}`);
      }
    }
  }
}

/** Validate one event without depending on the scene or the browser DOM. */
export function normalizeEvent(input, index = 0) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error(`Event ${index + 1}: event harus berupa objek.`);
  }
  const version = String(input.schema_version ?? '1.0');
  if (!['1', '1.0', '2', '2.0'].includes(version)) throw new Error(`Event ${index + 1}: schema_version belum didukung.`);
  const legacy = ['1', '1.0'].includes(version);
  const sourceDesk = input.desk_id == null ? null : Number(input.desk_id);
  if (sourceDesk != null && (!Number.isInteger(sourceDesk) || sourceDesk < 1 || sourceDesk > (legacy ? 3 : 5))) {
    throw new Error(`Event ${index + 1}: desk_id tidak valid.`);
  }
  if (legacy && sourceDesk == null) throw new Error(`Event ${index + 1}: desk_id legacy diperlukan.`);
  const identity = input.agent_id ?? (legacy ? LEGACY_DESKS[sourceDesk] : undefined);
  const agent = typeof identity === 'string' ? AGENT_BY_ID[identity] : undefined;
  if (!agent || (legacy && identity !== LEGACY_DESKS[sourceDesk])) throw new Error(`Event ${index + 1}: agent_id tidak sesuai kontrak.`);
  if (!STATUSES.has(input.status)) throw new Error(`Event ${index + 1}: status tidak dikenali.`);
  if (typeof input.bubble_text !== 'string') throw new Error(`Event ${index + 1}: bubble_text harus berupa teks.`);
  if (input.payload != null && (typeof input.payload !== 'object' || Array.isArray(input.payload))) {
    throw new Error(`Event ${index + 1}: payload harus berupa objek.`);
  }
  if (input.stage != null && input.stage !== agent.stage) throw new Error(`Event ${index + 1}: stage tidak sesuai agent_id.`);
  for (const field of ['run_id', 'repo']) {
    if (input[field] != null && (typeof input[field] !== 'string' || !input[field].trim())) throw new Error(`Event ${index + 1}: ${field} tidak valid.`);
  }
  const payload = input.payload ?? {};
  validatePayload(payload, index, { agent, status: input.status, legacy });
  if (RAW_SECRET.test(JSON.stringify(input))) throw new Error(`Event ${index + 1}: pola credential mentah ditemukan. Redaksi nilai sebelum mengimpor replay.`);
  const duration = input.duration_ms ?? (input.status === 'WORKING' ? 2600 : 1800);
  if (!Number.isFinite(duration) || duration < 0) throw new Error(`Event ${index + 1}: duration_ms tidak valid.`);
  const eventId = input.event_id ?? `event-${index + 1}`;
  if (typeof eventId !== 'string' || !eventId.trim()) throw new Error(`Event ${index + 1}: event_id tidak valid.`);
  return {
    ...input,
    event_id: eventId,
    schema_version: '2.0',
    ...(legacy ? { source_schema_version: version, source_desk_id: sourceDesk } : {}),
    run_id: String(input.run_id ?? 'legacy-run'),
    repo: String(input.repo ?? input.payload?.repo_name ?? 'unknown/repository'),
    agent_id: agent.id,
    desk_id: agent.deskId,
    stage: agent.stage,
    duration_ms: Math.min(8000, Math.max(600, duration)),
    payload: agent.id === 'security_sentry' && payload.total_findings == null && payload.findings_count != null
      ? { ...payload, total_findings: payload.findings_count }
      : payload,
  };
}

export function validateEvents(events) {
  if (!Array.isArray(events) || events.length === 0) throw new Error('Berkas replay tidak berisi event.');
  if (events.length > 5000) throw new Error('Replay dibatasi maksimal 5.000 event.');
  const ids = new Set();
  const normalized = events.map((event, index) => {
    const normalized = normalizeEvent(event, index);
    if (ids.has(normalized.event_id)) throw new Error(`Event ${index + 1}: event_id duplikat.`);
    ids.add(normalized.event_id);
    return normalized;
  });
  const runIds = new Set(events.map(event => event.run_id).filter(value => value != null));
  const repos = new Set(events.map(event => event.repo ?? event.payload?.repo_name).filter(value => value != null));
  if (runIds.size > 1) throw new Error('Replay memuat run_id berbeda; pilih satu run saja.');
  if (repos.size > 1) throw new Error('Replay memuat repo berbeda; pilih satu repositori saja.');
  // Missing metadata in older files inherits the available identity for that run.
  const runId = runIds.values().next().value ?? 'legacy-run';
  const repo = repos.values().next().value ?? 'unknown/repository';
  return normalized.map((event, index) => ({
    ...event,
    run_id: events[index].run_id ?? runId,
    repo: events[index].repo ?? events[index].payload?.repo_name ?? repo,
  }));
}

export function parseEvents(text) {
  if (typeof text !== 'string' || text.length > 10 * 1024 * 1024) {
    throw new Error('Berkas replay harus berupa JSONL, maksimal 10 MB.');
  }
  const events = text.replace(/^\uFEFF/, '').split(/\r?\n/).flatMap((line, index) => {
    if (!line.trim()) return [];
    try { return [JSON.parse(line)]; }
    catch { throw new Error(`JSON tidak valid pada baris ${index + 1}.`); }
  });
  return validateEvents(events);
}

export const parseEventsJsonl = parseEvents;

/** A file-independent playback clock. A future WebSocket adapter can call load(). */
export class ReplayEngine {
  constructor({ onEvent = noop, onStateChange = noop, onProgress = noop, onError = noop } = {}) {
    this.onEvent = onEvent;
    this.onStateChange = onStateChange;
    this.onProgress = onProgress;
    this.onError = onError;
    this.events = [];
    this.currentStep = 0;
    this.speed = 1;
    this.status = 'empty';
    this._remaining = 0;
    this._startedAt = null;
    this._timer = null;
    this._progressTimer = null;
    this._request = null;
    this._loadId = 0;
    this._disposed = false;
  }

  get state() {
    const durationMs = this.events.reduce((total, event) => total + event.duration_ms, 0);
    const appliedDuration = this.events.slice(0, this.currentStep).reduce((total, event) => total + event.duration_ms, 0);
    const remaining = this._liveRemaining();
    const elapsedMs = this.status === 'complete' ? durationMs : Math.max(0, appliedDuration - remaining);
    return {
      status: this.status,
      currentStep: this.currentStep,
      totalEvents: this.events.length,
      speed: this.speed,
      durationMs,
      elapsedMs,
      progress: durationMs ? Math.min(1, elapsedMs / durationMs) : 0,
      repo: this.events[0]?.repo ?? null,
      runId: this.events[0]?.run_id ?? null,
    };
  }

  async loadEvents(url, { autoPlay = false } = {}) {
    if (this._disposed) return null;
    const id = ++this._loadId;
    this._request?.abort();
    const request = new AbortController();
    this._request = request;
    this._clearTimers();
    this.events = [];
    this.currentStep = 0;
    this._remaining = 0;
    this.status = 'empty';
    this._notify({ reset: true, loading: true });
    try {
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error(`Tidak dapat memuat replay (HTTP ${response.status}).`);
      const contentLength = Number(response.headers?.get('content-length'));
      if (contentLength > 10 * 1024 * 1024) throw new Error('Berkas replay melebihi batas 10 MB.');
      const text = await response.text();
      if (id !== this._loadId || this._disposed) return null;
      const events = parseEvents(text);
      this._request = null;
      return this._setEvents(events, autoPlay);
    } catch (error) {
      if (id !== this._loadId || request.signal.aborted || this._disposed) return null;
      this._request = null;
      this.status = 'error';
      this.onError(error);
      this._notify();
      return null;
    }
  }

  load(events, { autoPlay = false } = {}) {
    if (this._disposed) return null;
    const normalized = validateEvents(events);
    ++this._loadId;
    this._request?.abort();
    this._request = null;
    return this._setEvents(normalized, autoPlay);
  }

  _setEvents(events, autoPlay) {
    this._clearTimers();
    this.events = events;
    this.currentStep = 0;
    this._remaining = 0;
    this.status = 'ready';
    this._notify({ reset: true });
    if (autoPlay) this.play();
    return this.events;
  }

  play() {
    if (this._disposed || !this.events.length || this.status === 'playing' || this.status === 'error') return;
    if (this.status === 'complete') {
      this.restart({ autoPlay: true });
      return;
    }
    this.status = 'playing';
    if (this._remaining <= 0) this._advance();
    else this._schedule();
    this._notify();
  }

  pause() {
    if (this.status !== 'playing') return;
    this._remaining = this._liveRemaining();
    this._clearTimers();
    this.status = 'paused';
    this._notify();
  }

  restart({ autoPlay = true } = {}) {
    if (this._disposed || !this.events.length) return;
    this._clearTimers();
    this.currentStep = 0;
    this._remaining = 0;
    this.status = 'ready';
    this._notify({ reset: true });
    if (autoPlay) this.play();
  }

  /** Seek to an applied-event count and rebuild the view using ordinary callbacks. */
  seek(count) {
    if (this._disposed || !this.events.length || !Number.isFinite(count)) return;
    const target = Math.min(this.events.length, Math.max(0, Math.round(count)));
    const wasPlaying = this.status === 'playing';
    this._clearTimers();
    this.currentStep = 0;
    this._remaining = 0;
    this.status = 'paused';
    this._notify({ reset: true, reconstruct: true });
    for (let index = 0; index < target; index++) {
      this.currentStep = index + 1;
      this.onEvent(this.events[index], index, { reconstruct: true });
    }
    if (target === this.events.length) this.status = 'complete';
    else if (target === 0) this.status = 'ready';
    else this._remaining = this.events[target - 1].duration_ms;
    this._notify();
    if (wasPlaying && this.status !== 'complete') this.play();
  }

  setSpeed(speed) {
    if (this._disposed) return;
    const value = Number(speed);
    if (!Number.isFinite(value) || value < 0.25 || value > 4) throw new Error('Kecepatan replay harus antara 0,25× dan 4×.');
    if (this.status === 'playing') this._remaining = this._liveRemaining();
    this._clearTimers();
    this.speed = value;
    if (this.status === 'playing') this._schedule();
    this._notify();
  }

  _advance() {
    this._clearTimers();
    if (this.currentStep >= this.events.length) {
      this._remaining = 0;
      this.status = 'complete';
      this._notify();
      return;
    }
    const index = this.currentStep++;
    const event = this.events[index];
    this._remaining = event.duration_ms;
    this.onEvent(event, index, { reconstruct: false });
    // A callback may pause, seek, or dispose the engine.
    if (this.status === 'playing' && !this._disposed) this._schedule();
    this._notify();
  }

  _schedule() {
    this._clearTimers();
    this._startedAt = Date.now();
    this._timer = setTimeout(() => {
      this._remaining = 0;
      this._advance();
    }, this._remaining / this.speed);
    this._progressTimer = setInterval(() => this.onProgress(this.state), 80);
  }

  _liveRemaining() {
    if (this.status !== 'playing' || this._startedAt === null) return this._remaining;
    return Math.max(0, this._remaining - Math.max(0, Date.now() - this._startedAt) * this.speed);
  }

  _clearTimers() {
    clearTimeout(this._timer);
    clearInterval(this._progressTimer);
    this._timer = null;
    this._progressTimer = null;
    this._startedAt = null;
  }

  _notify(extra = {}) {
    this.onStateChange({ ...this.state, ...extra });
    this.onProgress(this.state);
  }

  dispose() {
    this._disposed = true;
    ++this._loadId;
    this._request?.abort();
    this._request = null;
    this._clearTimers();
    this.onEvent = this.onStateChange = this.onProgress = this.onError = noop;
  }
}
