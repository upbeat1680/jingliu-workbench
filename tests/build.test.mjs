import assert from "node:assert/strict";
import test from "node:test";
import {mkdtempSync,existsSync,readFileSync,writeFileSync,mkdirSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {stageSource,collect} from "../scripts/build-windows.mjs";

function workspace(t) {
  const dir=mkdtempSync(join(tmpdir(),"sf5-build-check-"));
  t.after(()=>rmSync(dir,{recursive:true}));
  return dir;
}

test("independent builds do not stage personal projects, browser state or stale binaries",t=>{
  const root=workspace(t);
  const meta=["package.json","package-lock.json","tsconfig.json","tsconfig.node.json","vite.config.ts","index.html",
    "Build-Windows.cmd","src-tauri/Cargo.lock","src-tauri/Cargo.toml","src-tauri/tauri.conf.json","src-tauri/tauri.windows.conf.json",
    "src-tauri/build.rs","src-tauri/ScriptureFlow.svg"];
  for(const name of ["src","tests/runtime.local","tests/results.local","scripts","public","src-tauri/src",
    "src-tauri/icons","src-tauri/capabilities","src-tauri/permissions","src-tauri/target","node_modules"]){
    mkdirSync(join(root,name),{recursive:true});
  }
  const excluded=["tests/runtime.local/state","tests/results.local/stale.png","tests/test.sflow","src-tauri/test.sflow",
    "src-tauri/target/old.exe","node_modules/stale.js"];
  for(const name of [...meta,...excluded])writeFileSync(join(root,name),"sample");
  const a=stageSource(root);
  const b=stageSource(root);
  assert.notEqual(a,b);
  for(const name of meta)assert.equal(readFileSync(join(a,name),"utf8"),"sample");
  for(const name of excluded){
    assert.ok(!existsSync(join(a,name)));
    assert.equal(readFileSync(join(root,name),"utf8"),"sample");
  }
});

test("artifact checks stop on empty, malformed and ambiguous output, never overwrite",t=>{
  const root=workspace(t);
  const release=join(root,"src-tauri","target","release");
  const nsis=join(release,"bundle","nsis");
  mkdirSync(nsis,{recursive:true});
  assert.throws(()=>collect(root),/exactly one/);
  const sample=Buffer.alloc(256);
  sample.writeUInt16LE(0x5a4d);sample.writeUInt32LE(96,60);
  sample.writeUInt32LE(0x4550,96);sample.writeUInt16LE(0x8664,100);
  writeFileSync(join(release,"scriptureflow.exe"),sample);
  const installer=join(nsis,"sample-setup.exe");
  writeFileSync(installer,"not a PE header");
  assert.throws(()=>collect(root),/Invalid executable/);
  sample.writeUInt16LE(0x14c,100);
  writeFileSync(installer,sample);
  const out=collect(root);
  const sums=readFileSync(join(out,"SHA256SUMS.txt"),"utf8");
  assert.match(sums,/^[0-9a-f]{64}  ScriptureFlow\.exe\r\n[0-9a-f]{64}  sample-setup\.exe\r\n$/);
  assert.throws(()=>collect(root),/EEXIST/);
  writeFileSync(join(nsis,"other.exe"),sample);
  assert.throws(()=>collect(root),/exactly one/);
  assert.equal(readFileSync(join(out,"SHA256SUMS.txt"),"utf8"),sums);
});
