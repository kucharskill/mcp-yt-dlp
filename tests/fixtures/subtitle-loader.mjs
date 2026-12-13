import { registerHooks } from 'node:module';
registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith('/src/yt-dlp.js')) return nextLoad(url, context);
    return { format: 'module', shortCircuit: true, source: `
      import { appendFile, copyFile, writeFile } from 'node:fs/promises';
      import { join } from 'node:path';
      export async function inspectVideo() { throw Error('Unexpected inspect'); }
      export async function runYtDlpForVideo(url, args, {signal}) {
        signal?.throwIfAborted();
        await appendFile(process.env.SUBTITLE_LOG, JSON.stringify(args)+'\\n');
        const directory = args[args.indexOf('--paths')+1];
        if (args.includes('--skip-download')) {
          if (process.env.SUBTITLE_TEST === '429') throw Object.assign(Error('subtitle rate limit'), { stderr: "ERROR: Unable to download video subtitles for 'ab': HTTP Error 429" });
          const path = join(directory, 'fixture.en.vtt');
          await writeFile(path, 'WEBVTT\\n\\n00:00.000 --> 00:01.000\\nTest\\n');
          return {stdout:JSON.stringify({subtitles:{en:{filepath:path}}})};
        }
        if (process.env.SUBTITLE_TEST === 'video-error') throw Error('Video download failed: HTTP 403');
        const path=join(directory,'fixture.mp4');
        await copyFile(process.env.SUBTITLE_FIXTURE,path);
        return {stdout:JSON.stringify({videoPath:path,subtitles:{}})};
      }
    ` };
  },
});
