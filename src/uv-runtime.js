import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';

const require=createRequire(import.meta.url);

export function uvxCommand() {
  if(process.platform!=='win32'||process.arch!=='x64') return {command:'uvx',args:[]};
  try {
    const manifest=require.resolve('uv-runtime/package.json');
    const bin=JSON.parse(readFileSync(manifest,'utf8')).bin?.['uv-runtime'];
    if(typeof bin!=='string'||!bin) throw Error('Missing uv-runtime bin entry.');
    return {command:process.execPath,args:[resolve(dirname(manifest),bin),'--preferred-runtime','local','uvx']};
  } catch(cause) {
    throw Error('Install mcp-yt-dlp with optional dependencies enabled to use uv-runtime.',{cause});
  }
}
