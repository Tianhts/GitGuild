import { parseEvents } from '../../src/replay.js';

const MAX_RESPONSE_BYTES = 32 * 1024;
const MAX_REPLAY_BYTES = 1024 * 1024;
const MAX_SUMMARY_LENGTH = 320;
const MAX_SOURCE_ROWS = 25 * 1024 * 1024;
const PRIORITIES = new Set(['tests', 'complexity', 'ci', 'stack', 'maintenance']);

const FALLBACK = {
  configuration: 'Lengkapi konfigurasi Gemini pada server lokal untuk membuat ringkasan.',
  security: 'Audit ini memerlukan tinjauan keamanan. Gunakan panduan dari aturan audit.',
  evidence: 'Cakupan audit belum cukup untuk membuat ringkasan Gemini.',
  quota: 'Kuota Gemini tercapai. Hasil aturan audit tetap tersedia.',
  access: 'Akses atau model Gemini belum dapat digunakan. Periksa konfigurasi API.',
  timeout: 'Permintaan ke Gemini melewati batas waktu. Periksa koneksi ke API Gemini dan coba lagi.',
  connection: 'Koneksi ke API Gemini gagal. Periksa akses HTTPS ke generativelanguage.googleapis.com.',
  unavailable: 'Gemini belum menghasilkan ringkasan yang dapat digunakan. Hasil aturan audit tetap tersedia.',
};

function configuration({ apiKey, model } = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  const name = typeof model === 'string' ? model.trim().replace(/^models\//, '') : '';
  if (!/^[\w-]{8,512}$/.test(key) || !/^gemini-[a-z0-9][a-z0-9.-]{0,95}$/.test(name)) return null;
  return { key, name };
}

export function geminiAvailable(options) {
  return configuration(options) !== null;
}

function boundedCount(value, max) {
  return Number.isSafeInteger(value) && value >= 0 && value <= max;
}

function auditEvidence(events, gap) {
  const profiler = events.find(event => event.agent_id === 'profiler' && event.status === 'SUCCESS')?.payload;
  const sentry = events.find(event => event.agent_id === 'security_sentry' && event.status === 'SUCCESS')?.payload;
  const priority = gap.payload.priority;
  if (priority === 'security' || sentry?.total_findings > 0 || sentry?.findings?.length) {
    return { fallback_reason: FALLBACK.security };
  }

  if (!PRIORITIES.has(priority) || sentry?.scanned !== true || sentry.total_findings !== 0
    || !boundedCount(sentry.scanned_files, 5000) || sentry.scanned_files === 0
    || !boundedCount(profiler?.total_files_analyzed, 5000) || profiler.total_files_analyzed === 0
    || !boundedCount(profiler.total_nloc, MAX_SOURCE_ROWS)
    || typeof profiler.has_tests !== 'boolean' || typeof profiler.has_ci !== 'boolean') {
    return { fallback_reason: FALLBACK.evidence };
  }

  const evidence = {
    priority,
    source_files: profiler.total_files_analyzed,
    source_lines_without_comments_or_blanks: profiler.total_nloc,
    tests_detected: profiler.has_tests,
    ci_configuration_detected: profiler.has_ci,
  };
  const complexFunctions = profiler.high_complexity_funcs ?? profiler.high_ccn_count;
  if (boundedCount(complexFunctions, MAX_SOURCE_ROWS)) evidence.estimated_high_complexity_functions = complexFunctions;
  return { evidence };
}

async function readGeminiResponse(response) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_RESPONSE_BYTES) throw new Error('Gemini response exceeds the size limit.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
}

function readSummary(result, key) {
  const candidate = result?.candidates?.[0];
  if (candidate?.finishReason !== 'STOP' || !Array.isArray(candidate.content?.parts)) return null;
  const text = candidate.content.parts.filter(part => !part?.thought && typeof part?.text === 'string')
    .map(part => part.text).join('');
  const data = JSON.parse(text);
  if (typeof data?.summary !== 'string' || Object.keys(data).length !== 1) return null;
  const summary = data.summary.trim();
  if (summary.length < 20 || summary.length > MAX_SUMMARY_LENGTH || summary.includes(key)
    || /[<>&`\p{C}]|(?:\b(?:https?|ftp|file|javascript|mailto|data):|\bwww\.)/iu.test(summary)) return null;
  return summary;
}

async function askGemini(config, evidence, signal, fetcher) {
  const deadline = AbortSignal.timeout(15000);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  let response;
  try {
    response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${config.name}:generateContent`, {
      method: 'POST',
      redirect: 'error',
      signal: requestSignal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: [
          'Tulis penjelasan ringkas satu atau dua kalimat dalam bahasa Indonesia untuk prioritas audit yang sudah dipilih.',
          'Gunakan hanya metrik yang disediakan. Temuan adalah hasil audit statis, bukan bukti pengujian telah dijalankan.',
          'Pertahankan prioritas. Hindari asumsi tentang repo, saran berkas, perintah, tautan, dan Markdown.',
        ].join(' ') }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(evidence) }] }],
        generationConfig: {
          maxOutputTokens: 512,
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: 'object',
            properties: { summary: { type: 'string' } },
            required: ['summary'],
            additionalProperties: false,
          },
        },
      }),
    });
  } catch {
    return { fallback_reason: deadline.aborted ? FALLBACK.timeout : FALLBACK.connection };
  }

  try {
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      if (response.status === 429) return { fallback_reason: FALLBACK.quota };
      if ([400, 401, 403, 404].includes(response.status)) return { fallback_reason: FALLBACK.access };
      return { fallback_reason: FALLBACK.unavailable };
    }
    const summary = readSummary(await readGeminiResponse(response), config.key);
    if (!summary) return { fallback_reason: FALLBACK.unavailable };
    return { generation_mode: 'gemini', ai_explanation: summary };
  } catch {
    return { fallback_reason: deadline.aborted ? FALLBACK.timeout : FALLBACK.unavailable };
  }
}

export async function explainAudit(eventsJsonl, { apiKey, model, signal, fetcher = fetch } = {}) {
  let events;
  try {
    events = parseEvents(eventsJsonl);
  } catch {
    return eventsJsonl;
  }
  const gapIndex = events.findIndex(event => event.agent_id === 'gap_analyst' && event.status === 'SUCCESS');
  const gap = events[gapIndex];
  if (gap?.payload.generation_mode !== 'template' || signal?.aborted) return eventsJsonl;

  const lines = eventsJsonl.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  const originalGap = JSON.parse(lines[gapIndex]);
  const updated = (fields) => {
    const result = { ...originalGap, payload: { ...originalGap.payload, ...fields } };
    if (fields.generation_mode === 'gemini') delete result.payload.fallback_reason;
    lines[gapIndex] = JSON.stringify(result);
    const text = `${lines.join('\n')}\n`;
    if (Buffer.byteLength(text) > MAX_REPLAY_BYTES) return eventsJsonl;
    parseEvents(text);
    return text;
  };

  const { evidence, fallback_reason } = auditEvidence(events, gap);
  if (!evidence) return updated({ fallback_reason });

  const config = configuration({ apiKey, model });
  if (!config) return updated({ fallback_reason: FALLBACK.configuration });

  const fields = await askGemini(config, evidence, signal, fetcher);
  try {
    return updated(fields);
  } catch {
    return updated({ fallback_reason: FALLBACK.unavailable });
  }
}
