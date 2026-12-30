const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process')
const {chromium}=require('../../frontend/node_modules/playwright-core')
const root=path.resolve(__dirname,'../..')
const output=path.join(root,'.local/migration')
const origin='http://127.0.0.1:8088'
const run=async()=>{
 const diff=spawnSync('git',['-c','safe.directory='+root.replaceAll('\\','/'),'diff','spring-boot-baseline','--exit-code','--','frontend'],{cwd:root,encoding:'utf8'})
 assert.equal(diff.status,0,'Les sources du frontend ont changé')
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference'})
 page.setDefaultTimeout(90000)
 const errors=[];page.on('pageerror',err=>errors.push(err.message))
 const button=name=>page.getByRole('button',{name,exact:true})
 const nav=name=>page.locator('nav').getByText(name,{exact:true}).click()
 try{
  const status=await (await page.request.get(origin+'/api/status')).json()
  assert.equal(status.backend,'Laravel')
  await page.goto(origin+'/?demo=archi')
  await page.locator('.graph-tile').first().waitFor()
  const panel=page.getByRole('complementary',{name:'Assistant Archi'})
  await button('Quels cycles faut-il corriger ?').click()
  await panel.getByText(/Groupe cyclique ·/).waitFor()
  await panel.locator('.archi-citations button').first().click()
  await page.locator('dialog .monaco-editor .view-lines').first().waitFor()
  await button('Fermer la source').click()
  await button('Rejouer la séparation').click()
  await page.locator('.flow-strip button').first().waitFor()
  await page.waitForTimeout(1400)
  await page.screenshot({path:path.join(output,'laravel-split.png'),fullPage:true})
  await button('Fermer Archi').click()
  for(let pos=0;pos<3;pos++){
   await nav('Propositions')
   await page.locator('.proposal-card').nth(pos).locator(':scope > button').click()
   await page.locator('.flow-strip button').first().waitFor()
   await page.waitForTimeout(1400)
   const boxes=await page.locator('.graph-tile').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()))
   for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
    const a=boxes[i],b=boxes[j]
    assert.ok(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom,'Chevauchement des tuiles')
   }
  }
  await nav('Métriques')
  await page.locator('.metric-card').first().waitFor()
  assert.equal(await page.locator('.metric-card').count(),12)
  await page.setViewportSize({width:390,height:844})
  await nav('Séparation')
  await page.locator('.graph-tile').first().waitFor()
  await page.screenshot({path:path.join(output,'laravel-mobile.png'),fullPage:true})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.deepEqual(errors,[])
  console.log('React inchangé, Laravel actif, sources Monaco, Archi, animations A/B/C sans chevauchement, 12 métriques et mobile OK.')
 }finally{await browser.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1})
