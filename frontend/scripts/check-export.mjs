import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'

const origin = process.argv[2] ?? 'http://127.0.0.1:8086'
let cookie = ''

async function call(path, options = {}) {
  const headers = new Headers(options.headers)
  if (cookie) headers.set('Cookie', cookie)
  const response = await fetch(new URL(path, origin), {...options, headers, signal:AbortSignal.timeout(120000)})
  if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
  return response
}

const sample = await call('/demo/java')
assert.equal(sample.status, 200)
const form = new FormData()
form.set('file', await sample.blob(), 'Pricing.java')
const uploaded = await call('/api/analyses', {method:'POST',body:form})
assert.equal(uploaded.status, 202)
const job = await uploaded.json()
const updates = await call(job.eventsUrl)
assert.equal(updates.status, 200)
assert.match(await updates.text(), /"stage":"COMPLETE"/)

const status = await call('/api/analyses/' + job.id + '/archi/status')
assert.equal(status.status, 200)
const archi = await status.json()
assert.equal(typeof archi.configured, 'boolean')
if (!archi.configured) {
  const local = await call('/api/analyses/' + job.id + '/archi/chat', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({message:'Explique ce fichier', mode:'CHAT', proposal:'A', moves:{}}),
  })
  assert.equal(local.status, 200)
  const reply = await local.json()
  assert.equal(reply.provider, false)
  assert.ok(reply.citations.some(item => item.source.file.endsWith('Pricing.java')))
}

const started = await call('/api/analyses/' + job.id + '/export', {
  method:'POST', headers:{'Content-Type':'application/json'},
  body:JSON.stringify({proposal:'A',moves:{}}),
})
assert.equal(started.status, 202)
let result = await started.json()
const deadline = Date.now() + 180000
while (['QUEUED','BUILDING'].includes(result.state) && Date.now() < deadline) {
  await new Promise(resolve => setTimeout(resolve, 1000))
  const response = await call('/api/analyses/' + job.id + '/exports/' + result.id)
  assert.equal(response.status, 200)
  result = await response.json()
}
assert.equal(result.state, 'READY', result.message)
assert.equal(result.services.length, 1)
assert.equal(result.services[0].status, 'COMPILES', result.services[0].detail)
const download = await call('/api/analyses/' + job.id + '/exports/' + result.id + '/download')
assert.equal(download.status, 200)
const archive = unzipSync(new Uint8Array(await download.arrayBuffer()))
assert.ok(archive['docker-compose.yml'])
assert.ok(archive['rapport-migration.pdf'])
assert.ok(archive['api-gateway/pom.xml'])
assert.ok(Object.keys(archive).some(path => path.endsWith('/src/main/java/demo/pricing/Pricing.java')))
assert.ok(Object.keys(archive).some(path => path.endsWith('/openapi.json')))
assert.equal(new TextDecoder().decode(archive['rapport-migration.pdf'].slice(0, 5)), '%PDF-')
console.log('Archi sans clé, export, compilation isolée et contenu ZIP : OK')
