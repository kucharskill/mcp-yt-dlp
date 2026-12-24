import { execa } from 'execa';
import { uvxCommand } from './uv-runtime.js';

const ytDlpPackage = 'yt-dlp[default]@latest';

export async function runYtDlp(args, { signal, timeout = 60_000 } = {}) {
  signal = timeout ? AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(timeout)]) : signal;
  const runtime = await uvxCommand(signal);
  try {
    return await execa(
      runtime.command,
      [...runtime.args, '--from', ytDlpPackage, 'yt-dlp', '--ignore-config', ...args],
      {
        shell: false,
        encoding: 'utf8',
        env: { PYTHONUTF8: '1' },
        maxBuffer: 16 * 1024 * 1024,
        cancelSignal: signal,
        killDescendants: true,
        stripFinalNewline: false,
        timeout,
        windowsHide: true,
      },
    );
  } catch (error) {
    const diagnostic = error.stderr ?? '';
    if (diagnostic.includes('No solution found when resolving tool dependencies')
      || (error.exitCode === 2 && !/^Usage:/m.test(diagnostic))) {
      throw new Error(
        `uvx could not prepare or run yt-dlp. Run uvx --from "${ytDlpPackage}" yt-dlp --version to install or verify it.\n${diagnostic || error.shortMessage}`,
        { cause: error },
      );
    }
    throw error;
  }
}

export function runYtDlpForVideo(url, args, options) {
  return runYtDlp([
    '--no-playlist', '--playlist-items', '1',
    '--js-runtimes', 'node',
    ...args, '--', url,
  ], options);
}

export async function inspectVideo(url, signal) {
  const { stdout } = await runYtDlpForVideo(url, [
    '--simulate', '--print',
    '{"title":%(title|null)j,"durationSeconds":%(duration|null)j,"formats":%(formats.:.{width,height,vcodec}|[])j}',
  ], { signal });
  if (!stdout.trim()) {
    throw new Error('yt-dlp did not find a video at this URL.');
  }

  const { title, durationSeconds, formats } = JSON.parse(stdout);
  const resolutions = new Map();
  for (const { width, height, vcodec } of formats) {
    if (vcodec !== 'none' && Number.isInteger(height) && height > 0) {
      const size = { width: Number.isInteger(width) && width > 0 ? width : null, height };
      resolutions.set(`${size.width}x${height}`, size);
    }
  }
  return {
    title,
    durationSeconds,
    resolutions: [...resolutions.values()].sort((a, b) => b.height - a.height || b.width - a.width),
  };
}
