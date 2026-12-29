// Build an isolated static worker. Network assets must match the pinned release.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,copyFileSync,mkdirSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const cwd=mkdtempSync(join(tmpdir(),'qy-voice-'));
const dst=resolve('assets/arabic-v1');
const src=fileURLToPath(new URL('./',import.meta.url));
const local=process.env.QY_SPEECH_SOURCE;
const repo='https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX/resolve/';
const revision='bbac0f1e6b001bfae89871be366a4b000180deb2';
async function obtain(name,urls,sha){
 for(const url of urls){
  try{
   const f=local&&join(local,name);
   const file=join(cwd,name);
   if(f&&existsSync(f))copyFileSync(f,file);
   else execFileSync('curl',['-fsSL','--max-time','90','--retry','2',url,'-o',file],{stdio:'inherit'});
   if(createHash('sha256').update(readFileSync(file)).digest('hex')!==sha)throw Error('Digest mismatch');
   return file;
  }catch(e){console.warn('Arabic voice asset unavailable',name,e.message.slice(0,60));}
 }
 throw Error('Cannot verify '+name);
}
try{
 mkdirSync(dst,{recursive:true});
 for(const n of ['package.json','package-lock.json','worker.js'])copyFileSync(join(src,n),join(cwd,n));
 const source=await obtain('src.tar.gz',['https://codeload.github.com/Oddadmix/nabra-tts/tar.gz/16b5281ce61993df3526740990cf845a3f3036f4'],'b243fa82f262cd50e779eb3d4ee3e6ad5e103c97331859c5affc9eba7e0e2c52');
 execFileSync('tar',['xzf',source,'--strip-components=1','--wildcards','*/src/*','*/LICENSE','*/THIRD_PARTY_NOTICES.md','*/espeak/*'],{cwd});
 for(const [file,item,out,hash] of [
 ['model','onnx/model_fp16.onnx','model.bin','cafb38ee0d39629c1e228fd7f120bb8dbec896342880f3ac8318cfc10e3f19ff'],
 ['sample','voices/af_msa.bin','msa.bin','129d447a7c9bdce1d5b6cb5ecb789bbfd9f427b7775131a97dfa5638583b3b92']]){
  const url=[revision,'main'].map(ref=>repo+ref+'/'+item);
  copyFileSync(await obtain(file,url,hash),join(dst,out));
 }
 execFileSync('npm',['ci','--no-audit','--no-fund','--ignore-scripts','--include=optional'],{cwd,stdio:'inherit'});
 const lib=join(cwd,'node_modules/onnxruntime-web/dist');
 const ort=join(lib,'ort.wasm.min.mjs');
 execFileSync(join(cwd,'node_modules/.bin/esbuild'),['worker.js','--bundle','--platform=browser','--format=esm','--target=es2022','--external:node:*','--minify','--alias:onnxruntime-web='+ort,'--outfile='+join(dst,'reader.js')],{cwd,stdio:'inherit'});
 for(const suffix of ['mjs','wasm']){
  const name='ort-wasm-simd-threaded.'+suffix;
  copyFileSync(join(lib,name),join(dst,name));
 }
 for(const [name,out] of [['LICENSE','LICENSE.txt'],['THIRD_PARTY_NOTICES.md','notices.txt']])copyFileSync(join(cwd,name),join(dst,out));
 copyFileSync(join(src,'GPL-3.txt'),join(dst,'GPL-3.txt'));
 writeFileSync(join(dst,'notices.txt'),readFileSync(join(src,'credits.txt')),{flag:'a'});
 copyFileSync(source,join(dst,'nabra-source.tar.gz'));
 writeFileSync(join(dst,'versions.txt'),'Nabra 7M Distill ONNX '+revision+'\nONNX Runtime Web 1.30.0 (MIT)\neSpeak NG 1.52.0 (GPL-3.0+)\n');
}finally{rmSync(cwd,{recursive:true,force:true});}
