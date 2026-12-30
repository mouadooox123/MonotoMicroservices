const {chromium}=require('../../frontend/node_modules/playwright-core')
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url')
const chapters=require('./chapitres.cjs'),fiches=require('./fiches.cjs')
process.chdir(path.join(__dirname,'..'))
async function main(){
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
 const p=await browser.newPage({viewport:{width:1440,height:900}})
 p.setDefaultTimeout(12000)
 const errors=[]
 p.on('pageerror',e=>errors.push(String(e)))
 const shot=async name=>p.screenshot({path:'studio/rendus/'+name+'.png'})
 const tab=async t=>p.locator('[data-tab="'+t+'"]').click()
 const videoReady=async()=>p.waitForFunction(()=>document.querySelector('video').readyState>=1&&document.querySelector('video').duration>0)
 try{
  await p.goto(pathToFileURL(path.resolve('Ouvrir-le-cours.html')).href)
  await videoReady();await p.waitForTimeout(800);await shot('bureau')
  await tab('mots');await p.locator('#content summary').first().click()
  assert.equal(await p.locator('#content details').count(),20)
  await p.locator('#content details').first().locator('button').click()
  await p.locator('#stages button').nth(1).click()
  await p.waitForFunction(()=>document.getElementById('lesson').currentTime>11.2)
  await p.evaluate(()=>document.querySelector('video').pause())
  await p.selectOption('#speed','1.25')
  await p.check('#autoplay')
  await p.evaluate(()=>{const v=document.querySelector('video');v.currentTime=v.duration-.2;v.play()})
  await p.waitForFunction(()=>document.querySelector('h1').textContent==='Le monolithe')
  await p.uncheck('#autoplay')
  console.log('Navigation par scènes, lecture et enchaînement OK.')
  for(let i=0;i<15;i++){
    await p.locator('[data-go="'+i+'"]').click()
    await videoReady()
    assert.equal(await p.locator('h1').innerText(),chapters[i].title)
    assert.ok(Math.abs(await p.evaluate(()=>document.querySelector('video').duration)-chapters[i].duration)<.15)
    assert.equal(await p.locator('#stages button').count(),chapters[i].scenes.length)
    await tab('code')
    assert.ok(await p.locator('.hot').count()>0)
    if(i===5){assert.ok((await p.locator('.snip').allTextContents()).join(' ').includes('orders.hasPendingReservation'));await p.locator('.tabs').evaluate(el=>el.scrollIntoView());await shot('extraits')}
    await tab('quiz')
    await p.locator('[data-choice="'+((fiches[i][5]+1)%3)+'"]').click()
    assert.match(await p.locator('#feedback').innerText(),/À revoir/)
    await p.locator('[data-choice="'+fiches[i][5]+'"]').click()
    assert.match(await p.locator('#feedback').innerText(),/Bonne réponse/)
    await tab('oral');await p.locator('#reveal').click()
    assert.ok(await p.locator('#solution').isVisible())
    if(i===9){
     await tab('cours')
     for(const j of [0,1,2]){await p.locator('[data-calc="'+j+'"]').click();assert.match(await p.locator('#calc strong').textContent(),j===2?/40,3/:/37,8/)}
    }
    if(i===11){await tab('cours');assert.equal(await p.locator('tbody tr').count(),12)}
  }
  assert.equal(await p.locator('#total').innerText(),'15 / 15')
  await p.reload();await videoReady();assert.equal(await p.locator('#total').innerText(),'15 / 15')
  await p.locator('#oral').click()
  await p.locator('#chrono').click()
  await p.waitForFunction(()=>document.getElementById('timer').textContent==='0:01')
  await p.locator('#reveal').click()
  await shot('soutenance')
  await p.locator('#next').click()
  await p.setViewportSize({width:390,height:844})
  await p.selectOption('#compact','5')
  await videoReady()
  await shot('mobile')
  for(const name of ['cours','code','quiz','oral','script','mots']){
   await tab(name)
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Dépassement sur mobile · '+name)
  }
  assert.deepEqual(errors,[])
  console.log('15 épisodes, 15 quiz, corrections, code, score, 12 mesures, chronomètre, progression et mobile OK.')
 }catch(e){console.log(errors);await shot('anomalie');throw e}finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
