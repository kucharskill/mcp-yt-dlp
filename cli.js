#!/usr/bin/env node
import { Command } from 'commander';
import { getToolManifest } from './src/tool-manifest.js';

async function executeTool(...args) {
  return (await import('./src/tools.js')).executeTool(...args);
}

const program = new Command().name('mcp-yt-dlp').version(getToolManifest().serverInfo.version)
  .description('Inspect and download video URLs, subtitles and optional screenshots.')
  .option('--tool-manifest', 'Print MCP tool definitions as JSON')
  .option('--execute-tool', 'Execute a JSON tool request from stdin')
  .action(async options => {
    if (options.toolManifest) return console.log(JSON.stringify(getToolManifest()));
    if (options.executeTool) {
      let input = '';
      for await (const chunk of process.stdin) {
        input += chunk;
        if (input.length > 1024 * 1024) throw new Error('Request exceeds 1 MiB.');
      }
      const request = JSON.parse(input);
      return console.log(JSON.stringify(await executeTool(request.name, request.arguments ?? {})));
    }
    await import('./src/server.js');
  });
program.command('mcp').description('Start the MCP stdio adapter').action(async () => { await import('./src/server.js'); });
program.command('inspect').argument('<url>').description('Inspect a URL without downloading')
  .action(async url => { await output('inspect_video', { url }); });
program.command('download').argument('[url]').description('Download a video with optional screenshots')
  .option('--download-id <id>', 'ID returned by inspect', Number)
  .option('--max-height <height>', 'Maximum video height', Number)
  .option('--no-download-subtitles', 'Skip optional subtitles')
  .option('--subtitle-languages <languages>', 'Comma-separated subtitle language selectors, e.g. pl,en', value => value.split(','))
  .option('--extract-frames', 'Extract optional PNG screenshots')
  .option('--frame-mode <mode>', 'changes or interval')
  .option('--frame-interval-seconds <seconds>', 'Candidate spacing, 0 is automatic', Number)
  .option('--frame-max-count <count>', 'Maximum screenshots, default 24', Number)
  .option('--frame-max-height <height>', 'Maximum screenshot height, default 360', Number)
  .option('--frame-change-threshold <value>', 'Similarity threshold, default 4.5', Number)
  .action(async (url, options) => { await output('download_video', { ...options, url }); });

async function output(name, args) {
  const result = await executeTool(name, args);
  console.log(JSON.stringify(result.structuredContent ?? result, null, 2));
  if (result.isError) process.exitCode = 1;
}

try { await program.parseAsync(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
