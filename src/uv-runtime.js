import {existsSync} from 'node:fs';
import {copyFile,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {execa} from 'execa';
let runtimeCli;
export function npxPath() {
  const bin=dirname(process.execPath);
  const path=[join(bin,'node_modules/npm/bin/npx-cli.js'),resolve(bin,'../lib/node_modules/npm/bin/npx-cli.js'),resolve(bin,'../share/nodejs/npm/bin/npx-cli.js'),process.env.npm_execpath&&join(dirname(process.env.npm_execpath),'npx-cli.js')].find(p=>p&&existsSync(p));
  if(!path) throw Error('Cannot locate npx. Install Node.js with npm.');
  return path;
}
export async function uvxCommand(signal) {
  if(process.platform!=='win32'||process.arch!=='x64') return {command:'uvx',args:[]};
  if(!runtimeCli){
    const cwd=await mkdtemp(join(tmpdir(),'mcp-yt-dlp-uv-'));
    try {
      await writeFile(join(cwd,'package.json'),'{"private":true}');
      await copyFile(new URL('./uv-lookup.cjs',import.meta.url),join(cwd,'lookup.cjs'));
      const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^npm_config_(package|call|workspace|workspaces|prefix|script_shell)$/i.test(key)));
      const {stdout}=await execa(process.execPath,[npxPath(),'-y','--prefer-online','--ignore-scripts','--package=uv-runtime@latest','--','node','lookup.cjs'],{cwd,env,extendEnv:false,shell:false,windowsHide:true,cancelSignal:signal,killDescendants:true,timeout:180000});
      const entry=JSON.parse(stdout);const pkg=JSON.parse(await readFile(join(entry.root,'package.json'),'utf8'));
      if(pkg.name!=='uv-runtime'||!existsSync(entry.cli))throw Error('Unexpected uv-runtime package.');
      runtimeCli=entry.cli;
    } finally {await rm(cwd,{recursive:true,force:true});}
  }
  return {command:process.execPath,args:[runtimeCli,'uvx']};
}
