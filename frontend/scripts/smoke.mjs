import assert from 'node:assert/strict'

const url = process.argv[2] ?? 'http://127.0.0.1:8086'
let session

async function request(path, { privateSession = true, ...options } = {}) {
  const headers = new Headers(options.headers)
  if (privateSession && session) headers.set('Cookie', session)
  const response = await fetch(new URL(path, url), {
    ...options,
    headers,
    signal: AbortSignal.timeout(45_000),
  })
  if (privateSession && response.headers.has('Set-Cookie')) {
    session = response.headers.get('Set-Cookie').split(';')[0]
  }
  return response
}

async function upload(name, contents) {
  const form = new FormData()
  form.set('file', contents, name)
  const response = await request('/api/analyses', { method: 'POST', body: form })
  assert.equal(response.status, 202)
  return response.json()
}

async function events(analysis, cursor = 0) {
  const response = await request(analysis.eventsUrl, { headers: { 'Last-Event-ID': String(cursor) } })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Content-Type'), /text\/event-stream/i)
  const frames = (await response.text()).split('\n\n')
  return frames.flatMap((frame) => {
    const data = frame.split('\n').find((line) => line.startsWith('data: '))
    return data ? [JSON.parse(data.slice(6))] : []
  })
}

async function analyzeDemo(sample, name, expectedCacheHit) {
  const asset = await request('/demo/' + sample)
  assert.equal(asset.status, 200)
  const analysis = await upload(name, await asset.blob())
  const updates = await events(analysis)
  assert.equal(updates[0].stage, 'QUEUED')
  assert.equal(updates.at(-1).stage, 'COMPLETE')
  assert.equal(updates.at(-1).percent, 100)
  assert.equal(updates.at(-1).cacheHit, expectedCacheHit)
  assert.ok(updates.every((entry, index) => entry.id === index + 1))
  assert.deepEqual(await events(analysis, 2), updates.slice(2))

  const denied = await request(analysis.resultUrl, { privateSession: false })
  assert.equal(denied.status, 404)
  const response = await request(analysis.resultUrl)
  assert.equal(response.status, 200)
  return response.json()
}

const monolith = await analyzeDemo('ecommerce', 'ecommerce-monolith.zip', false)
assert.ok(monolith.sourceFiles > 1 && monolith.parsedFiles === monolith.sourceFiles)
assert.equal(monolith.mavenDescriptors.length, 1)
assert.ok(monolith.types.some((type) => type.name === 'OrderService' && type.source.startLine > 1))

const fromCache = await analyzeDemo('ecommerce', 'ecommerce-monolith.zip', true)
assert.deepEqual(fromCache, monolith)

const singleFile = await analyzeDemo('java', 'Pricing.java', false)
assert.equal(singleFile.sourceFiles, 1)
assert.equal(singleFile.typeCount, 1)
assert.equal(singleFile.methodCount, 2)
assert.ok(singleFile.limitations.some((text) => text.startsWith('Fichier isolé')))

const invalidZip = await upload('invalid.zip', new Blob(['ce fichier est invalide']))
const rejected = (await events(invalidZip)).at(-1)
assert.equal(rejected.stage, 'FAILED')
assert.match(rejected.message, /ZIP illisible/)

console.log('Import Maven et fichier Java, lignes, SSE et reprise, cache isolé et ZIP invalide : OK.')
