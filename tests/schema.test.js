import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { getToolManifest, schemas } from '../src/tool-manifest.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const defaults = { downloadSubtitles: true, subtitleLanguages: ['all', '-live_chat'], extractFrames: false, frameMode: 'changes', frameMaxCount: 24, frameMaxHeight: 360, frameChangeThreshold: 4.5 };

function checkInputSchema(tools) {
  const schema = tools.find(tool => tool.name === 'download_video').inputSchema;
  for (const [name, value] of Object.entries(defaults)) {
    assert.ok(!schema.required?.includes(name), `${name} must be optional on input`);
    assert.deepEqual(schema.properties[name].default, value);
  }
  assert.equal(schema.properties.frameMaxCount.minimum, 1);
  assert.equal(schema.properties.frameMaxHeight.minimum, 64);
  assert.equal(schema.properties.downloadId.minimum, 0);
  assert.ok(schema.properties.frameMode.enum.includes('storyboard'));
  assert.ok(schema.properties.frameMode.enum.includes('one_per_second'));
  assert.deepEqual(tools.find(tool => tool.name === 'inspect_video').inputSchema.required, ['url']);
}

test('download input schema keeps defaulted options optional in CLI and SDK tools/list', async () => {
  checkInputSchema(getToolManifest().tools);
  const { stdout } = await execa(process.execPath, ['cli.js', '--tool-manifest'], { cwd: root });
  checkInputSchema(JSON.parse(stdout).tools);
  for (const args of [['src/server.js'], ['cli.js', 'mcp']]) {
    const client = new Client({ name: 'input-schema-test', version: '1' });
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args, cwd: root }));
      checkInputSchema((await client.listTools()).tools);
      const result = await client.callTool({ name: 'download_video', arguments: {} });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /Provide exactly one of url and downloadId/);
    } finally { await client.close(); }
  }
});

test('download parsing retains defaults, source exclusivity, limits and aliases without media access', () => {
  for (const source of [{ url: 'https://example.com/video' }, { downloadId: 0 }]) {
    assert.deepEqual(schemas.download_video.parse(source), { ...source, ...defaults });
  }
  for (const input of [{}, { url: 'https://example.com/video', downloadId: 0 }]) {
    assert.throws(() => schemas.download_video.parse(input), /Provide exactly one of url and downloadId/);
  }
  for (const input of [{ frameMaxCount: 0 }, { frameMaxHeight: 0 }, { frameFps: 61 }, { downloadId: -1 }]) {
    assert.equal(schemas.download_video.safeParse({ downloadId: 0, ...input }).success, false);
  }
  for (const input of [{ downloadSubtitles: 'false' }, { subtitleLanguages: [] }, { subtitleLanguages: ['en,pl'] }]) {
    assert.equal(schemas.download_video.safeParse({ downloadId: 0, ...input }).success, false);
  }
  const selected = schemas.download_video.parse({ downloadId: 0, downloadSubtitles: false, subtitleLanguages: ['pl', 'en'] });
  assert.equal(selected.downloadSubtitles, false);
  assert.deepEqual(selected.subtitleLanguages, ['pl', 'en']);
  for (const frameMode of ['changes', 'interval', 'storyboard', 'one_per_second', 'keyframes']) {
    assert.equal(schemas.download_video.parse({ downloadId: 0, frameMode }).frameMode, frameMode);
  }
});
