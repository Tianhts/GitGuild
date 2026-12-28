import assert from 'node:assert/strict';
import test from 'node:test';
import { parseEvents } from '../src/replay.js';
import { explainAudit, geminiAvailable } from '../tools/local-audit/gemini.js';

const apiKey = 'test-key-for-server-only';
const config = { apiKey, model: 'models/gemini-fixture' };
const validSummary = 'Prioritaskan pengujian karena audit belum mendeteksi berkas pengujian pada repositori ini.';

function replayWith({ priority = 'tests', findings = 0, scanned = true } = {}) {
  const event = (id, agent_id, desk_id, stage, payload) => ({
    event_id: String(id), run_id: 'local-fixture-run', repo: 'local-fixture/project',
    schema_version: '2.0', status: 'SUCCESS', bubble_text: 'Hasil audit fixture',
    duration_ms: 80, agent_id, desk_id, stage, payload,
  });
  return [
    event(1, 'profiler', 1, 'STATIC_AUDIT', {
      total_files_analyzed: 7, total_nloc: 54, has_tests: false, has_ci: true,
      high_complexity_funcs: 2, detected_dependencies: ['private-package-name'],
    }),
    event(2, 'security_sentry', 2, 'SECURITY_SCAN', { total_findings: findings, scanned, scanned_files: 7 }),
    event(3, 'gap_analyst', 4, 'SYNTHESIS', {
      priority, generation_mode: 'template', actionable_mission: 'Tambahkan pengujian inti.',
      observed_gaps: ['Ada finding dari berkas private-file-path.'],
    }),
    event(4, 'mission_architect', 5, 'MISSION_BLUEPRINT', {
      filename: 'MISSION_CHALLENGE.md', priority, title: 'Tambah test', markdown: '# Tambah test',
      acceptance_criteria: ['Tes dapat dijalankan.'],
      steps: [{ title: 'Buat tes', instructions: 'Uji perilaku saat input valid.', path: null, path_status: 'not_applicable' }],
    }),
  ].map(item => JSON.stringify(item)).join('\n') + '\n';
}

function reply(summary) {
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ summary }) }] } }] });
}

test('Gemini receives bounded audit metrics and adds a separate explanation to the Gap event', async () => {
  const input = replayWith();
  const output = await explainAudit(input, {
    ...config,
    async fetcher(url, request) {
      assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-fixture:generateContent');
      assert.equal(request.headers['x-goog-api-key'], apiKey);
      assert.equal(request.redirect, 'error');
      const body = JSON.parse(request.body);
      assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), {
        priority: 'tests', source_files: 7, source_lines_without_comments_or_blanks: 54,
        tests_detected: false, ci_configuration_detected: true, estimated_high_complexity_functions: 2,
      });
      for (const privateValue of ['local-fixture', 'private-file-path', 'private-package-name', apiKey]) {
        assert.ok(!request.body.includes(privateValue));
      }
      assert.equal(body.generationConfig.responseMimeType, 'application/json');
      return reply(validSummary);
    },
  });
  const [profiler, sentry, gap, mission] = parseEvents(output);
  const [originalProfiler, originalSentry, originalGap, originalMission] = parseEvents(input);
  assert.deepEqual([profiler, sentry, mission], [originalProfiler, originalSentry, originalMission]);
  assert.deepEqual(gap.payload, {
    ...originalGap.payload, generation_mode: 'gemini', ai_explanation: validSummary,
  });
  assert.ok(output.includes('"duration_ms":80'));
  assert.ok(!output.includes(apiKey));
});

test('Gemini is skipped when local options are missing or the evidence requires local handling', async () => {
  let calls = 0;
  async function fetcher() {
    calls += 1;
    return reply(validSummary);
  }
  for (const [input, options] of [
    [replayWith(), { apiKey: '', model: config.model }],
    [replayWith({ priority: 'security' }), config],
    [replayWith({ findings: 1 }), config],
    [replayWith({ scanned: false }), config],
  ]) {
    const gap = parseEvents(await explainAudit(input, { ...options, fetcher }))[2].payload;
    assert.equal(gap.generation_mode, 'template');
    assert.equal(gap.ai_explanation, undefined);
    assert.ok(gap.fallback_reason);
  }
  assert.equal(calls, 0);
  assert.equal(geminiAvailable(config), true);
  assert.equal(geminiAvailable({ ...config, model: 'https://example.invalid/path' }), false);
});

test('Gemini quota failure keeps deterministic results with a safe status', async () => {
  const input = replayWith();
  const errorBody = 'upstream error body must not enter replay';
  const output = await explainAudit(input, {
    ...config, fetcher: async () => new Response(errorBody, { status: 429 }),
  });
  const gap = parseEvents(output)[2].payload;
  assert.match(gap.fallback_reason, /Kuota Gemini/);
  assert.deepEqual(gap, { ...parseEvents(input)[2].payload, fallback_reason: gap.fallback_reason });
  assert.ok(!output.includes(errorBody));
});

test('Gemini connection failure gives a safe diagnostic without changing the mission', async () => {
  const input = replayWith();
  const privateError = 'private transport details';
  const output = await explainAudit(input, {
    ...config,
    fetcher: async () => { throw new TypeError(privateError); },
  });
  const original = parseEvents(input);
  const events = parseEvents(output);
  const gap = events[2].payload;
  assert.match(gap.fallback_reason, /Koneksi ke API Gemini gagal/);
  assert.deepEqual(gap, { ...original[2].payload, fallback_reason: gap.fallback_reason });
  assert.deepEqual(events[3], original[3]);
  assert.ok(!output.includes(privateError));
});

test('untrusted Gemini output falls back for large, linked, or credential-like responses', async () => {
  const leakedKey = `ghp_${'x'.repeat(36)}`;
  for (const [rejectedText, fetcher] of [
    [apiKey, async () => reply(`Respons model mencantumkan nilai ${apiKey} tanpa izin.`)],
    [leakedKey, async () => reply(`Respons model mencantumkan nilai ${leakedKey} tanpa izin.`)],
    ['https://example.invalid', async () => reply('Buka https://example.invalid untuk panduan selanjutnya.')],
    ['entri yang terlalu panjang', async () => new Response('entri yang terlalu panjang '.repeat(2048))],
  ]) {
    const output = await explainAudit(replayWith(), { ...config, fetcher });
    const gap = parseEvents(output)[2].payload;
    assert.equal(gap.generation_mode, 'template');
    assert.equal(gap.ai_explanation, undefined);
    assert.ok(gap.fallback_reason);
    assert.ok(!output.includes(rejectedText));
  }
});
