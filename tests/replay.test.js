import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ReplayEngine, normalizeEvent, parseEventsJsonl, validateEvents } from '../src/replay.js';
import { AGENTS, AGENT_BY_ID } from '../src/agents.js';

const event = (id, extra = {}) => ({
  event_id: `evt-${id}`, schema_version: '1.0', run_id: 'test-run', repo: 'demo/test',
  desk_id: 1, agent_id: 'profiler', stage: 'STATIC_AUDIT', status: 'WORKING',
  bubble_text: `Event ${id}`, payload: {}, duration_ms: 600, ...extra,
});

test('JSONL parser accepts BOM, CRLF, blank lines, and legacy defaults', () => {
  const legacy = { desk_id: 2, status: 'SUCCESS', bubble_text: 'Selesai' };
  const result = parseEventsJsonl(`\uFEFF${JSON.stringify(legacy)}\r\n\r\n`);
  assert.equal(result.length, 1);
  assert.equal(result[0].stage, 'MARKET_MATCH');
  assert.equal(result[0].agent_id, 'market_hunter');
  assert.equal(result[0].desk_id, 3);
  assert.equal(result[0].source_desk_id, 2);
  assert.equal(result[0].source_schema_version, '1.0');
  assert.equal(result[0].schema_version, '2.0');
  assert.equal(result[0].duration_ms, 1800);
  assert.equal(result[0].run_id, 'legacy-run');
});

test('invalid events identify malformed input before playback', () => {
  assert.throws(() => parseEventsJsonl('{}\n{broken'), /baris 2/);
  assert.throws(() => parseEventsJsonl('  \n'), /tidak berisi event/);
  assert.throws(() => normalizeEvent(event(1, { status: 'UNKNOWN' })), /status/);
  assert.throws(() => normalizeEvent(event(1, { desk_id: 4 })), /desk_id/);
  assert.throws(() => normalizeEvent(event(1, { payload: [] })), /payload/);
  assert.throws(() => normalizeEvent(event(1, { duration_ms: '1000' })), /duration_ms/);
  assert.throws(() => normalizeEvent(event(1, { schema_version: '99' })), /schema_version/);
  assert.throws(() => validateEvents([event(1), event(1)]), /duplikat/);
  assert.equal(normalizeEvent(event(1, { duration_ms: 1 })).duration_ms, 600);
  assert.equal(normalizeEvent(event(1, { duration_ms: 900000 })).duration_ms, 8000);
});

test('desk identity and one-run metadata are checked before a replay is loaded', () => {
  assert.throws(() => normalizeEvent(event(1, { agent_id: 'gap_analyst' })), /agent_id/);
  assert.throws(() => normalizeEvent(event(1, { stage: 'MARKET_MATCH' })), /stage/);
  assert.throws(() => normalizeEvent(event(1, { repo: {} })), /repo/);
  assert.throws(() => validateEvents([event(1), event(2, { run_id: 'other-run' })]), /run_id berbeda/);
  assert.throws(() => validateEvents([event(1), event(2, { repo: 'demo/other' })]), /repo berbeda/);
  const legacy = { desk_id: 1, status: 'SUCCESS', bubble_text: 'Legacy', payload: { repo_name: 'demo/legacy' } };
  const result = validateEvents([
    { ...legacy, event_id: 'legacy-1' },
    { desk_id: 2, status: 'SUCCESS', bubble_text: 'Legacy market', event_id: 'legacy-2', payload: {} },
  ]);
  assert.ok(result.every(value => value.repo === 'demo/legacy' && value.run_id === 'legacy-run'));
});

test('v2 stable agent identities survive desk changes and legacy migration is idempotent', () => {
  assert.equal(AGENTS.length, 5);
  assert.deepEqual(AGENTS.map(agent => agent.deskId), [1, 2, 3, 4, 5]);
  assert.equal(AGENT_BY_ID.security_sentry.stage, 'SECURITY_SCAN');
  const relocated = normalizeEvent(event(1, { schema_version: '2.0', agent_id: 'market_hunter', stage: 'MARKET_MATCH', desk_id: 1 }));
  assert.equal(relocated.desk_id, 3);
  assert.equal(relocated.agent_id, 'market_hunter');
  const withoutDesk = normalizeEvent(event(1, { schema_version: '2.0', agent_id: 'mission_architect', stage: 'MISSION_BLUEPRINT', desk_id: undefined }));
  assert.equal(withoutDesk.desk_id, 5);
  assert.throws(() => normalizeEvent(event(1, { schema_version: '2.0', agent_id: undefined })), /agent_id/);
  assert.throws(() => normalizeEvent(event(1, { schema_version: '2.0', agent_id: 'toString' })), /agent_id/);
  assert.throws(() => normalizeEvent(event(1, { schema_version: '2.0', agent_id: '__proto__' })), /agent_id/);
  const legacy = [
    event(1),
    event(2, { desk_id: 2, agent_id: 'market_hunter', stage: 'MARKET_MATCH' }),
    event(3, { desk_id: 3, agent_id: 'gap_analyst', stage: 'SYNTHESIS' }),
  ];
  const first = validateEvents(legacy);
  const second = validateEvents(first);
  assert.deepEqual(second, first);
  assert.deepEqual(first.map(value => value.desk_id), [1, 3, 4]);
  assert.deepEqual(first.map(value => value.agent_id), ['profiler', 'market_hunter', 'gap_analyst']);
});

test('security findings and mission paths require a safe typed public contract', () => {
  const finding = { type: 'github_token', file: '.env', line: 3, masked: '[REDACTED]' };
  const step = { title: 'Tambahkan aturan', instructions: 'Tinjau ignore lokal.', path: '.gitignore', path_status: 'create' };
  for (const payload of [
    { findings: 'none' }, { findings: [null] }, { findings: [{ ...finding, masked: 'partial-value' }] },
    { findings: [{ ...finding, line: 0 }] }, { findings: [{ ...finding, file: '../.env' }] },
    { steps: 4 }, { steps: [null] }, { steps: [{ ...step, path_status: 'guessed' }] },
    { steps: [{ ...step, path: 'C:/repo/file' }] }, { steps: [{ ...step, path: '../file' }] },
    { steps: [{ ...step, path: '' }] }, { steps: [{ ...step, path: null }] },
    { steps: [{ ...step, path_status: 'not_applicable' }] }, { acceptance_criteria: 'done' }, { priority: 'redis' },
    { scanned_files: -1 }, { history_scanned: 'false' }, { license: { kind: 'MIT' } },
  ]) assert.throws(() => normalizeEvent(event(1, { payload })), /payload\./);
  assert.doesNotThrow(() => normalizeEvent(event(1, { payload: { findings: [finding], steps: [step], priority: 'security', history_scanned: false } })));
  assert.doesNotThrow(() => normalizeEvent(event(1, { payload: { steps: [{ ...step, path_status: 'not_applicable', path: null }], license: null } })));
});

test('older Rust Sentry events retain findings_count when the canonical count is absent', () => {
  const sentry = (payload) => event(1, {
    schema_version: '2.0', agent_id: 'security_sentry', stage: 'SECURITY_SCAN', status: 'SUCCESS', payload,
  });
  const original = sentry({ findings_count: 2 });
  const normalized = normalizeEvent(original);
  assert.equal(normalized.payload.total_findings, 2);
  assert.equal(original.payload.total_findings, undefined);
  assert.deepEqual(normalizeEvent(normalized), normalized);
  assert.equal(normalizeEvent(sentry({ findings_count: 2, total_findings: 0 })).payload.total_findings, 0);

  for (const count of ['2', -1, 1.5]) {
    assert.throws(() => normalizeEvent(sentry({ findings_count: count })), /payload\.findings_count/);
  }
});

test('architect success requires a complete blueprint and accepts Python null manual paths', () => {
  const blueprint = {
    filename: 'MISSION_CHALLENGE.md', title: 'Perbaiki hygiene repo', priority: 'security',
    steps: [{ title: 'Rotasi credential', instructions: 'Tinjau dan cabut credential pada penyedia bila terpapar.', path: null, path_status: 'not_applicable' }],
    acceptance_criteria: ['Nilai credential tidak disertakan dalam output publik.'], markdown: '# MISSION_CHALLENGE\nPanduan kerja.',
  };
  const architect = payload => event(1, { schema_version: '2.0', agent_id: 'mission_architect', desk_id: 5, stage: 'MISSION_BLUEPRINT', status: 'SUCCESS', payload });
  assert.doesNotThrow(() => normalizeEvent(architect(blueprint)));
  assert.throws(() => normalizeEvent(architect({})), /payload\./);
  for (const field of ['filename', 'title', 'priority', 'steps', 'acceptance_criteria', 'markdown']) {
    const missing = { ...blueprint };
    delete missing[field];
    assert.throws(() => normalizeEvent(architect(missing)), /payload\./);
    assert.throws(() => normalizeEvent(architect({ ...blueprint, [field]: null })), /payload\./);
  }
  assert.throws(() => normalizeEvent(architect({ ...blueprint, steps: [] })), /payload.steps/);
  assert.throws(() => normalizeEvent(architect({ ...blueprint, acceptance_criteria: [] })), /payload.acceptance_criteria/);
  assert.throws(() => normalizeEvent(architect({ ...blueprint, filename: '../MISSION_CHALLENGE.md' })), /payload.filename/);
  assert.doesNotThrow(() => normalizeEvent(event(1, { schema_version: '1.0', status: 'SUCCESS', payload: {} })));
});

test('known unredacted credentials are rejected anywhere before UI callbacks', () => {
  const tokens = ['ghp_' + 'a'.repeat(36), 'github_pat_' + 'A1_'.repeat(25), 'sk-proj-' + 'x'.repeat(40), 'AKIA' + 'A'.repeat(16), 'AIza' + 'x'.repeat(35), '-----BEGIN ' + 'PRIVATE KEY-----'];
  for (const token of tokens) {
    assert.throws(() => normalizeEvent(event(1, { bubble_text: token })), /credential mentah/);
    assert.throws(() => normalizeEvent(event(1, { payload: { markdown: token } })), /credential mentah/);
    assert.throws(() => normalizeEvent(event(1, { repo: `demo/${token}` })), /credential mentah/);
    assert.throws(() => normalizeEvent(event(1, { schema_version: token })), error => {
      assert.match(error.message, /schema_version/);
      assert.equal(error.message.includes(token), false);
      return true;
    });
  }
  let applied = 0;
  const replay = new ReplayEngine({ onEvent: () => applied++ });
  assert.throws(() => replay.load([event(1, { payload: { markdown: tokens[0] } })], { autoPlay: true }), /credential mentah/);
  assert.equal(applied, 0);
  replay.dispose();
});

test('typed report and market payloads cannot crash the view callbacks', () => {
  for (const payload of [
    { generation_mode: 2 }, { benchmark_skills: 'Redis' }, { strengths: [{ text: 'CI' }] },
    { observed_gaps: [null] }, { skill_demand: [null] }, { skill_demand: ['Redis'] },
    { skill_demand: [{ skill: 'Redis', percentage: '45' }] }, { skill_demand: { Redis: null } },
    { actionable_mission: {} }, { has_ci: 'false' }, { avg_ccn: -1 },
  ]) assert.throws(() => normalizeEvent(event(1, { status: 'SUCCESS', payload })), /payload\./);
  assert.doesNotThrow(() => normalizeEvent(event(1, { status: 'SUCCESS', payload: {} })));
  assert.doesNotThrow(() => normalizeEvent(event(1, { payload: { skill_demand: { Redis: 45, Docker: { percentage: 80 } } } })));
});

test('an invalid imported replay leaves the loaded replay intact and emits no events', () => {
  let applied = 0;
  const replay = new ReplayEngine({ onEvent: () => applied++ });
  replay.load([event(1)]);
  assert.throws(() => replay.load([event(2, { payload: { generation_mode: 42 } })]), /generation_mode/);
  assert.equal(replay.events[0].event_id, 'evt-1');
  assert.equal(replay.state.status, 'ready');
  assert.equal(applied, 0);
  replay.dispose();
});

test('play is idempotent and the final event duration completes exactly once', context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000 });
  const applied = [];
  const replay = new ReplayEngine({ onEvent: value => applied.push(value.event_id) });
  context.after(() => replay.dispose());
  replay.load([event(1), event(2, { status: 'SUCCESS' })]);
  assert.equal(replay.state.status, 'ready');
  replay.play(); replay.play(); replay.play();
  assert.deepEqual(applied, ['evt-1']);
  context.mock.timers.tick(600);
  assert.deepEqual(applied, ['evt-1', 'evt-2']);
  assert.equal(replay.state.status, 'playing');
  context.mock.timers.tick(600);
  assert.equal(replay.state.status, 'complete');
  assert.equal(replay.state.progress, 1);
  context.mock.timers.tick(6000);
  assert.equal(applied.length, 2);
});

test('pause and resume retain remaining time rather than restart an event', context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000 });
  const applied = [];
  const replay = new ReplayEngine({ onEvent: value => applied.push(value.event_id) });
  context.after(() => replay.dispose());
  replay.load([event(1), event(2)], { autoPlay: true });
  context.mock.timers.tick(200);
  replay.pause();
  assert.equal(replay.state.elapsedMs, 200);
  context.mock.timers.tick(2000);
  assert.equal(applied.length, 1);
  assert.equal(replay.state.elapsedMs, 200);
  replay.play();
  context.mock.timers.tick(399);
  assert.equal(applied.length, 1);
  context.mock.timers.tick(1);
  assert.equal(applied.length, 2);
});

test('changing speed preserves elapsed event time and scales remaining delay', context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000 });
  const replay = new ReplayEngine();
  context.after(() => replay.dispose());
  replay.load([event(1), event(2)], { autoPlay: true });
  context.mock.timers.tick(200);
  replay.setSpeed(2);
  assert.equal(replay.state.elapsedMs, 200);
  context.mock.timers.tick(199);
  assert.equal(replay.currentStep, 1);
  context.mock.timers.tick(1);
  assert.equal(replay.currentStep, 2);
  assert.equal(replay.state.elapsedMs, 600);
  assert.throws(() => replay.setSpeed(0), /Kecepatan/);
});

test('seek resets and rebuilds all earlier desk state, restart clears the timeline', () => {
  const applied = [];
  const resets = [];
  const replay = new ReplayEngine({
    onStateChange: state => { if (state.reset) resets.push(state.currentStep); },
    onEvent: (value, index, info) => applied.push([value.event_id, index, info.reconstruct]),
  });
  replay.load([event(1), event(2), event(3)]);
  replay.seek(2);
  assert.deepEqual(applied, [['evt-1', 0, true], ['evt-2', 1, true]]);
  assert.equal(replay.state.status, 'paused');
  assert.equal(replay.currentStep, 2);
  replay.seek(99);
  assert.equal(replay.currentStep, 3);
  assert.equal(replay.state.status, 'complete');
  replay.restart({ autoPlay: false });
  assert.equal(replay.currentStep, 0);
  assert.equal(replay.state.progress, 0);
  assert.equal(replay.state.status, 'ready');
  assert.equal(resets.length, 4);
  replay.dispose();
});

test('a newer replay request wins even when the old fetch ignores its abort signal', async context => {
  const pending = [];
  context.mock.method(globalThis, 'fetch', () => new Promise(resolve => pending.push(resolve)));
  const errors = [];
  const replay = new ReplayEngine({ onError: error => errors.push(error) });
  context.after(() => replay.dispose());
  const first = replay.loadEvents('/old.jsonl');
  const second = replay.loadEvents('/new.jsonl');
  pending[1](new Response(JSON.stringify(event('new'))));
  await second;
  pending[0](new Response(JSON.stringify(event('old'))));
  assert.equal(await first, null);
  assert.equal(replay.events[0].event_id, 'evt-new');
  assert.equal(errors.length, 0);
});

test('HTTP and parsing failures report an error state without retaining a stale replay', async context => {
  context.mock.method(globalThis, 'fetch', async () => new Response('missing', { status: 404 }));
  const errors = [];
  const replay = new ReplayEngine({ onError: error => errors.push(error.message) });
  context.after(() => replay.dispose());
  replay.load([event(1)]);
  assert.equal(await replay.loadEvents('/missing.jsonl'), null);
  assert.equal(replay.state.status, 'error');
  assert.equal(replay.events.length, 0);
  assert.match(errors[0], /404/);
});

test('all bundled demos are ten-event illustrative runs with security-first blueprints', async () => {
  for (const slug of ['python-api', 'typescript-service', 'go-service']) {
    const text = await readFile(new URL(`../public/demo/${slug}.jsonl`, import.meta.url), 'utf8');
    const events = parseEventsJsonl(text);
    assert.equal(events.length, 10);
    assert.ok(events.every(value => value.repo === `demo/${slug}` && value.demo));
    assert.deepEqual(events.map(value => value.desk_id), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    assert.deepEqual(events.filter(value => value.status === 'SUCCESS').map(value => value.agent_id), AGENTS.map(agent => agent.id));
    assert.ok(events[1].payload.total_nloc > 0);
    assert.ok(events[1].payload.total_functions > 0);
    assert.equal(events[3].payload.history_scanned, false);
    assert.ok(events[3].payload.findings.every(finding => finding.masked === '[REDACTED]'));
    assert.equal(events[5].payload.snapshot_kind, 'illustrative');
    assert.ok(events[5].payload.skill_demand.every(item => item.percentage === item.count / events[5].payload.sample_size * 100));
    assert.ok(events[7].payload.actionable_mission);
    const expectedPriority = { 'python-api': 'security', 'typescript-service': 'tests', 'go-service': 'ci' }[slug];
    assert.equal(events[7].payload.priority, expectedPriority);
    assert.equal(events[9].payload.priority, expectedPriority);
    assert.equal(events[9].payload.filename, 'MISSION_CHALLENGE.md');
    assert.ok(events[9].payload.steps.length >= 3);
    assert.match(events[9].payload.markdown, /Data ilustratif/);
    assert.match(events[9].payload.markdown, /repo target/);
    assert.ok(events[9].payload.steps.every(step => ['existing', 'create', 'not_applicable'].includes(step.path_status)));
  }
});
