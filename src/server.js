import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { getToolManifest } from './tool-manifest.js';
import { execa } from 'execa';
import { fileURLToPath } from 'node:url';

async function runCli(mode, request, signal) {
  const command = process.execPath;
  const args = [fileURLToPath(new URL('../cli.js', import.meta.url)), mode];
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^npm_config_(package|call)$/i.test(key)));
  const { stdout } = await execa(command, args, {
    input: request ? JSON.stringify(request) : undefined, env, cancelSignal: signal,
    killDescendants: true, windowsHide: true, maxBuffer: 16 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}
const manifest = getToolManifest();
const server = new Server(manifest.serverInfo, { capabilities: { tools: {} }, instructions: manifest.serverInfo.description });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: manifest.tools }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal }) => {
  try { return await runCli('--execute-tool', { name: params.name, arguments: params.arguments }, signal); }
  catch (error) { return { isError: true, content: [{ type: 'text', text: error.message }] }; }
});
await server.connect(new StdioServerTransport());
