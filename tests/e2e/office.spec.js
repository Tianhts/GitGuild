import { readFile } from 'node:fs/promises';
import { test as base, expect } from '@playwright/test';

async function readDemoEvents(filename) {
  const replay = await readFile(new URL(`../../public/demo/${filename}`, import.meta.url), 'utf8');
  return replay.trim().split(/\r?\n/).map((line) => JSON.parse(line));
}

const demoEvents = await readDemoEvents('python-api.jsonl');
const evidence = Object.fromEntries(demoEvents
  .filter((event) => event.status === 'SUCCESS')
  .map((event) => [event.agent_id, event.payload]));
const formatNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

const test = base.extend({
  allowUnavailableWebGL: [false, { option: true }],
  checkBrowserErrors: [async ({ page, allowUnavailableWebGL }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const expected = allowUnavailableWebGL
        && /^(?:THREE\.WebGLRenderer: )+Error creating WebGL context/.test(message.text());
      if (!expected) errors.push(message.text());
    });
    await use();
    expect(errors, 'Galat JavaScript atau console browser').toEqual([]);
  }, { auto: true }],
});

async function openOffice(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const response = await page.goto('/');
  expect(response?.ok()).toBe(true);
  await expect(page.locator('#scene-status')).toHaveText('Siap diputar');
  await expect(page.getByRole('slider', { name: 'Posisi event replay' })).toBeEnabled();
}

async function finishReplay(page, count) {
  await page.getByRole('slider', { name: 'Posisi event replay' }).press('End');
  await expect(page.locator('#scene-status')).toHaveText('Replay selesai');
  await expect(page.locator('#event-log .log-row')).toHaveCount(count);
}

async function readDownload(page, buttonName, filename) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: buttonName, exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(filename);
  return readFile(await download.path(), 'utf8');
}

test('kantor publik merender lima meja dan dapat dijeda', async ({ page, request }) => {
  await openOffice(page);
  await expect(page.getByText('Akses publik · tanpa login')).toBeVisible();
  const versionResponse = await request.get('/version.json');
  expect(versionResponse.ok()).toBe(true);
  const { repository, sha } = await versionResponse.json();
  expect(sha).toMatch(/^[a-f0-9]{40}$/);
  const buildLink = page.getByRole('link', { name: `Build ${sha.slice(0, 7)}` });
  await expect(buildLink).toBeVisible();
  await expect(buildLink).toHaveAttribute('href', `https://github.com/${repository}/commit/${sha}`);
  await expect(buildLink).toHaveAttribute('title', `Commit ${sha}`);
  await expect(page.getByRole('button', { name: /^Fokus ke meja / })).toHaveCount(5);
  const canvas = page.locator('#scene-container canvas');
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate((element) => {
    const context = element.getContext('webgl2');
    return element.width > 0 && element.height > 0 && !!context && !context.isContextLost();
  })).toBe(true);
  await expect(page.locator('#scene-container .desk-label')).toHaveCount(5);
  await expect(page.locator('#scene-fallback')).toBeHidden();

  await page.getByRole('button', { name: 'Putar replay', exact: true }).click();
  await expect(page.locator('#scene-status')).toHaveText('Replay berjalan');
  await page.locator('#play-pause').click();
  await expect(page.locator('#scene-status')).toHaveText('Replay dijeda');
  const slider = page.getByRole('slider', { name: 'Posisi event replay' });
  await slider.press('Home');
  await slider.press('ArrowRight');
  await expect(page.locator('#agent-profiler .agent-status')).toHaveText('Bekerja');
  await expect(page.locator('.desk-label[data-agent-id="profiler"]')).toHaveAttribute('data-status', 'WORKING');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(canvas).toBeVisible();
  await expect(buildLink).toBeVisible();
});

test('10 event demo mengisi kelima tahap dan menyediakan blueprint yang sama dengan fixture', async ({ page }) => {
  await openOffice(page);
  await finishReplay(page, 10);

  const { profiler, security_sentry: sentry, market_hunter: market, gap_analyst: gap, mission_architect: mission } = evidence;
  await expect(page.locator('#metric-nloc')).toHaveText(formatNumber.format(profiler.total_nloc));
  await expect(page.locator('#metric-p90')).toHaveText(formatNumber.format(profiler.p90_ccn));
  await expect(page.locator('#security-banner')).toBeVisible();
  await expect(page.locator('#security-count')).toHaveText(String(sentry.total_findings ?? sentry.findings.length));
  await expect(page.locator('#security-findings code')).toHaveText(sentry.findings.map(() => '[REDACTED]'));
  await expect(page.locator('#market-sample')).toHaveText(`${market.sample_size} SAMPEL`);
  await expect(page.locator('#market-bars')).toContainText(market.skill_demand[0].skill);
  await expect(page.locator('#mission-text')).toHaveText(gap.actionable_mission);
  await expect(page.locator('#blueprint-title')).toHaveText(mission.title);
  await expect(page.locator('#blueprint-priority')).toHaveAttribute('data-priority', mission.priority);
  await expect(page.locator('#blueprint-steps > li')).toHaveCount(mission.steps.length);

  const markdown = await readDownload(page, 'Unduh .md', mission.filename);
  expect(markdown).toBe(mission.markdown);
});

test('impor v1 memetakan meja lama dan impor rusak mempertahankan hasil', async ({ page }) => {
  await openOffice(page);
  const legacyEvents = [
    { desk_id: 1, bubble_text: 'Metrik fixture lama', payload: { repo_name: 'demo/legacy', nloc: 120, p90_ccn: 4 } },
    { desk_id: 2, bubble_text: 'Pencocokan fixture lama', payload: { sample_size: 12, skill_demand: { Docker: 50 } } },
    { desk_id: 3, bubble_text: 'Ringkasan fixture lama', payload: { actionable_mission: 'Tinjau pengujian.' } },
  ].map((event) => JSON.stringify({ schema_version: '1.0', status: 'SUCCESS', ...event }));

  const input = page.locator('#import-file');
  await input.setInputFiles({ name: 'legacy.jsonl', mimeType: 'application/jsonl', buffer: Buffer.from(legacyEvents.join('\n')) });
  await expect(page.locator('#repo-select')).toHaveValue('imported');
  await finishReplay(page, 3);
  await expect(page.locator('#metric-nloc')).toHaveText('120');
  await expect(page.locator('#agent-market_hunter .agent-status')).toHaveText('Selesai');
  await expect(page.locator('#agent-gap_analyst .agent-status')).toHaveText('Selesai');
  await expect(page.locator('#agent-security_sentry .agent-status')).toHaveText('Tidak direkam');
  await expect(page.locator('#agent-mission_architect .agent-status')).toHaveText('Tidak direkam');
  await expect(page.getByRole('button', { name: 'Unduh .md', exact: true })).toBeDisabled();

  await input.setInputFiles({ name: 'rusak.jsonl', mimeType: 'application/jsonl', buffer: Buffer.from('{rusak') });
  await expect(page.locator('#toast')).toContainText('Impor gagal: JSON tidak valid pada baris 1.');
  await expect(page.locator('#repo-select')).toHaveValue('imported');
  await expect(page.locator('#event-count')).toHaveText('03 / 03');
  await expect(page.locator('#metric-nloc')).toHaveText('120');
});

test('URL repo terlihat dan ringkasan Gemini hanya diminta setelah dipilih', async ({ page }) => {
  const repo = 'Tianhts/GitGuild';
  const repository = `https://github.com/${repo}`;
  const aiExplanation = 'Fokus awal pada bukti pengujian untuk alur inti yang paling sering digunakan.';
  const fixture = await readDemoEvents('typescript-service.jsonl');
  const eventsJsonl = fixture.map(({ demo, data_kind, payload, ...event }) => {
    const { demo: payloadDemo, ...localPayload } = payload;
    if (event.agent_id === 'gap_analyst' && event.status === 'SUCCESS') {
      localPayload.generation_mode = 'gemini';
      localPayload.ai_explanation = aiExplanation;
    }
    return JSON.stringify({ ...event, repo, run_id: 'github-audit-fixture', payload: localPayload });
  }).join('\n');
  const submissions = [];

  await page.route('**/api/audit', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      await route.fulfill({ json: { available: true, aiAvailable: true } });
      return;
    }
    submissions.push({ method: request.method(), body: request.postDataJSON() });
    await route.fulfill({ json: { eventsJsonl } });
  });

  await openOffice(page);
  const url = page.locator('#audit-repository');
  await expect(url).toBeVisible();
  await url.fill(repository);
  await page.getByRole('button', { name: 'Analisis repo', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Analisis repo', exact: true });
  await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
  await expect(dialog.locator('#audit-target')).toContainText(repository);
  const permission = dialog.locator('#audit-confirm');
  const ai = dialog.locator('#audit-use-ai');
  const submit = dialog.getByRole('button', { name: 'Mulai analisis', exact: true });
  await expect(permission).not.toBeChecked();
  await expect(ai).not.toBeChecked();
  await expect(permission).toHaveAttribute('required', '');
  await submit.click();
  expect(submissions).toEqual([]);

  await permission.check();
  await ai.check();
  await submit.click();
  await expect(page.locator('#repo-select')).toHaveValue('audit');
  await expect(page.locator('#repo-select option:checked')).toHaveText(repo);
  await expect(dialog).toBeHidden();
  expect(submissions).toEqual([{ method: 'POST', body: { repository, useAi: true } }]);
  await finishReplay(page, fixture.length);
  await expect(page.getByText('AUDIT LOKAL', { exact: true })).toBeVisible();
  await expect(page.locator('#mission-mode')).toHaveText('GEMINI');
  await expect(page.getByText(aiExplanation, { exact: true })).toBeVisible();
  const { filename, markdown } = fixture.find(event => event.agent_id === 'mission_architect' && event.status === 'SUCCESS').payload;
  expect(await readDownload(page, 'Unduh .md', filename)).toBe(markdown);
});

test('replay menjelaskan alasan fallback Gemini dan menampilkan misi berbasis aturan', async ({ page }) => {
  const fixture = await readDemoEvents('typescript-service.jsonl');
  const mission = fixture.find(event => event.agent_id === 'gap_analyst' && event.status === 'SUCCESS').payload.actionable_mission;
  const fallbackReplay = fixture.map((event) => {
    if (event.agent_id !== 'gap_analyst' || event.status !== 'SUCCESS') return event;
    return { ...event, payload: {
      ...event.payload,
      generation_mode: 'template',
      fallback_reason: '  Kuota Gemini tercapai.\n   Hasil aturan audit tetap tersedia.  ',
    } };
  });
  await openOffice(page);
  const input = page.locator('#import-file');
  await input.setInputFiles({
    name: 'gemini-fallback.jsonl',
    mimeType: 'application/jsonl',
    buffer: Buffer.from(fallbackReplay.map((event) => JSON.stringify(event)).join('\n')),
  });
  await expect(page.locator('#repo-select')).toHaveValue('imported');
  await finishReplay(page, fallbackReplay.length);
  await expect(page.locator('#mission-ai-status')).toHaveJSProperty('textContent', 'Kuota Gemini tercapai. Hasil aturan audit tetap tersedia.');
  await expect(page.locator('#mission-ai')).toBeHidden();
  await expect(page.locator('#mission-mode')).toHaveText('TEMPLATE');
  await expect(page.locator('#mission-text')).toHaveText(mission);

  await page.locator('#repo-select').selectOption('demo/python-api.jsonl');
  await expect(page.getByRole('slider', { name: 'Posisi event replay' })).toBeEnabled();
  await finishReplay(page, demoEvents.length);
  await expect(page.locator('#mission-ai-status')).toBeHidden();
});

test.describe('browser tanpa WebGL', () => {
  test.use({ allowUnavailableWebGL: true, viewport: { width: 390, height: 844 } });

  test('mode ringan tetap memutar replay dan mengunduh laporan JSON', async ({ page }) => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (['webgl', 'webgl2', 'experimental-webgl'].includes(type)) return null;
        return getContext.call(this, type, ...args);
      };
    });
    await openOffice(page);
    await expect(page.getByRole('heading', { name: 'Mode ringan aktif' })).toBeVisible();
    await expect(page.locator('#scene-container')).toBeHidden();
    await expect(page.locator('#scene-container canvas')).toHaveCount(0);

    await finishReplay(page, 10);
    const report = JSON.parse(await readDownload(page, 'Unduh laporan', 'devradar-demo-python-api.json'));
    expect(report.repo).toBe('demo/python-api');
    expect(report.metrics.p90_ccn).toBe(evidence.profiler.p90_ccn);
    expect(report.mission.priority).toBe(evidence.mission_architect.priority);
    expect(report.security.findings.every((finding) => finding.masked === '[REDACTED]')).toBe(true);
  });
});
