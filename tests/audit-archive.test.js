import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ArchiveError, unpackZip } from '../tools/local-audit/archive.js';

// A small deflated ZIP with sample-main/Cargo.toml and sample-main/tests/demo.rs.
const sourceZip = Buffer.from(
  'UEsDBBQAAAAIAAAAIVoAmiJvGwAAABkAAAAWAAAAc2FtcGxlLW1haW4vQ2FyZ28udG9tbIsuSEzOTkxPjeXKS8xNVbBVUC9OzC3ISVUHAFBLAwQUAAAACAAAACFaZHA1eA8AAAANAAAAGQAAAHNhbXBsZS1tYWluL3Rlc3RzL2RlbW8ucnNLy1Mozs3PTtXQVKiuBQBQSwECFAAUAAAACAAAACFaAJoibxsAAAAZAAAAFgAAAAAAAAAAAAAAAAAAAAAAc2FtcGxlLW1haW4vQ2FyZ28udG9tbFBLAQIUABQAAAAIAAAAIVpkcDV4DwAAAA0AAAAZAAAAAAAAAAAAAAAAAE8AAABzYW1wbGUtbWFpbi90ZXN0cy9kZW1vLnJzUEsFBgAAAAACAAIAiwAAAJUAAAAAAA==',
  'base64',
);

test('source ZIP supplies the repository root and preserves its relative file paths', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'gitguild-archive-test-'));
  try {
    const archive = join(workspace, 'source.zip');
    const target = join(workspace, 'files');
    await writeFile(archive, sourceZip);
    const root = await unpackZip(archive, target);
    assert.equal(root, join(target, 'sample-main'));
    assert.equal(await readFile(join(root, 'Cargo.toml'), 'utf8'), "[package]\nname = 'sample'");
    assert.equal(await readFile(join(root, 'tests', 'demo.rs'), 'utf8'), 'fn smoke() {}');
    await assert.rejects(unpackZip(archive, target), ArchiveError);
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('a non-ZIP upload receives a safe archive error', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'gitguild-archive-test-'));
  try {
    const archive = join(workspace, 'source.zip');
    await writeFile(archive, 'This is not a ZIP file.');
    await assert.rejects(unpackZip(archive, join(workspace, 'files')), {
      name: 'Error',
      message: 'ZIP tidak dapat dibaca. Pilih arsip ZIP GitHub yang valid.',
    });
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});

test('a cancelled audit stops before opening its archive', async () => {
  const reason = new Error('Cancelled test audit');
  await assert.rejects(unpackZip('source.zip', 'files', { signal: AbortSignal.abort(reason) }), (error) => error === reason);
});

test('Windows ZIP path separators are normalized before extraction', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'gitguild-archive-test-'));
  try {
    const windowsZip = Buffer.from(sourceZip);
    for (const filename of ['sample-main/Cargo.toml', 'sample-main/tests/demo.rs']) {
      const name = Buffer.from(filename);
      const windowsName = Buffer.from(filename.replaceAll('/', '\\'));
      for (let index = windowsZip.indexOf(name); index >= 0; index = windowsZip.indexOf(name, index + name.length)) {
        windowsName.copy(windowsZip, index);
      }
    }
    const archive = join(workspace, 'windows.zip');
    const target = join(workspace, 'files');
    await writeFile(archive, windowsZip);
    const root = await unpackZip(archive, target);
    assert.equal(await readFile(join(root, 'tests', 'demo.rs'), 'utf8'), 'fn smoke() {}');
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
