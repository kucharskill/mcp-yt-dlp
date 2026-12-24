import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { writeFile, mkdir, mkdtemp, readFile, readdir, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { dirname, delimiter, resolve, join } from 'node:path';
import { execa } from 'execa';
import { resolveBinary } from 'mcp-ffmpeg-runtime';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = resolve(import.meta.dirname, '..');

test('CLI and MCP expose extraction options and reject invalid requests', async () => {
  const { stdout } = await execa(process.execPath, ['cli.js', '--tool-manifest'], { cwd: root });
  const manifest = JSON.parse(stdout);
  const schema = manifest.tools.find(tool => tool.name === 'download_video').inputSchema;
  assert.equal(schema.properties.frameMaxCount.default, 24);
  assert.equal(schema.properties.frameMaxHeight.default, 360);
  for (const name of ['frameIntervalSeconds', 'frameChangeThreshold']) assert.ok(schema.properties[name]);
  const client = new Client({ name: 'validation-test', version: '1' });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(root, 'src/server.js')] }));
    assert.equal((await client.listTools()).tools.length, 2);
    const reply = await client.callTool({ name: 'download_video', arguments: { frameMaxCount: 0 } });
    assert.equal(reply.isError, true);
  } finally { await client.close(); }
});

test('download, persistent ID, runtime FFmpeg, shared extraction and contact sheets', { timeout: 120000 }, async () => {
  await mkdir(join(root, '.tmp'), { recursive: true });
  const directory = await mkdtemp(join(root, '.tmp', 'media & Ω-'));
  const { command } = await resolveBinary('ffmpeg');
  const video = join(directory, 'fixture.mp4');
  await execa(command, ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=160x120:rate=10', '-t', '3', '-c:v', 'libx264', video]);
  const data = await readFile(video);
  const fixture = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': data.length });
    response.end(request.method === 'HEAD' ? undefined : data);
  });
  await new Promise(done => fixture.listen(0, '127.0.0.1', done));
  const env = { ...process.env, TEMP: directory, TMP: directory, TMPDIR: directory };
  if (process.platform === 'win32') {
    for (const key of Object.keys(env)) if (/^UV_/i.test(key) || /^path$/i.test(key)) delete env[key];
    env.PATH = [dirname(process.execPath), join(process.env.SystemRoot, 'System32')].join(delimiter);
  }
  const invoke = async request => {
    const { stdout } = await execa(process.execPath, [join(root, 'cli.js'), '--execute-tool'], { input: JSON.stringify(request), env });
    const result = JSON.parse(stdout);
    assert.ok(!result.isError, JSON.stringify(result));
    return result.structuredContent;
  };
  try {
    const url = 'http://127.0.0.1:' + fixture.address().port + '/video.mp4';
    const info = await invoke({ name: 'inspect_video', arguments: { url } });
    assert.equal(info.downloadId, 0);
    for (const frameMode of ['changes', 'interval', 'storyboard', 'keyframes']) {
      const result = await invoke({ name: 'download_video', arguments: {
        downloadId: info.downloadId, extractFrames: true, frameMode,
        frameMaxCount: 3, frameMaxHeight: 120, frameIntervalSeconds: 0.2,
      } });
      assert.equal((await stat(result.videoPath)).size, data.length);
      assert.ok(result.frames.count > 0);
      if (frameMode !== 'keyframes') {
        assert.ok(result.frames.count <= 3);
        const manifest = JSON.parse(await readFile(result.frames.manifest, 'utf8'));
        assert.ok(manifest.frames.every(frame => frame.sourceSeconds >= 0 && frame.file.endsWith('.png')));
        assert.equal(result.frames.storyboards.length, 1);
        await stat(result.frames.storyboards[0]);
      }
    }
    const noFrames = await invoke({ name: 'download_video', arguments: { downloadId: 0 } });
    assert.equal(noFrames.frames, null);
    const percentDirectory = join(directory, 'percent %PATH%');
    await mkdir(percentDirectory);
    const percent = await execa(process.execPath, [join(root, 'cli.js'), '--execute-tool'], {
      input: JSON.stringify({name:'download_video',arguments:{url,downloadSubtitles:false}}),
      env: {...env,TEMP:percentDirectory,TMP:percentDirectory,TMPDIR:percentDirectory},
    });
    const percentResult = JSON.parse(percent.stdout);
    assert.ok(!percentResult.isError, percent.stdout);
    assert.ok(percentResult.structuredContent.videoPath.includes('%PATH%'));
    await stat(percentResult.structuredContent.videoPath);
    assert.equal((await readdir(join(directory, 'ytdlp'))).includes('downloads.json'), true);
  } finally { fixture.close(); }
});

 test('MCP initialization and discovery do not start a child process', { timeout: 15000 }, async () => {
  await mkdir(join(root, '.tmp'), { recursive: true });
  const directory = await mkdtemp(join(root, '.tmp', 'discovery-'));
  const preload = join(directory, 'block-processes.mjs');
  await writeFile(preload, "import cp from 'node:child_process'; import {syncBuiltinESMExports} from 'node:module'; for (const key of ['spawn','spawnSync','exec','execSync','execFile','execFileSync','fork']) cp[key] = () => { throw Error('Discovery started a child process'); }; syncBuiltinESMExports();");
  for (const entry of ['src/server.js', 'cli.js']) {
    const client = new Client({ name: 'no-process-test', version: '1' });
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args: ['--import', pathToFileURL(preload).href, join(root, entry), ...(entry === 'cli.js' ? ['mcp'] : [])] }));
      assert.equal((await client.listTools()).tools.length, 2);
      assert.equal((await client.listTools()).tools.length, 2);
    } finally { await client.close(); }
  }
});
