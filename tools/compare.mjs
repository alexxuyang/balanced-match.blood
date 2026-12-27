// Run with an unpacked balanced-match@5.0.2 package directory.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,cpSync,writeFileSync,rmSync,readFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'

const pkg = resolve(process.argv[2])
const meta = JSON.parse(readFileSync(join(pkg,'package.json'),'utf8'))
assert.equal(meta.name,'balanced-match')
assert.equal(meta.version,'5.0.2')
const {balanced,range} = await import(pathToFileURL(join(pkg,'dist/esm/index.js')))
const cases = [
  ['{','}','pre{in{nest}}post'], ['{','}','pre{body}between{body2}post'],
  ['{','}','pre{{first}in{second}post'], ['<b>','</b>','pre</b><b>in<b>nest</b></b>post'],
  ['{{','}}','pre{{{in}}}post'], ['{{{','}}','pre{{{in}}}post'],
  ['<?','?>','pre<?>post'], ['___','___','PRE ___BODY___ POST'],
  ['【','】','😀【中【文】】尾'], ['💡','🎯','例💡💡a🎯🎯!'], ['「','」','中文「文本」'],
]
const fixedCount=cases.length
const pairs=[['a','b'],['a','a'],['aa','bb'],['ab','ba'],['aa','aa'],['a','ab'],['ab','a']]
for (const [a,b] of pairs) {
  for (let i=1;i<4096;i++) {
    const s=i.toString(2).slice(1).replaceAll('0','a').replaceAll('1','b')
    cases.push([a,b,s])
  }
}
// Exercise block boundaries, incomplete nests and irregular sparse gaps.
for(let i=0;i<2048;i++){
  let s='z'.repeat(i%5)+'{'.repeat(1+i%39), seed=i+1
  for(let j=0;j<32+i%211;j++){
    seed=seed*48271%2147483647
    s+=seed%5===0?'{':seed%5===1?'}':'x'
  }
  cases.push(['{','}',s+'}'.repeat(i%53)])
}
const expected = cases.map(([a,b,s])=>{
  const m=balanced(a,b,s)
  assert.deepEqual(range(a,b,s),m && [m.start,m.end])
  if (!m) return '-'
  const byte=i=>Buffer.byteLength(s.slice(0,i))
  return [byte(m.start),byte(m.end),m.pre,m.body,m.post].join('|')
})
const base=mkdtempSync(join(tmpdir(),'balanced-'))
const cwd=join(base,'workspace')
try {
  mkdirSync(join(cwd,'probe'),{recursive:true})
  mkdirSync(join(cwd,'lib'))
  for(const p of ['src','package.blood']) cpSync(new URL('../'+p,import.meta.url),join(cwd,'lib',p),{recursive:true})
  writeFileSync(join(cwd,'workspace.blood'),'Workspace { members: ["lib","probe"] }')
  writeFileSync(join(cwd,'probe/package.blood'),'Package { name: "probe", src: ".", deps: [Dep { name: "balanced_match" }] }')
  const calls=cases.slice(0,fixedCount).map(args=>'check('+args.map(x=>JSON.stringify(x)).join(', ')+')')
  for (const [a,b] of pairs) calls.push('sweep("'+a+'", "'+b+'")')
  calls.push("stress()")
  const code=readFileSync(new URL('./compare.blood.in',import.meta.url),'utf8')
  writeFileSync(join(cwd,'probe/main.blood'),code.replace('// CASES',calls.join('\n        ')))
  const exe=join(base,'probe')
  execFileSync('blood',['build','probe.main','--release','-o',exe],{cwd,env:{...process.env,BLOOD_DB:join(base,'db')}})
  const output=execFileSync(exe,{encoding:'utf8',maxBuffer:8*1024*1024}).trimEnd().split('\n')
  assert.equal(output.length,expected.length)
  expected.forEach((v,i)=>assert.equal(output[i],v,JSON.stringify({input:cases[i],expected:v,got:output[i]})))
  console.log(expected.length+' comparisons passed against balanced-match@'+meta.version)
} finally {
  rmSync(base,{recursive:true,force:true})
}
