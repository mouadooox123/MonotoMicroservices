import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'

const origin = process.argv[2] ?? 'http://127.0.0.1:8086'
let cookie
async function call(path, options = {}) {
  const headers = new Headers(options.headers)
  if (cookie) headers.set('Cookie', cookie)
  const response = await fetch(new URL(path, origin), { ...options, headers, signal: AbortSignal.timeout(120000) })
  if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
  assert.ok(response.ok, path + ' ' + response.status)
  return response
}
async function analyse(name, blob) {
  const form = new FormData()
  form.set('file', blob, name)
  const job = await (await call('/api/analyses', { method:'POST', body: form })).json()
  assert.match(await (await call(job.eventsUrl)).text(), /"stage":"COMPLETE"/)
  const root = '/api/analyses/' + job.id
  const graph = await (await call(root + '/graph')).json()
  const options = await (await call(root + '/proposals')).json()
  const eligible = graph.nodes.filter(n => ['CLASS','ENTITY'].includes(n.kind) && !n.bootstrap)
  assert.equal(options.proposals.length, 1)
  for (const p of options.proposals) {
    assert.deepEqual(p.services.flatMap(s => s.types).sort(), eligible.map(n => n.id).sort())
    const cuts = graph.edges.filter(e => e.relation !== 'CONTAINS' && p.assignment[e.source] !== p.assignment[e.target])
    const read = id => p.metrics.metrics.find(m => m.id === id).value
    assert.equal(cuts.length, read('cuts'))
    assert.equal(cuts.filter(e => e.relation === 'CALL').length, read('calls'))
    const dependencies = graph.edges.filter(e => e.relation !== 'CONTAINS' && p.assignment[e.source] && p.assignment[e.target])
    const total = dependencies.length
    const external = dependencies.filter(e => p.assignment[e.source] !== p.assignment[e.target]).length
    assert.equal(p.assessment.totalRelations, total)
    assert.equal(p.assessment.externalRelations, external)
    assert.equal(p.assessment.internalRelations, total - external)
    if (total && p.services.length > 1) {
      assert.equal(p.assessment.cohesion, 100 * (total - external) / total)
      assert.equal(p.assessment.coupling, 100 * external / total)
      assert.equal(p.score, Math.round(1000 * (total - external) / total) / 10)
      assert.ok(Math.abs(p.assessment.cohesion + p.assessment.coupling - 100) < 1e-9)
    } else assert.equal(p.score, null)
    const scenario = await (await call(root + '/scenario', {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({proposal:p.id,moves:{}}),
    })).json()
    assert.deepEqual(scenario.metrics.after, p.metrics)
  }
  return {options, graph}
}
const shop = await analyse('shop.zip', await (await call('/demo/ecommerce')).blob())
assert.deepEqual(shop.graph.nodes.filter(n => n.bootstrap).map(n => n.label), ['ShopApplication'])
assert.ok(shop.options.proposals.every(p=>p.services.length===4))
console.log(shop.options.justification)
for (const p of shop.options.proposals) console.log(p.id, p.score, p.services.map(s=>s.name+' ('+s.types.length+')').join(', '))
const files = { 'pom.xml':strToU8('<project/>') }
for(let group=0; group<10; group++) {
  for(let i=0;i<20;i++) {
    const pkg = 'demo.domain'+group
    const name = 'Node'+group+'_'+i
    const neighbor = 'Node'+group+'_'+((i+1)%20)
    const code = 'package '+pkg+'; public class '+name+' { private '+neighbor+' next; public int value(){return '+i+';} public int read(){return next.value();} }'
    files['src/main/java/demo/domain'+group+'/'+name+'.java'] = strToU8(code)
  }
}
const large = await analyse('domains.zip', new Blob([zipSync(files)]))
assert.equal(large.graph.nodes.filter(n=>n.kind==='CLASS').length,200)
assert.equal(large.graph.edges.filter(e=>e.relation==='CALL').length,200)
assert.equal(large.options.proposals[0].services.length,10)
assert.equal(large.options.proposals[0].score,100)
console.log('Proposition unique, formules vérifiées depuis les relations, 200 classes et 200 appels résolus : OK.')
