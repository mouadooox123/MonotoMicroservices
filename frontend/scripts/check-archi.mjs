import assert from 'node:assert/strict'

const origin = process.argv[2] ?? 'http://127.0.0.1:8086'
let cookie
async function call(path, options = {}, authenticated = true) {
  const headers = new Headers(options.headers)
  if (cookie && authenticated) headers.set('Cookie', cookie)
  const response = await fetch(new URL(path, origin), {...options, headers, signal: AbortSignal.timeout(60000)})
  if (response.headers.has('set-cookie') && authenticated) cookie = response.headers.get('set-cookie').split(';')[0]
  return response
}
async function upload(path, filename) {
  const sample = await call('/demo/' + path)
  assert.equal(sample.status, 200)
  const form = new FormData()
  form.set('file', await sample.blob(), filename)
  const started = await call('/api/analyses', {method:'POST', body:form})
  assert.equal(started.status, 202)
  const job = await started.json()
  assert.match(await (await call(job.eventsUrl)).text(), /"stage":"COMPLETE"/)
  return '/api/analyses/' + job.id
}
let root = await upload('ecommerce', 'shop.zip')
const graph = await (await call(root + '/graph')).json()
const options = await (await call(root + '/proposals')).json()
const proposal = options.recommendedId ?? 'A'
function request(message, overrides) {
  return {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({message, mode:'CHAT', proposal, local:true, moves:{}, ...overrides})}
}
async function ask(message, overrides = {}) {
  const response = await call(root + '/archi/chat', request(message, overrides))
  assert.equal(response.status, 200, 'Question : ' + message)
  const answer = await response.json()
  assert.equal(answer.provider, false)
  for (const item of answer.citations) {
    const ref = item.source
    const result = await call(root + '/source?path=' + encodeURIComponent(ref.file))
    assert.equal(result.status, 200)
    const text = (await result.json()).text.split(/\r?\n/).slice(ref.startLine - 1,ref.endLine).join('\n')
    assert.equal(item.excerpt, text)
  }
  return answer
}
const cycle = await ask('Quels cycles faut-il corriger ?')
assert.match(cycle.text, /OrderService/)
assert.match(cycle.text, /InventoryService/)
assert.ok(cycle.citations.some(item => item.excerpt.includes('inventory.reserve(')))
assert.ok(cycle.citations.some(item => item.excerpt.includes('orders.hasPendingReservation(')))
assert.deepEqual(cycle.actions, [])
const order = graph.nodes.find(n => n.label === 'OrderService')
const detail = await ask('Zoome sur OrderService')
assert.deepEqual(detail.actions, [{kind:'ZOOM',nodeId:order.id}])
assert.match((await ask('Quelles sont ses méthodes ?', {selectedNode:order.id})).text, /place\(/)
assert.match((await ask('Que fait la méthode reserve ?')).text, /hasPendingReservation/)
assert.deepEqual((await ask('Rejoue la séparation')).actions, [{kind:'REPLAY',nodeId:null}])
assert.deepEqual((await ask('Ne rejoue pas la séparation')).actions, [])
assert.deepEqual((await ask('Zoome sur MissingService', {selectedNode:order.id})).actions, [])
const debate = await ask('Explique la proposition et le calcul du score', {mode:'DEBATE'})
for (const item of options.proposals) {
  assert.ok(debate.text.includes(item.title))
  if (item.score !== null) assert.ok(debate.text.includes(item.score.toLocaleString('fr-FR') + '/100'))
}
assert.match(debate.text, /Cohésion structurelle/)
assert.match(debate.text, /Couplage/)
const defense = await ask('Commencer', {mode:'DEFENSE'})
assert.equal(defense.defense.awaitingAnswer,true)
assert.match(defense.text, /cycle/)
const correction = await ask('Le couplage est réciproque.', {mode:'DEFENSE', defenseIndex:0, answering:true})
assert.match(correction.text, /À préciser/)
assert.match(correction.text, /événement/)
assert.equal(correction.defense.awaitingAnswer,false)
const second = await ask('Question suivante', {mode:'DEFENSE', defenseIndex:1})
assert.notEqual(second.text, defense.text)
assert.equal((await call(root + '/archi/chat', request('bonjour'), false)).status, 404)
assert.equal((await call(root + '/archi/chat', request('bonjour', {selectedNode:'invalid'}))).status, 400)
root = await upload('java', 'Pricing.java')
const isolated = await ask('Résume ce projet', {proposal:'A'})
assert.match(isolated.text, /seul fichier/)
assert.doesNotMatch(isolated.text, /OrderService/)
const limited = await ask('Explique la proposition', {proposal:'A',mode:'DEBATE'})
assert.match(limited.text, /score indisponible/)
assert.doesNotMatch(limited.text, /Recommandation ·/)
console.log('Archi : cycles et lignes, navigation, méthodes, débat, soutenance, sessions et fichier isolé OK.')
