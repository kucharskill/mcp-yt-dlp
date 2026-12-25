import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {dirname,join,delimiter} from 'node:path';
import {execa} from 'execa';
import {runYtDlp} from '../src/yt-dlp.js';
import {uvxCommand} from '../src/uv-runtime.js';

test('native uvx remains the non-Windows runtime', {skip:process.platform==='win32'}, async()=>{
  assert.deepEqual(await uvxCommand(),{command:'uvx',args:[]});
});
test('Windows bootstraps real uvx without portable PATH or UV settings and cancels native work', {skip:process.platform!=='win32'||process.arch!=='x64',timeout:240000}, async()=>{
  const saved={...process.env};
  for(const key of Object.keys(process.env))if(/^UV_/i.test(key)||/^path$/i.test(key))delete process.env[key];
  process.env.PATH=[dirname(process.execPath),join(saved.SystemRoot,'System32')].join(delimiter);
  let server;
  try{
    const runtime=uvxCommand();
    assert.equal(runtime.command,process.execPath);
    assert.deepEqual(runtime.args.slice(1),['--preferred-runtime','local','uvx']);
    assert.equal(runtime.args[0],fileURLToPath(import.meta.resolve('uv-runtime/cli.js')));
    const version=await execa(runtime.command,[...runtime.args,'--version'],{shell:false,windowsHide:true});
    assert.match(version.stdout,/^uvx \d/);
    assert.match((await runYtDlp(['--version'],{timeout:180000})).stdout,/^\d{4}\.\d{2}\.\d{2}/);
    const controller=new AbortController();let requested=false;
    server=createServer(()=>{requested=true;setTimeout(()=>controller.abort(),100);});
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const url=`http://127.0.0.1:${server.address().port}/cancel.mp4?x=one&y=%25PATH%25`;
    await assert.rejects(runYtDlp(['--simulate','--',url],{signal:controller.signal,timeout:30000}));
    assert.equal(requested,true);
    const processes=JSON.parse((await execa(join(saved.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-Command','Get-CimInstance Win32_Process | Where-Object { $_.Name -in @("node.exe","uvx.exe","uv.exe","yt-dlp.exe","python.exe") } | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress'])).stdout||'[]');
    assert.ok(![processes].flat().some(p=>p?.CommandLine?.includes(url)),'cancelled command must exit');
    await assert.rejects(runYtDlp(['--simulate','--',url],{timeout:1500}));
  }finally{
    server?.closeAllConnections();server?.close();
    for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];
    Object.assign(process.env,saved);
  }
});
