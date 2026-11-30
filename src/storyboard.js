import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

function timeLabel(seconds) {
  const milliseconds = Math.round(seconds * 1000);
  const hours = Math.floor(milliseconds / 3_600_000);
  const rest = new Date(milliseconds).toISOString().slice(14, 23);
  return `${String(hours).padStart(2, '0')}:${rest}`;
}

async function renderBoard(output, frames, page) {
  const tiles = await Promise.all(frames.map(async ({ file, sourceSeconds: time }) => {
    const { data, info: { width, height } } = await sharp(join(output, file))
      .resize({ width: 280, height: 300, fit: 'inside', withoutEnlargement: true })
      .jpeg().toBuffer({ resolveWithObject: true });
    const label = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="${height - 20}" width="104" height="20" fill="black" opacity=".8"/>
      <text x="3" y="${height - 5}" fill="white" font-family="sans-serif" font-size="13">${timeLabel(time)}</text></svg>`);
    return { input: await sharp(data).composite([{ input: label }]).jpeg().toBuffer(), width, height };
  }));
  const width = Math.max(...tiles.map(tile => tile.width));
  const height = Math.max(...tiles.map(tile => tile.height));
  const columns = Math.min(4, tiles.length);
  const board = join(output, page === 0 ? 'storyboard.jpg' : `storyboard-${page + 1}.jpg`);
  await sharp({ create: { width: width * columns, height: height * Math.ceil(tiles.length / columns), channels: 3, background: '#181818' } })
    .composite(tiles.map(({ input }, i) => ({ input, left: i % columns * width, top: Math.floor(i / columns) * height })))
    .jpeg().toFile(board);
  return board;
}

export async function createStoryboards(manifest, signal) {
  const { frames } = JSON.parse(await readFile(manifest, "utf8"));
  const boards = [];
  for (let i = 0; i < frames.length; i += 12) {
    signal?.throwIfAborted();
    boards.push(await renderBoard(dirname(manifest), frames.slice(i, i + 12), i / 12));
  }
  return boards;
}
