import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const data = read(process.argv[2])
console.log('## Benchmark · median ns/op')
console.log('Lower is better. Shared runner timings are informational.\n')
console.log(data.cpu, '·', data.blood, '· Node', data.node, '· npm balanced-match@5.0.2')
console.log('·', data.rust.compiler ?? data.rust, '·', data.crate ?? [data.rust.plain, data.rust.memo].join(', '))

function row(label, ...values) {
  const cells = values.map(value => {
    if (value === null) return '—'
    assert.ok(Number.isFinite(value) && value > 0, 'Invalid timing for ' + label)
    return value.toFixed(2)
  })
  console.log('|', label, '|', cells.join(' | '), '|')
}

function median(samples) {
  const times = samples.map(x => x.ns / x.n).sort((a,b) => a-b)
  assert.ok(times.length && times.length % 2 === 1)
  return times[times.length >> 1]
}

console.log('\n| Case | Blood | npm | Rust |')
console.log('|---|---:|---:|---:|')
for (const item of data.rows) {
  for (const mode of ['range','balanced','view']) {
    const group = item[mode]
    const npm = mode === 'view' ? item.balanced.npm : group.npm
    row(mode + ' / ' + item.name, median(group.blood), median(npm), item.rust ? median(group.rust) : null)
  }
}
console.log('\nView uses the npm balanced result. Dashes indicate unsupported cases.')
