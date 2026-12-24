import test from 'node:test'
import assert from 'node:assert/strict'
import p from '../scripts/path-privacy.cjs'

const env={USERNAME:'Test User',USERPROFILE:'C:\\Users\\Test User'}
const base='D:\\QA\\Example'
const pairs=p.roots(env,base,env.USERPROFILE+'\\.rustup\\toolchains\\stable')
function mapped(value,settings=env,roots=pairs){
 const matches=p.compileFlags(settings,roots).split('\x1f').filter(t=>t.startsWith('--remap-path-prefix=')).map(t=>t.slice('--remap-path-prefix='.length).split('=')).filter(([start])=>value.startsWith(start))
 if(!matches.length)return value
 const [from,to]=matches.at(-1)
 return to+value.slice(from.length)
}
test('spaces, slash variants, extended prefixes and drive case',()=>{
 for(const pre of ['','\\\\?\\'])for(const letter of ['C','c'])for(const sep of ['/','\\']){
  const prefix=(pre+letter+':\\Users\\Test User').replaceAll('\\',sep)
  assert.equal(mapped(prefix+sep+'.cargo'+sep+'lib.rs'),'/miq/cargo'+sep+'lib.rs')
  assert.equal(mapped(prefix+sep+'.rustup'+sep+'src'),'/miq/rustup'+sep+'src')
  assert.equal(mapped(prefix+sep+'.rustup'+sep+'toolchains'+sep+'stable'+sep+'src'),'/miq/toolchain'+sep+'src')
 }
 assert.equal(mapped(base+'\\index.html'),'/miq/source\\index.html')
})
test('custom cache paths, names outside home, preserve existing flags',()=>{
 const other={...env,CARGO_HOME:'D:\\Custom Cargo',RUSTUP_HOME:'E:\\toolchain',RUSTFLAGS:'-C opt-level=2'}
 const list=p.roots(other,base)
 assert.equal(mapped('D:\\Custom Cargo\\registry\\a.rs',other,list),'/miq/cargo\\registry\\a.rs')
 assert.equal(mapped('E:\\toolchain\\bin\\rustc.exe',other,list),'/miq/rustup\\bin\\rustc.exe')
 assert.deepEqual(p.compileFlags(other,list).split('\x1f').slice(0,2),['-C','opt-level=2'])
 assert.equal(p.compileFlags({...other,CARGO_ENCODED_RUSTFLAGS:'test arg'},list).split('\x1f')[0],'test arg')
})
test('reject missing or unsafe base',()=>{
 for(const home of ['//remote/path','C:\\','..\\test','X:\\tmp\x1farg',''])assert.throws(()=>p.roots({USERPROFILE:home},base))
})
test('redacted path classifications for Cargo and Rustup in UTF-8 and UTF-16LE',()=>{
 const s='C:\\Users\\Test User\\.cargo\\registry\\src\\file.rs\0C:\\Users\\Test User\\.rustup\\toolchains\\stable\\src\\file.rs'
 for(const encoding of ['utf8','utf16le'])for(const ofs of [0,1]){
  const b=Buffer.concat([Buffer.alloc(ofs),Buffer.from(s,encoding)])
  const flags=p.scan(b,env,pairs)
  assert.ok(['CARGO_REGISTRY','RUSTUP','SELF','LOCAL_PROFILE','LOCAL_TOOLCHAIN'].every(f=>flags.includes(f)))
  assert(!flags.includes('Test User'))
 }
})
test('mapped paths appear without account markers',()=>{
 const b=Buffer.from(mapped('C:\\Users\\Test User\\.cargo\\registry\\src\\a.rs')+'\0'+mapped('C:\\Users\\Test User\\.rustup\\toolchains\\stable\\file.rs'))
 assert.equal(p.markers(b),'cargo+toolchain')
 assert.equal(p.scan(b,env,pairs),'NONE_SEEN')
})
test('non-Latin home and workspace path',()=>{
 const cn={USERPROFILE:'C:\\Users\\测试'}
 const arr=p.roots(cn,base)
 const flags=p.scan(Buffer.from('c:/Users/测试/.cargo/registry/demo\0D:\\QA\\Example\\source'),cn,arr)
 assert.ok(flags.includes('SELF')&&flags.includes('LOCAL_SOURCE')&&!flags.includes('测试'))
})

test('both executables checked, no sensitive text, no payload claims',()=>{
 const a=Buffer.from('/miq/cargo/abc /miq/toolchain/xyz'),clean=Buffer.from('clean')
 const privatePath=Buffer.from(env.USERPROFILE+'\\.cargo\\registry\\example.rs')
 const ok=p.report(a,clean,env,pairs)
 assert.equal(ok.review,false)
 assert.match(ok.summary,/payload=UNCHECKED/)
 for(const [app,nsis] of [[a,privatePath],[privatePath,clean],[clean,clean]]){
  const result=p.report(app,nsis,env,pairs)
  assert.equal(result.review,true)
  assert.ok(!result.summary.includes('Test User')&&!result.summary.includes('example.rs'))
 }
})
