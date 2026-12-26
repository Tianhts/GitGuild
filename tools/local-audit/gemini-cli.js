import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { parseEvents } from '../../src/replay.js';
import { explainAudit } from './gemini.js';

const MAX_ENV_BYTES = 64 * 1024;
const MAX_REPLAY_BYTES = 1024 * 1024;
const INVALID_REPLAY = 'Replay audit tidak dapat digunakan untuk membuat ringkasan Gemini.';
const INVALID_ENV = 'Berkas konfigurasi Gemini tidak dapat dibaca. Periksa kembali --env-file.';

async function readLimited(stream, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size > limit) throw new Error('Size limit exceeded');
    chunks.push(chunk);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size));
}

async function readEnvFile(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_ENV_BYTES) throw new Error('Invalid dotenv file');
    const stream = file.createReadStream({ start: 0, end: MAX_ENV_BYTES, autoClose: false });
    return parseEnv(await readLimited(stream, MAX_ENV_BYTES));
  } finally {
    await file.close();
  }
}

function template(fallback_reason) {
  return { generation_mode: 'template', fallback_reason };
}

export async function runGeminiCli(envPath, stdin, { env = process.env, fetcher = fetch } = {}) {
  let replay;
  try {
    replay = await readLimited(stdin, MAX_REPLAY_BYTES);
  } catch {
    return template(INVALID_REPLAY);
  }

  let fileEnv;
  try {
    fileEnv = await readEnvFile(envPath);
  } catch {
    return template(INVALID_ENV);
  }

  try {
    const updated = await explainAudit(replay, {
      apiKey: env.GEMINI_API_KEY ?? fileEnv.GEMINI_API_KEY,
      model: env.GEMINI_MODEL ?? fileEnv.GEMINI_MODEL,
      fetcher,
    });
    if (updated === replay) return template(INVALID_REPLAY);

    const gap = parseEvents(updated).find(event => event.agent_id === 'gap_analyst' && event.status === 'SUCCESS');
    const { generation_mode, ai_explanation, fallback_reason } = gap.payload;
    if (generation_mode === 'gemini') return { generation_mode, ai_explanation };
    return template(fallback_reason ?? INVALID_REPLAY);
  } catch {
    return template(INVALID_REPLAY);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const result = await runGeminiCli(process.argv[2], process.stdin);
  process.stdout.write(`${JSON.stringify(result)}\n`);
}
