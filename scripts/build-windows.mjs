import privacy from "./path-privacy.cjs";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {copyFileSync,constants,lstatSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";

const files=["package.json","package-lock.json","tsconfig.json","tsconfig.node.json","vite.config.ts",
  "index.html","src","tests","scripts","Build-Windows.cmd","public","src-tauri/Cargo.lock","src-tauri/Cargo.toml",
  "src-tauri/tauri.conf.json","src-tauri/tauri.windows.conf.json","src-tauri/build.rs","src-tauri/src",
  "src-tauri/icons","src-tauri/Miqranema.svg","src-tauri/capabilities","src-tauri/permissions"];
function plain(path) {
  const s=lstatSync(path);
  if(s.isSymbolicLink()||(!s.isDirectory()&&!s.isFile()))throw Error("Unexpected file type: "+path);
  return s;
}
function directory(path) {
  if(!plain(path).isDirectory())throw Error("Expected directory: "+path);
}
function copy(from,to) {
  if(plain(from).isFile())return copyFileSync(from,to,constants.COPYFILE_EXCL);
  mkdirSync(to);
  for(const child of readdirSync(from)){
    if(/(?:\.local|\.sflow|\.log|\.zip|\.patch)$/i.test(child)||[".git","node_modules","target","dist"].includes(child))continue;
    copy(join(from,child),join(to,child));
  }
}
export function stageSource(root) {
  directory(root);
  directory(join(root,"src-tauri"));
  const base=join(root,"build.local");
  mkdirSync(base,{recursive:true});
  directory(base);
  const stage=mkdtempSync(join(base,"run-"));
  mkdirSync(join(stage,"src-tauri"));
  for(const file of files)copy(join(root,file),join(stage,file));
  return stage;
}
function hash(path){
  if(!plain(path).isFile())throw Error("Expected file: "+path);
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}
function checkPE(path) {
  if(!plain(path).isFile())throw Error("Missing Windows binary");
  const b=readFileSync(path);
  if(b.length<64||b.readUInt16LE()!==0x5a4d)throw Error("Invalid executable: "+path);
  const pos=b.readUInt32LE(60);
  if(pos+6>b.length||b.readUInt32LE(pos)!==0x4550)throw Error("Invalid PE: "+path);
  return b.readUInt16LE(pos+4);
}
export function collect(stage){
  const release=join(stage,"src-tauri","target","release");
  const nsis=join(release,"bundle","nsis");
  const candidates=readdirSync(nsis).filter(x=>/\.exe$/i.test(x));
  if(candidates.length!==1)throw Error("Expected exactly one NSIS installer");
  const app=join(release,"miqranema.exe");
  const installer=join(nsis,candidates[0]);
  if(checkPE(app)!==0x8664)throw Error("Expected x64 application");
  checkPE(installer);
  const out=join(stage,"Output");
  mkdirSync(out);
  const sums=[];
  for(const [src,name] of [[app,"Miqranema.exe"],[installer,candidates[0]]]){
    const dest=join(out,name);
    const expected=hash(src);
    copyFileSync(src,dest,constants.COPYFILE_EXCL);
    if(hash(dest)!==expected)throw Error("Copy mismatch");
    sums.push(expected+"  "+name);
  }
  writeFileSync(join(out,"SHA256SUMS.txt"),sums.join("\r\n")+"\r\n",{flag:"wx"});
  return out;
}

export function run(root) {
  if(process.platform!=="win32"||process.arch!=="x64"||Number(process.versions.node.split(".")[0])<24)
    throw Error("Use Windows x64 with Node.js x64 >= 24.");
  let cwd=root;
  const env={...process.env};
  function exec(command,args,capture=false) {
    console.log(">",command,...args);
    const r=spawnSync(command,args,{cwd,env,stdio:capture?["ignore","pipe","inherit"]:"inherit",encoding:"utf8"});
    if(r.error)throw r.error;
    if(r.status!==0)throw Error(command+" stopped ("+(r.status??r.signal)+")");
    return r.stdout;
  }
  const npm=(...args)=>exec(process.env.ComSpec||"cmd.exe",["/d","/c","npm.cmd",...args]);
  npm("--version");
  if(!/^host: x86_64-pc-windows-msvc\s*$/m.test(exec("rustc",["-vV"],true)))
    throw Error("Rust x86_64-pc-windows-msvc is required.");
  exec("cargo",["--version"]);
  const sysroot=exec("rustc",["--print","sysroot"],true).trim();
  if(!sysroot)throw Error("Rust sysroot unavailable");
  const prefixes=privacy.roots(env,root,sysroot);
  env.CARGO_ENCODED_RUSTFLAGS=privacy.compileFlags(env,prefixes);
  delete env.RUSTFLAGS;
  cwd=stageSource(root);
  console.log("Build folder:",cwd);
  env.CARGO_TARGET_DIR=join(cwd,"src-tauri","target");
  delete env.CARGO_BUILD_TARGET;
  const locks=["package-lock.json","src-tauri/Cargo.lock"].map(x=>join(cwd,x));
  const initial=locks.map(hash);
  npm("ci","--include=dev","--include=optional","--prefer-offline","--ignore-scripts","--no-audit","--no-fund");
  npm("run","lint");
  npm("run","typecheck");
  npm("test");
  exec("cargo",["test","--locked","--manifest-path","src-tauri/Cargo.toml","--lib","files::tests::"]);
  exec(process.execPath,["node_modules/@tauri-apps/cli/tauri.js","build","--ci","--bundles","nsis","--","--locked"]);
  if(locks.some((path,i)=>hash(path)!==initial[i]))throw Error("Dependency lock changed");
  const out=collect(cwd);
  const setup=readdirSync(out).find(n=>/\.exe$/i.test(n)&&n!=="Miqranema.exe");
  if(!setup)throw Error("Missing installer");
  const paths=privacy.report(readFileSync(join(out,"Miqranema.exe")),readFileSync(join(out,setup)),env,prefixes);
  console.log(paths.summary);
  if(paths.review)throw Error("Path review required. Keep build output private.");
  console.log("M5_BUILD_OK\n"+out);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try{run(fileURLToPath(new URL("../",import.meta.url)));}
  catch(e){console.error("STOP:",e.message);process.exitCode=1;}
}
