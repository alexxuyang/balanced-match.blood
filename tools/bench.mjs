// node tools/bench.mjs <balanced-match package> <find-matching-bracket crate>
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,cpSync,writeFileSync,rmSync,readFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir,cpus,release} from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'

const pkg=resolve(process.argv[2])
const crate=resolve(process.argv[3])
const {balanced,range}=await import(pathToFileURL(join(pkg,'dist/esm/index.js')))
const cases=[
  ['simple',['pre{value}post']],
  ['nested',['pre{in{nested}end}post']],
  ['siblings',['pre{a}{b}{c}post']],
  ['unicode',['中文😀{你好{世界}🌙}尾']],
  ['tags',['pre<b>outer<b>inner</b></b>post'],'<b>','</b>'],
  ['template',['pre{{name}}post'],'{{','}}'],
  ['same',['pre___value___post'],'___','___'],
  ['partial',['pre{first{second}tail'],'{','}',false],
  ['deep-1000',[['{',1000],'v',['}',1000]]],
  ['deep-10000',[['{',10000],'v',['}',10000]]],
  ['mixed-10000',[['{abc',10000],['xyz}',10000]]],
  ['long-prefix',[['x',65536],'{v}']],
  ['long-body',['{',['x',65536],'}']],
  ['long-tail',['{v}',['x',65536]]],
  ['no-open',[['x',65536]]],
  ['no-close',['{',['x',65536]]]
].map(([name,parts,a='{',b='}',rust=a==='{'&&b==='}'],id)=>{
  const input=parts.map(p=>Array.isArray(p)?p[0].repeat(p[1]):p).join('')
  const texts=['','z','zz','zzz'].map(p=>Buffer.from(p+input).toString())
  return {id,name,parts,a,b,rust,texts}
})

function nodeBatch(c,mode,n) {
  const {a,b,texts}=c
  let sum=0
  const t=process.hrtime.bigint()
  for(let i=0;i<n;i++) {
    if(mode) {
      const m=balanced(a,b,texts[i%4])
      if(m) sum+=1+m.start+m.end+m.pre.length+m.body.length+m.post.length
    } else {
      const m=range(a,b,texts[i%4])
      if(m) sum+=1+m[0]+m[1]
    }
  }
  return [Number(process.hrtime.bigint()-t),sum]
}

if(process.argv[4]==='node') {
  for(const c of cases) for(const mode of [0,1]) {
    let n=16
    for(let j=0;j<19;j++){
      const [ns,sum]=nodeBatch(c,mode,n)
      if(j>=8) console.error('time',c.id,mode,n,ns,sum)
      else if(ns<2500000 && n<4194304) n*=4
    }
  }
  process.exitCode=0
} else {
  const meta=JSON.parse(readFileSync(join(pkg,'package.json')))
  assert.equal(meta.name,'balanced-match')
  assert.equal(meta.version,'5.0.2')
  const toml=readFileSync(join(crate,'Cargo.toml.orig'),'utf8')
  assert.match(toml,/name = "find-matching-bracket"/)
  assert.match(toml,/version = "0\.2\.0"/)
  const base=mkdtempSync(join(tmpdir(),'bm-'))
  const cwd=join(base,'workspace')
  const q=JSON.stringify
  const version=tool=>execFileSync(tool,['--version'],{encoding:'utf8'}).trim()
  const data={cpu:cpus()[0].model,kernel:release(),blood:version('blood'),node:process.version,
    rust:version('rustc'),npm:meta.version,crate:'find-matching-bracket 0.2.0',
    rows:cases.map(({texts,...c})=>({...c,range:{},balanced:{},view:{}}))}
  const oracle=cases.map(({a,b,texts})=>texts.map(s=>{
    const m=balanced(a,b,s)
    assert.deepEqual(range(a,b,s),m&&[m.start,m.end])
    if(!m)return {line:'-',npm:[0,0],native:[0,0]}
    const start=Buffer.byteLength(s.slice(0,m.start)),end=Buffer.byteLength(s.slice(0,m.end))
    const scores=(x,y,len)=>[1+x+y,1+x+y+len(m.pre)+len(m.body)+len(m.post)]
    return {line:[start,end,m.pre,m.body,m.post].join('|'),npm:scores(m.start,m.end,t=>t.length),native:scores(start,end,Buffer.byteLength)}
  }))
  function template(lang,calls){
    return readFileSync(new URL('./bench.'+lang+'.in',import.meta.url),'utf8').replace('// CASES',calls.join('\n        '))
  }
  try {
    mkdirSync(join(cwd,'probe'),{recursive:true})
    mkdirSync(join(cwd,'lib'))
    for(const p of ['src','package.blood']) cpSync(new URL('../'+p,import.meta.url),join(cwd,'lib',p),{recursive:true})
    writeFileSync(join(cwd,'workspace.blood'),'Workspace { members: ["lib","probe"] }')
    writeFileSync(join(cwd,'probe/package.blood'),'Package { name: "probe", src: ".", deps: [Dep { name: "balanced_match" }] }')
    const calls=cases.map(({id,a,b,parts})=>{
      const input=parts.map(p=>Array.isArray(p)?'repeated('+q(p[0])+','+p[1]+')':q(p)).reduce((x,y)=>'std.text.concat('+x+','+y+')')
      return 'run('+[id,q(a),q(b),input].join(', ')+')'
    })
    writeFileSync(join(cwd,'probe/main.blood'),template('blood',calls))
    execFileSync('blood',['build','probe.main','--release','-o',join(base,'blood')],{cwd,env:{...process.env,BLOOD_DB:join(base,'db')}})
    const rs=cases.filter(c=>c.rust).map(({id,parts})=>'run('+id+',String::new()'+parts.map(p=>Array.isArray(p)?' + &'+q(p[0])+'.repeat('+p[1]+')':' + '+q(p)).join('')+');')
    writeFileSync(join(base,'bench.rs'),template('rs',rs))
    const lib=join(base,'libfind_matching_bracket.rlib')
    execFileSync('rustc',['--edition','2021','-O','--crate-name','find_matching_bracket','--crate-type','rlib',join(crate,'src/lib.rs'),'-o',lib])
    execFileSync('rustc',['--edition','2021','-O','--extern','find_matching_bracket='+lib,join(base,'bench.rs'),'-o',join(base,'rust')])
    const sides=['blood','npm','rust']
    for(let round=0;round<3;round++) for(const side of [...sides.slice(round),...sides.slice(0,round)]) {
      const cmd=side==='npm'?[process.execPath,fileURLToPath(import.meta.url),pkg,crate,'node']:[join(base,side)]
      const result=spawnSync(cmd[0],cmd.slice(1),{encoding:'utf8',maxBuffer:16*1024*1024})
      assert.equal(result.status,0,result.stderr.slice(-300))
      const seen=cases.map(()=>0)
      for(const line of result.stderr.trimEnd().split('\n')) {
        const [kind,id,mode,n,elapsed,sum]=line.split(' ')
        if(kind==='check') {
          assert.equal(line.slice(('check '+id+' ').length),oracle[id][seen[id]++].line)
          continue
        }
        assert.equal(kind,'time')
        const total=oracle[id].reduce((s,m)=>s+m[side==='npm'?'npm':'native'][Math.min(mode,1)],0)
        assert.equal(+sum,total*n/4)
        const row=data.rows[id][['range','balanced','view'][mode]]
        ;(row[side]??=[]).push({n:+n,ns:+elapsed})
      }
      if(side!=='npm') for(const c of cases)assert.equal(seen[c.id],side==='rust'&&!c.rust?0:4)
      console.error('verified',round+1,side)
    }
    for(const row of data.rows) for(const kind of ['range','balanced','view']){
      console.error(row.name,kind,...sides.map(s=>{
        if(s==='rust'&&!row.rust)return '-'
        const samples=row[kind==='view'&&s==='npm'?'balanced':kind][s]
        assert.equal(samples.length,33)
        return samples.map(x=>x.ns/x.n).sort((a,b)=>a-b)[16].toFixed(1)
      }))
    }
    console.log(JSON.stringify(data,null,2))
  } finally {rmSync(base,{recursive:true,force:true})}
}
