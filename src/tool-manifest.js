import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { optionFields } from 'mcp-extract-video-frames/options';

const { name, version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const guidance = 'Inspect and download videos with subtitles. Frame extraction is optional and should be enabled only for visual scene analysis, especially for long videos where it adds processing time and compute cost. Use low resolution and a small frame budget for an overview.';
const url = z.url({ protocol: /^https?$/ });
export const schemas = {
  inspect_video: z.object({ url }),
  download_video: z.object({
    url: url.optional(),
    downloadId: z.number().int().nonnegative().optional(),
    maxHeight: z.number().int().positive().optional().describe('Maximum downloaded video height. Omit for best quality.'),
    downloadSubtitles: z.boolean().default(true).describe('Download optional subtitles after saving the video. Subtitle failures produce warnings and do not block frames. Set false to skip.'),
    subtitleLanguages: z.array(z.string().min(1).max(100).regex(/^[^,\r\n]+$/)).min(1).max(30).default(['all', '-live_chat'])
      .describe('yt-dlp subtitle language selectors, e.g. ["pl", "en"]. Defaults to all except live chat. Select only needed languages to reduce requests.'),
    extractFrames: z.boolean().default(false).describe('Optional screenshots for visual scene analysis.'),
    frameMode: z.enum(['changes', 'interval', 'storyboard', 'one_per_second', 'keyframes']).default('changes')
      .describe('changes selects adaptive screenshots, interval distributes them across the video. storyboard and one_per_second are legacy aliases. keyframes is a legacy codec-keyframe mode.'),
    frameIntervalSeconds: optionFields.frameIntervalSeconds.optional().describe('Candidate spacing in seconds. Default 0 selects automatically.'),
    frameMaxCount: optionFields.frameMaxCount.default(24).describe('Maximum images across the whole video.'),
    frameMaxHeight: optionFields.frameMaxHeight.default(360).describe('Maximum PNG height without upscaling.'),
    frameChangeThreshold: optionFields.frameChangeThreshold.default(4.5).describe('Nearby grayscale similarity threshold. Higher removes more similar images.'),
    frameFps: z.number().min(0.001).max(60).optional().describe('Legacy sampling rate. Use frameIntervalSeconds for new calls.'),
  }).refine(value => (value.url !== undefined) !== (value.downloadId !== undefined), {
    message: 'Provide exactly one of url and downloadId.',
  }),
};
const descriptions = {
  inspect_video: 'Inspect a video URL without downloading. Returns duration, available resolutions and a downloadId.',
  download_video: 'Download a video and available subtitles to an identifiable temporary folder. Supply a URL or downloadId. ' + guidance,
};

export function getToolManifest() {
  return {
    protocol: 1,
    serverInfo: { name, version, description: guidance },
    tools: Object.entries(schemas).map(([name, schema]) => ({ name, description: descriptions[name], inputSchema: z.toJSONSchema(schema, { io: 'input' }) })),
  };
}

