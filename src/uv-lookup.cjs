const {readFileSync,statSync}=require('node:fs');
const {delimiter,join,resolve,sep}=require('node:path');
for(const dir of process.env.PATH.split(delimiter)){
  if(!/[\\/]_npx[\\/][^\\/]+[\\/]node_modules[\\/]\.bin[\\/]?$/i.test(dir))continue;
  const root=resolve(dir,'..','uv-runtime');
  if(!statSync(join(root,'package.json'),{throwIfNoEntry:false}))continue;
  const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
  const bin=typeof pkg.bin==='string'?pkg.bin:pkg.bin?.['uv-runtime'];
  if(pkg.name!=='uv-runtime'||!bin)continue;
  const cli=resolve(root,bin);
  if(!cli.startsWith(root+sep)||!statSync(cli).isFile())throw Error('Unexpected uv-runtime entry point.');
  console.log(JSON.stringify({root,cli}));return;
}
throw Error('npx did not expose uv-runtime.');
