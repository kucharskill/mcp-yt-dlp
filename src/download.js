import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { execa } from 'execa';
import { resolveBinary } from 'mcp-ffmpeg-runtime';
import { extractFrames as extractVideoFrames } from 'mcp-extract-video-frames';
import lockfile from 'proper-lockfile';
import { downloadRoot } from './download-index.js';
import { createStoryboards } from './storyboard.js';
import { runYtDlpForVideo } from './yt-dlp.js';

export async function downloadVideo({ url, maxHeight, extractFrames, downloadSubtitles = true, subtitleLanguages = ['all', '-live_chat'], ...frameOptions }, signal) {
  const { command: ffmpeg } = await resolveBinary('ffmpeg');
  const { command: ffprobe } = await resolveBinary('ffprobe');
  if (dirname(ffmpeg) !== dirname(ffprobe)) throw new Error('FFmpeg and FFprobe must be provided from the same directory.');
  signal?.throwIfAborted();
  const hash = createHash('md5').update(url).digest('hex');
  const directory = resolve(downloadRoot, hash);
  // yt-dlp expands environment variables in Windows paths independently of the shell.
  const outputPath = process.platform === 'win32' ? directory.replaceAll('%', '%%') : directory;
  await mkdir(directory, { recursive: true });
  const release = await lockfile.lock(directory);

  try {
    const quality = maxHeight === undefined ? 'best' : `${maxHeight}p`;
    const args = [
      '--no-simulate', '--no-progress', '--no-overwrites',
      '--ffmpeg-location', dirname(ffmpeg),
      '--no-write-subs', '--no-write-auto-subs',
      '--paths', outputPath,
      '--windows-filenames', '--output', `%(title).80s [%(id).40s] ${quality}.%(ext)s`,
      '--print', 'after_move:{"videoPath":%(filepath)j,"subtitles":%(requested_subtitles|{})j}',
    ];
    if (maxHeight !== undefined) {
      const height = `[height<=${maxHeight}]`;
      args.push('--format', `bv*${height}+ba/b${height}/bv${height}`);
    }

    const { stdout } = await runYtDlpForVideo(url, args, { signal, timeout: 0 });
    if (!stdout.trim()) {
      throw new Error('yt-dlp finished without downloading a video.');
    }
    const { videoPath } = JSON.parse(stdout);
    const files = new Set((await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isFile()).map(entry => entry.name));
    const isDownloadedFile = path => path && dirname(path) === directory && files.has(basename(path));
    if (!isDownloadedFile(videoPath)) {
      throw new Error('yt-dlp did not report a video file in the download directory.');
    }

    const warnings = [];
    let subtitlePaths = [];
    if (downloadSubtitles) {
      try {
        const { stdout } = await runYtDlpForVideo(url, [
          '--skip-download', '--no-simulate', '--no-progress', '--no-overwrites',
          '--write-subs', '--write-auto-subs', '--sub-langs', subtitleLanguages.join(','),
          '--extractor-args', 'youtube:skip=translated_subs',
          '--retries', '0', '--fragment-retries', '0',
          '--paths', outputPath, '--windows-filenames',
          '--output', `%(title).80s [%(id).40s] ${quality}.%(ext)s`,
          '--print', 'after_video:{"subtitles":%(requested_subtitles|{})j}',
        ], { signal, timeout: 60_000 });
        const { subtitles } = JSON.parse(stdout);
        const savedFiles = new Set((await readdir(directory, { withFileTypes: true }))
          .filter(entry => entry.isFile()).map(entry => entry.name));
        subtitlePaths = Object.entries(subtitles)
          .filter(([, subtitle]) => subtitle.filepath && dirname(subtitle.filepath) === directory && savedFiles.has(basename(subtitle.filepath)))
          .map(([language, subtitle]) => ({ language, path: subtitle.filepath }));
      } catch (error) {
        signal?.throwIfAborted();
        warnings.push(`Subtitle download incomplete; video was saved. No automatic retry. ${error.stderr?.trim() || error.message}`);
      }
    }
    const frames = extractFrames
      ? await saveFrames(videoPath, directory, ffmpeg, frameOptions, signal)
      : null;
    return { directory, videoPath, subtitles: subtitlePaths, frames, warnings };
  } finally {
    await release();
  }
}

async function saveFrames(videoPath, directory, ffmpeg, { frameMode = 'changes', frameFps, frameIntervalSeconds, ...options }, signal) {
  const mode = frameMode === 'storyboard' ? 'changes' : frameMode === 'one_per_second' ? 'interval' : frameMode;
  const interval = frameIntervalSeconds ?? (frameFps === undefined ? 0 : 1 / frameFps);
  const framesDirectory = join(directory, 'frames');
  await mkdir(framesDirectory, { recursive: true });
  const output = await mkdtemp(join(framesDirectory, `${mode}-`));
  const keyframes = mode === 'keyframes';
  const sampling = keyframes
    ? `select=isnan(prev_selected_t)+gte(t-prev_selected_t\\,${interval || 1})`
    : '';
  const scale = `scale=-2:min(ih\\,${options.frameMaxHeight ?? 360})`;
  try {
    if (!keyframes) {
      const result = await extractVideoFrames(videoPath, {
        ...options, frameMode: mode, frameIntervalSeconds: interval, outputDir: output, signal,
      });
      const storyboards = await createStoryboards(result.manifest, signal);
      return { ...result, mode, storyboards };
    }
    await execa(ffmpeg, [
      '-nostdin', '-hide_banner', '-loglevel', 'error',
      ...(keyframes ? ['-skip_frame', 'nokey'] : []),
      '-i', videoPath, '-map', '0:v:0',
      '-vf', `${sampling},${scale}`,
      '-fps_mode', 'vfr', '-q:v', '2', 'frame-%06d.jpg',
    ], { cwd: output, cancelSignal: signal, windowsHide: true });
    const count = (await readdir(output)).length;
    return { directory: output, mode, count };
  } catch (error) {
    await rm(output, { recursive: true, force: true });
    throw new Error(`Frame extraction failed. The video is saved at ${videoPath}. ${error.shortMessage ?? error.message}`);
  }
}
