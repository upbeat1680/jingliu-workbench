'use strict'
const path=require('node:path')
// Compiler path hints only. Never print matched strings.
const win=path.win32
function validate(p){
 if(typeof p!=='string'||!(/^[A-Za-z]:[\\/]/.test(p))||p.length<4||/[\x00-\x1f]/.test(p)||win.normalize(p)===win.parse(p).root)throw Error('PATH_FORMAT')
 return win.normalize(p).replace(/\\+$/,'')
}
function roots(env,base,sysroot){
 const home=validate(env.USERPROFILE)
 const pairs=[[home,'/miq/profile'],[validate(env.CARGO_HOME||win.join(home,'.cargo')),'/miq/cargo'],
 [validate(env.RUSTUP_HOME||win.join(home,'.rustup')),'/miq/rustup'],
 [validate(base),'/miq/source']]
 if(sysroot)pairs.push([validate(sysroot),'/miq/toolchain'])
 return pairs.sort((a,b)=>a[0].length-b[0].length)
}
function compileFlags(env,pairs){
 // Cargo's encoded flags separate arguments with ASCII Unit Separator.
 const flags=env.CARGO_ENCODED_RUSTFLAGS?env.CARGO_ENCODED_RUSTFLAGS.split('\x1f'):(env.RUSTFLAGS||'').split(/\s+/).filter(Boolean)
 const maps=new Map()
 for(const [raw,label] of pairs){
  const p=validate(raw)
  for(const drive of [p[0].toUpperCase(),p[0].toLowerCase()]){
   const normal=drive+p.slice(1)
   for(const from of [normal,'\\\\?\\'+normal]){
    for(const v of [from,from.replaceAll('\\','/')]) maps.set(v,label)
   }
  }
 }
 for(const [from,to] of maps)flags.push('--remap-path-prefix='+from+'='+to)
 const encoded=flags.join('\x1f')
 if(encoded.length>20000)throw Error('FLAG_LENGTH')
 return encoded
}
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
function inspect(b,env){
 const candidates=[env.USERNAME,env.USERPROFILE&&path.win32.basename(env.USERPROFILE)].filter(Boolean)
 const flags=new Set()
 function capture(text,raw){
  const re=/[a-z]:[\\/]+(?:users|documents and settings)[\\/]+([^\\/\x00\r\n]{1,80})[\\/]|\/(?:home|Users)\/([^/\x00\r\n]{1,80})\//gi
  for(const match of text.matchAll(re)){
   const end=match.index+match[0].length
   const rest=text.slice(end,end+180).replaceAll('\\','/').replace(/^\/+/, '').split(/[\x00\r\n]/,1)[0]
   const s=match[1]||match[2]
   const segment=raw?Buffer.from(s,'latin1').toString('utf8'):s
   if(candidates.some(name=>same(name,segment)||same(name,s))) flags.add('SELF')
   else if(/^(public|default|all users|default user)$/i.test(segment))flags.add('COMMON')
   else flags.add('UNKNOWN')
   if(/^\.cargo\/registry\//i.test(rest))flags.add('CARGO_REGISTRY')
   else if(/^\.cargo\//i.test(rest))flags.add('CARGO')
   else if(/^\.rustup\//i.test(rest))flags.add('RUSTUP')
   else if(/^appdata\/local\/temp\//i.test(rest))flags.add('TEMP')
   else if(/^appdata\//i.test(rest))flags.add('APPDATA')
   else if(/^(desktop|documents|downloads)\//i.test(rest))flags.add('USER_FOLDER')
   else flags.add('OTHER')
   if(/\.pdb\b/i.test(rest))flags.add('PDB')
  }
 }
 capture(b.toString('latin1'),true)
 capture(b.toString('utf16le'),false)
 capture(b.subarray(1).toString('utf16le'),false)
 return [...flags].sort().join('+')||'NO_MATCH'
}
function scan(b,env,pairs){
 const hits=new Set()
 const result=inspect(b,env)
 if(result!=='NO_MATCH')for(const k of result.split('+'))hits.add(k)
 const needles=pairs.map(([p,label])=>[p.replaceAll('\\','/').toLowerCase(),label.slice(5).toUpperCase()])
 function visit(text){
  const norm=text.toLowerCase().replace(/\\/g,'/').replace(/\/{2,}/g,'/')
  for(const [prefix,kind] of needles)if(norm.includes(prefix+'/')||norm.includes(prefix+'\0'))hits.add('LOCAL_'+kind)
  if(/[a-z]:\/(?:users|documents and settings)\/[^\/\x00-\x1f]{1,250}\//i.test(norm)&&result==='NO_MATCH')hits.add('OTHER_PROFILE')
 }
 visit(b.toString('utf8'))
 visit(b.toString('utf16le'))
 visit(b.subarray(1).toString('utf16le'))
 return [...hits].sort().join('+')||'NONE_SEEN'
}
function markers(b){
 const text=b.toString('latin1')
 return ['cargo','rustup','toolchain','profile','source'].filter(x=>text.includes('/miq/'+x)).join('+')||'UNSEEN'
}
function report(app,installer,env,pairs){
 const exe=scan(app,env,pairs), nsis=scan(installer,env,pairs), map=markers(app)
 const review=exe!=='NONE_SEEN'||nsis!=='NONE_SEEN'||map==='UNSEEN'
 return {review,summary:'MIQ_PATH app='+exe+' installer='+nsis+' map='+map+' paths='+(review?'REVIEW':'NO_HINTS')+' payload=UNCHECKED'}
}
module.exports={roots,compileFlags,scan,markers,report}
