import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';

export const ZIP_MAX_ENTRIES = 5_000;
export const ZIP_MAX_EXPANDED_BYTES = 32 * 1024 * 1024;

const WINDOWS_DEVICES = /^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9\u00b9\u00b2\u00b3])$/i;

export class ArchiveError extends Error {}

function nextEntry(zip) {
  return new Promise((resolveEntry, reject) => {
    const cleanup = () => {
      zip.off('entry', onEntry);
      zip.off('end', onEnd);
      zip.off('error', onError);
    };
    const onEntry = (entry) => {
      cleanup();
      resolveEntry(entry);
    };
    const onEnd = () => onEntry(null);
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    zip.once('entry', onEntry);
    zip.once('end', onEnd);
    zip.once('error', onError);
    zip.readEntry();
  });
}

function describeEntry(entry) {
  const directory = entry.fileName.endsWith('/');
  const name = directory ? entry.fileName.slice(0, -1) : entry.fileName;
  const parts = name.split('/');
  if (name.length > 1024 || parts.some((part) => {
    const stem = part.split('.')[0].trimEnd();
    return !part || part.length > 255 || /[. ]$/.test(part)
      || /[\\<>:"|?*\u0000-\u001f\u007f]/u.test(part) || WINDOWS_DEVICES.test(stem);
  })) {
    throw new ArchiveError('ZIP memuat nama berkas atau direktori yang tidak didukung.');
  }

  const attributes = entry.externalFileAttributes;
  const unixType = (attributes >>> 16) & 0o170000;
  const expectedType = directory ? 0o040000 : 0o100000;
  if ((unixType !== 0 && unixType !== expectedType) || (attributes & 0x408)
      || (!directory && (attributes & 0x10)) || (directory && entry.uncompressedSize !== 0)) {
    throw new ArchiveError('ZIP harus berisi file dan direktori biasa.');
  }
  return { directory, parts };
}

async function prepareEntry(root, { directory, parts }, paths) {
  let location = root;
  let name = '';
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const leaf = index === parts.length - 1;
    const isDirectory = !leaf || directory;
    location = join(location, part);
    name = index === 0 ? part : `${name}/${part}`;
    // Compare names portably before creating anything at the path.
    const key = name.normalize('NFC').toUpperCase();
    const existing = paths.get(key);
    if (existing) {
      if (existing.name !== name || existing.directory !== isDirectory || (leaf && existing.explicit)) {
        throw new ArchiveError('ZIP memuat path yang duplikat atau bertabrakan.');
      }
      if (leaf) existing.explicit = true;
      continue;
    }
    if (paths.size >= ZIP_MAX_ENTRIES) {
      throw new ArchiveError('ZIP dibatasi hingga 5.000 file dan direktori.');
    }
    if (isDirectory) await mkdir(location, { mode: 0o700 });
    paths.set(key, { name, directory: isDirectory, explicit: leaf });
  }
  return location;
}

export async function unpackZip(archivePath, targetDir, { unwrapRoot = false, signal } = {}) {
  const root = resolve(targetDir);
  let zip;
  let closed;
  let closing = false;
  try {
    signal?.throwIfAborted();
    // Normalize Windows ZIP separators before validating the entry paths.
    zip = await yauzl.openPromise(archivePath, { autoClose: false, strictFileNames: false, validateEntrySizes: true });
    let archiveError;
    closed = new Promise((done) => {
      zip.once('close', done);
      zip.on('error', (error) => {
        archiveError = error;
        if (closing) done();
      });
    });
    signal?.throwIfAborted();
    if (zip.entryCount > ZIP_MAX_ENTRIES) {
      throw new ArchiveError('ZIP dibatasi hingga 5.000 file dan direktori.');
    }
    await mkdir(root, { mode: 0o700 });

    const paths = new Map();
    const topLevels = new Map();
    let bytes = 0;
    let files = 0;
    while (!archiveError) {
      signal?.throwIfAborted();
      const entry = await nextEntry(zip);
      if (!entry) break;
      const description = describeEntry(entry);
      bytes += entry.uncompressedSize;
      if (!Number.isSafeInteger(bytes) || bytes > ZIP_MAX_EXPANDED_BYTES) {
        throw new ArchiveError('Isi ZIP dibatasi hingga 32 MiB setelah dibuka.');
      }
      if (entry.isEncrypted() || ![0, 8].includes(entry.compressionMethod)) {
        throw new ArchiveError('ZIP terenkripsi atau memakai kompresi yang tidak didukung.');
      }
      const location = await prepareEntry(root, description, paths);
      const { directory, parts } = description;
      topLevels.set(parts[0], directory || parts.length > 1);
      if (!directory) {
        const stream = await zip.openReadStreamPromise(entry);
        await pipeline(stream, createWriteStream(location, { flags: 'wx', mode: 0o600 }), { signal });
        files += 1;
      }
    }
    if (archiveError) throw archiveError;
    signal?.throwIfAborted();
    if (!files) throw new ArchiveError('ZIP tidak memuat file yang bisa diaudit.');

    // GitHub source ZIPs wrap repository contents in a single named directory.
    const [[firstName, firstIsDirectory]] = topLevels;
    if (topLevels.size === 1 && firstIsDirectory && (unwrapRoot || /-[A-Za-z0-9]/u.test(firstName))) {
      return join(root, firstName);
    }
    return root;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof ArchiveError) throw error;
    throw new ArchiveError('ZIP tidak dapat dibaca. Pilih arsip ZIP GitHub yang valid.');
  } finally {
    if (zip) {
      closing = true;
      zip.close();
      await closed;
    }
  }
}
