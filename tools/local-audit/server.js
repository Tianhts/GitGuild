import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAbortSignal, Readable } from 'node:stream';
import { promisify } from 'node:util';
import { ArchiveError, unpackZip } from './archive.js';
import { githubArchive, githubRepository } from './github.js';

const runFile = promisify(execFile);
const MAX_ZIP_BYTES = 25 * 1024 * 1024;
const MAX_REPLAY_BYTES = 1024 * 1024;

class AuditError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function localRequest(request) {
  const host = request.headers.host || '';
  const peer = request.socket.remoteAddress;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer)
    && /^(localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/i.test(host)
    && (!request.headers.origin || request.headers.origin === `http://${host}`);
}

function send(response, status, body) {
  if (response.destroyed) return;
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function readLimited(stream, limit, signal) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of addAbortSignal(signal, stream).iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > limit) throw new AuditError(413, 'Ukuran input melebihi batas. Gunakan ZIP maksimal 25 MiB.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

async function getSource(request, signal) {
  const type = request.headers['content-type']?.split(';', 1)[0];
  if (type === 'application/zip') {
    if (Number(request.headers['content-length']) > MAX_ZIP_BYTES) {
      throw new AuditError(413, 'Gunakan ZIP maksimal 25 MiB.');
    }
    return { bytes: await readLimited(request, MAX_ZIP_BYTES, signal), repo: 'local/arsip-repo' };
  }
  if (type !== 'application/json') throw new AuditError(415, 'Pilih URL GitHub atau file ZIP.');

  const input = await readLimited(request, 2048, signal);
  let repo;
  try {
    repo = githubRepository(JSON.parse(input.toString('utf8'))?.repository);
  } catch {
    throw new AuditError(400, 'Masukkan URL GitHub yang valid.');
  }
  if (!repo) throw new AuditError(400, 'Gunakan URL seperti https://github.com/pemilik/repo.');

  const downloadSignal = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
  let response;
  try {
    response = await githubArchive(repo, downloadSignal);
  } catch {
    throw new AuditError(502, 'GitHub tidak bisa dihubungi. Coba lagi atau pilih ZIP yang sudah diunduh.');
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if (response.status === 404) throw new AuditError(404, 'Repo publik tidak ditemukan. Periksa URL atau unggah ZIP.');
    throw new AuditError(502, 'Unduhan GitHub gagal. Coba pilih ZIP dari menu Code di GitHub.');
  }
  if (Number(response.headers.get('content-length')) > MAX_ZIP_BYTES) {
    await response.body.cancel();
    throw new AuditError(413, 'Arsip GitHub melebihi 25 MiB. Pilih ZIP berisi bagian repo yang ingin diaudit.');
  }
  const body = Readable.fromWeb(response.body);
  try {
    return { bytes: await readLimited(body, MAX_ZIP_BYTES, downloadSignal), repo, fromGithub: true };
  } catch (error) {
    body.destroy();
    if (error instanceof AuditError) throw error;
    throw new AuditError(502, 'Unduhan GitHub terputus. Coba lagi atau pilih ZIP lokal.');
  }
}

async function rustExecutable(workspace, signal) {
  try {
    const { stdout } = await runFile('cargo', [
      'build', '--quiet', '--locked', '-p', 'gitguild-cli', '--message-format=json',
    ], { cwd: workspace, signal, windowsHide: true });
    const binary = stdout.trim().split(/\r?\n/).map(line => JSON.parse(line)).find(item =>
      item.reason === 'compiler-artifact' && item.target?.name === 'gitguild-cli' && item.executable,
    )?.executable;
    if (binary) return binary;
  } catch (error) {
    if (signal.aborted) throw error;
    if (error.code === 'ENOENT') throw new AuditError(503, 'Cargo belum tersedia. Pasang toolchain Rust untuk menjalankan audit lokal.');
  }
  throw new AuditError(503, 'CLI Rust gagal dibangun. Periksa cargo build --locked -p gitguild-cli.');
}

async function auditRequest(workspace, request, signal) {
  const { bytes, repo, fromGithub } = await getSource(request, signal);
  const scratch = await mkdtemp(join(tmpdir(), 'gitguild-upload-'));
  try {
    const zip = join(scratch, 'upload.zip');
    await writeFile(zip, bytes, { flag: 'wx' });
    let target;
    try {
      target = await unpackZip(zip, join(scratch, 'source'), { unwrapRoot: fromGithub, signal });
    } catch (error) {
      if (error instanceof ArchiveError) throw new AuditError(422, error.message);
      throw error;
    }
    const binary = await rustExecutable(workspace, signal);
    const output = join(scratch, 'runs');
    try {
      await runFile(binary, ['audit', '--path', target, '--repo-id', repo, '--output-dir', output], {
        cwd: workspace, signal, windowsHide: true,
      });
      const [run] = await readdir(output);
      const replay = join(output, run, 'events.jsonl');
      if ((await stat(replay)).size > MAX_REPLAY_BYTES) throw new Error('Replay too large');
      return { eventsJsonl: await readFile(replay, 'utf8') };
    } catch (error) {
      if (signal.aborted) throw error;
      throw new AuditError(422, 'Audit Rust gagal memproses repo ini. Coba arsip dengan cakupan lebih kecil.');
    }
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}

export function localAudit() {
  let active = false;
  return {
    name: 'gitguild-local-audit',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (request.url?.split('?', 1)[0] !== '/api/audit') return next();
        if (!localRequest(request)) return send(response, 403, { error: 'Audit hanya tersedia dari browser lokal.' });
        if (request.method === 'GET') return send(response, 200, { available: true, maxZipBytes: MAX_ZIP_BYTES });
        if (request.method !== 'POST' || request.headers['x-gitguild-audit'] !== '1') {
          return send(response, 405, { error: 'Mulai audit melalui formulir GitGuild.' });
        }
        if (active) return send(response, 409, { error: 'Satu audit sedang berjalan. Coba lagi setelah selesai.' });

        active = true;
        const canceled = new AbortController();
        const timeout = AbortSignal.timeout(150000);
        response.once('close', () => { if (!response.writableEnded) canceled.abort(); });
        const signal = AbortSignal.any([timeout, canceled.signal]);
        try {
          const result = await auditRequest(server.config.root, request, signal);
          send(response, 200, result);
        } catch (error) {
          if (timeout.aborted) send(response, 504, { error: 'Audit melewati batas waktu. Coba repo yang lebih kecil.' });
          else if (error instanceof AuditError) send(response, error.status, { error: error.message });
          else send(response, 500, { error: 'Audit lokal gagal. Coba lagi.' });
        } finally {
          active = false;
          request.resume();
        }
      });
    },
  };
}
