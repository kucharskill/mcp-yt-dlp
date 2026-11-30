import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import lockfile from 'proper-lockfile';

export const downloadRoot = resolve(tmpdir(), 'ytdlp');
const indexPath = resolve(downloadRoot, 'downloads.json');

async function readUrls() {
  const json = await readFile(indexPath, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '[]';
    throw error;
  });
  const urls = JSON.parse(json);
  if (!Array.isArray(urls) || !urls.every(url => typeof url === 'string')) {
    throw new Error(`Expected an array of URLs in ${indexPath}.`);
  }
  return urls;
}

export async function getDownloadUrl(downloadId) {
  const urls = await readUrls();
  return urls[downloadId];
}

export async function registerDownloadUrl(url) {
  await mkdir(downloadRoot, { recursive: true });
  const release = await lockfile.lock(indexPath, {
    realpath: false,
    retries: { retries: 6, minTimeout: 25, maxTimeout: 500 },
  });
  try {
    const urls = await readUrls();
    const existingId = urls.indexOf(url);
    if (existingId !== -1) return existingId;

    const downloadId = urls.length;
    urls.push(url);
    const temporaryPath = `${indexPath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, `${JSON.stringify(urls, null, 2)}\n`, { flag: 'wx' });
      await rename(temporaryPath, indexPath);
    } finally {
      await rm(temporaryPath, { force: true });
    }
    return downloadId;
  } finally {
    await release();
  }
}
