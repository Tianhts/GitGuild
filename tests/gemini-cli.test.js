import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { runGeminiCli } from '../tools/local-audit/gemini-cli.js';

const summary = 'Prioritaskan pengujian karena audit belum mendeteksi berkas pengujian.';
const replay = [
  ['profiler', 1, 'STATIC_AUDIT', {
    total_files_analyzed: 7, total_nloc: 54, has_tests: false, has_ci: true,
  }],
  ['security_sentry', 2, 'SECURITY_SCAN', { total_findings: 0, scanned: true, scanned_files: 7 }],
  ['gap_analyst', 4, 'SYNTHESIS', {
    priority: 'tests', generation_mode: 'template', actionable_mission: 'Tambahkan pengujian inti.',
  }],
].map(([agent_id, desk_id, stage, payload], index) => JSON.stringify({
  agent_id, desk_id, stage, payload, event_id: String(index), run_id: 'fixture-run',
  repo: 'local-fixture/project', schema_version: '2.0', status: 'SUCCESS',
  duration_ms: 80, bubble_text: 'Hasil audit fixture',
})).join('\n');

function stdin(text = replay) {
  return Readable.from([Buffer.from(text)]);
}

async function fixtureDir(t) {
  const directory = await mkdtemp(join(tmpdir(), 'gitguild-gemini-cli-'));
  t.after(() => rm(directory, { force: true, recursive: true }));
  return directory;
}

test('the Gemini CLI loads dotenv, honors process overrides and returns only explanation fields', async (t) => {
  const dotenv = join(await fixtureDir(t), '.env.local');
  await writeFile(dotenv, 'GEMINI_API_KEY="fixture-file-key"\nGEMINI_MODEL="gemini-file-model"\n');

  const result = await runGeminiCli(dotenv, stdin(), {
    env: { GEMINI_API_KEY: 'fixture-process-key' },
    async fetcher(url, request) {
      assert.match(url, /\/gemini-file-model:generateContent$/);
      assert.equal(request.headers['x-goog-api-key'], 'fixture-process-key');
      assert.ok(!request.body.includes('local-fixture/project'));
      return Response.json({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ summary }) }] } }],
      });
    },
  });

  assert.deepEqual(result, { generation_mode: 'gemini', ai_explanation: summary });
});

test('the Gemini CLI uses safe fallbacks for invalid replay or unusable configuration', async (t) => {
  const directory = await fixtureDir(t);
  const dotenv = join(directory, '.env.local');
  const oversizedDotenv = join(directory, '.env.oversized');
  await writeFile(dotenv, 'GEMINI_API_KEY="fixture-file-key"\nGEMINI_MODEL=invalid-model\n');
  await writeFile(oversizedDotenv, Buffer.alloc(64 * 1024 + 1));
  let calls = 0;
  const options = { env: {}, fetcher: () => { calls += 1; } };

  for (const [path, input] of [
    [join(directory, 'missing.env'), stdin()], [dotenv, stdin()], [directory, stdin()],
    [oversizedDotenv, stdin()], [dotenv, stdin('invalid replay')], [dotenv, stdin(Buffer.alloc(1024 * 1024 + 1))],
  ]) {
    const result = await runGeminiCli(path, input, options);
    assert.deepEqual(Object.keys(result), ['generation_mode', 'fallback_reason']);
    assert.equal(result.generation_mode, 'template');
    assert.ok(result.fallback_reason);
    assert.ok(!result.fallback_reason.includes(directory));
    assert.ok(!result.fallback_reason.includes('fixture-file-key'));
  }
  assert.equal(calls, 0);
});
