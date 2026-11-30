import { schemas } from './tool-manifest.js';
export { getToolManifest } from './tool-manifest.js';
import { downloadVideo } from './download.js';
import { inspectVideo } from './yt-dlp.js';
import { getDownloadUrl, registerDownloadUrl } from './download-index.js';

export async function executeTool(name, input, signal) {
  try {
    if (!Object.hasOwn(schemas, name)) throw new Error('Unknown tool: ' + name);
    const options = schemas[name].parse(input);
    let result;
    if (name === 'inspect_video') {
      const metadata = await inspectVideo(options.url, signal);
      result = { downloadId: await registerDownloadUrl(options.url), url: options.url, ...metadata };
    } else {
      const sourceUrl = options.url ?? await getDownloadUrl(options.downloadId);
      if (!sourceUrl) throw new Error('Unknown downloadId. Call inspect_video again.');
      const { downloadId, ...downloadOptions } = options;
      const downloaded = await downloadVideo({ ...downloadOptions, url: sourceUrl }, signal);
      result = { downloadId: downloadId ?? await registerDownloadUrl(sourceUrl), ...downloaded };
    }
    return { structuredContent: result, content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error.message }] };
  }
}
