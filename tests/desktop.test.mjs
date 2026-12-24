import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {readBook,sourceFor,parallelSource} from "../src/scripture/library.ts";
import {fromVerses} from "../src/core/scripture.ts";
import {startEditor,travel} from "../src/core/editor.ts";
import {logicalEdit} from "../src/core/discourse.ts";
import {snapshot,readVersion} from "../src/persistence/drafts.ts";
import {serializeDocument,parseDocument,maxBytes} from "../src/core/project.ts";

const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
const json=file=>JSON.parse(read(file));

test("shared byte budget for Web, Rust, and draft snapshots",()=>{
  assert.equal(maxBytes,1048576);
  assert.match(read("src-tauri/src/files.rs"),/const LIMIT: usize = 1024 \* 1024;/);
  assert.match(read("src-tauri/src/files.rs"),/take\(\(LIMIT \+ 1\) as u64\)/);
  assert.ok(!read("src/ui/PassagePicker.tsx").includes("16384"));
});

test("M5 opens on local passage picker and keeps the original app identifier",()=>{
  assert.match(read("index.html"),/data-start="passage"/);
  const cfg=json("src-tauri/tauri.conf.json");
  assert.equal(cfg.identifier,"org.scriptureflow.app");
  assert.equal(cfg.version,json("package.json").version);
  assert.equal(cfg.version,json("package-lock.json").packages[""].version);
  assert.ok(read("src-tauri/Cargo.toml").includes('version = "'+cfg.version+'"'));
  assert.ok(read("src-tauri/Cargo.lock").replaceAll("\r\n","\n").includes('name = "miqranema"\nversion = "'+cfg.version+'"'));
  assert.deepEqual(json("src-tauri/capabilities/default.json").permissions,[]);
  const win=json("src-tauri/tauri.windows.conf.json").bundle;
  assert.deepEqual(win.targets,["nsis"]);
  assert.equal(win.windows.nsis.installMode,"currentUser");
  assert.ok(win.windows.nsis.languages.includes("SimpChinese"));
});
test("valid desktop icon set and multiple ICO sizes",()=>{
  const data=file=>readFileSync(new URL("../src-tauri/icons/"+file,import.meta.url));
  const ico=data("icon.ico");
  assert.equal(ico.readUInt32LE(0),65536);
  const sizes=new Set();
  for(let i=0;i<ico.readUInt16LE(4);i++){
    const offset=6+i*16;
    sizes.add(ico[offset]||256);
    assert.ok(ico.readUInt32LE(offset+12)+ico.readUInt32LE(offset+8)<=ico.length);
  }
  for(const size of [16,32,256])assert.ok(sizes.has(size));
  for(const [f,size] of [["32x32.png",32],["128x128.png",128],["128x128@2x.png",256]]){
    const png=data(f);
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
  }
  assert.equal(data("icon.icns").subarray(0,4).toString(),"icns");
});
for(const count of [80,176])test("Psalm 119 · "+count+" verses · all three editions and round trip",async()=>{
  const base=sourceFor("zh",(await readBook("zh","PSA"))[118].slice(0,count));
  let e=startEditor(fromVerses("诗篇 119",base,"ps119"));
  for(const lang of ["he","en"]){
    const source=await parallelSource(base,lang);
    e=logicalEdit(e,{type:"addColumn",source}).editor;
  }
  const text=serializeDocument(e.project);
  assert.ok(Buffer.byteLength(text)>65536 && Buffer.byteLength(text)<maxBytes);
  assert.equal(e.project.analyses[1].alignments.length,count*2);
  assert.deepEqual(parseDocument(text),e.project);
  assert.deepEqual(readVersion(snapshot(e.project,true)),e.project);
  assert.equal(travel(e,"undo").project.sources.length,2);
  const n=logicalEdit(e,{type:"group",first:0,last:1});
  assert.ok(n.focus);
  const note=logicalEdit(n.editor,{type:"note",id:n.focus,text:"אֲנִי · ἀγάπη"}).editor;
  assert.deepEqual(parseDocument(serializeDocument(note.project)),note.project);
});

test("Miqranema identity covers the web, desktop, project downloads and printed pages",()=>{
  const cfg=json("src-tauri/tauri.conf.json");
  assert.equal(cfg.productName,"Miqranema");
  assert.equal(cfg.app.windows[0].title,"Miqranema · 经绎");
  assert.ok(read("index.html").includes("<title>"+cfg.app.windows[0].title+"</title>"));
  for(const file of ["src/ui/AppMenu.tsx","src/ui/PhraseWorkbench.tsx","src/layout/report.ts","src/ui/ReadingProof.tsx"]){
    const text=read(file);
    assert.match(text,/Miqranema.*经绎/,file);
    assert.doesNotMatch(text,/ScriptureFlow|经流/,file);
  }
  for(const file of ["src/persistence/files.ts","src-tauri/src/files.rs"])
    assert.ok(read(file).includes("Miqranema.sflow"),file);
  assert.ok(read("src/ui/Report.tsx").includes("Miqranema-"));
  assert.equal(json("package.json").name,"miqranema");
  assert.equal(json("package-lock.json").packages[""].name,"miqranema");
  assert.ok(read("src-tauri/Cargo.toml").includes('name = "miqranema"'));
  assert.ok(read("tests/browser-safety.mjs").includes('"miqranema.exe"'));
});

test("the new display name preserves existing drafts and preference namespaces",()=>{
  assert.ok(read("src/persistence/drafts.ts").includes('"org.scriptureflow.projects"'));
  assert.ok(read("src/preferences/storage.ts").includes('"scriptureflow.preferences.v1"'));
  assert.ok(read("src/ui/DraftLibrary.tsx").includes('"scriptureflow.local-drafts.v1"'));
});
