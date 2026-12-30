const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url')
const {chromium}=require('../../frontend/node_modules/playwright-core')
const root=path.resolve(__dirname,'..')
const content=require('./az-contenu.json')
assert.equal(content.points.length,100)
for(const p of content.points){
 assert.ok(p.title.length>1)
 for(const key of ['fr','dr','why','how','example','drwhy','drhow','drex'])assert.ok(p[key]?.length>5,p.no+' '+key)
 for(const key of ['dr','drwhy','drhow','drex'])assert.match(p[key],/[\u0600-\u06ff]/,p.no+' '+key)
}
async function run(){
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
const page=await browser.newPage({viewport:{width:1440,height:960}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
try{
 await page.goto(pathToFileURL(path.join(root,'Ouvrir-le-cours.html')).href)
 await page.getByRole('link',{name:'Le projet de A à Z · FR / الدارجة'}).click()
 await page.waitForURL(url=>url.pathname.endsWith('/Projet-de-A-a-Z.html'))
 assert.equal(await page.locator('.menu button').count(),10)
 for(let group=0;group<10;group++){
  await page.locator('[data-group="'+group+'"]').click()
  assert.equal(await page.locator('.list button').count(),10)
  for(let offset=1;offset<=10;offset++){
   const no=group*10+offset
   await page.locator('[data-point="'+no+'"]').click()
   assert.equal(await page.locator('.lesson .pair').count(),4)
   assert.equal(await page.locator('.lesson .dr p').count(),4)
   assert.ok((await page.locator('.lesson h2').textContent()).length>1)
   await page.locator('#read').check()
  }
 }
 assert.equal(await page.locator('#total').textContent(),'100 / 100')
 await page.reload()
 assert.equal(await page.locator('#total').textContent(),'100 / 100')
 await page.locator('#search').fill('modularite')
 assert.ok(await page.locator('.list button').count()>0)
 await page.locator('#search').fill('حجز')
 assert.ok(await page.locator('.list button').count()>0)
 await page.locator('#search').fill('qzqzqz')
 assert.equal(await page.locator('.empty').count(),1)
 await page.locator('[data-group="6"]').click()
 await page.locator('[data-point="69"]').click()
 await page.locator('#language').selectOption('dr')
 assert.equal(await page.locator('.lesson .fr:visible').count(),0)
 await page.locator('#language').selectOption('fr')
 assert.equal(await page.locator('.lesson .dr:visible').count(),0)
 await page.locator('#language').selectOption('both')
 await page.locator('#read').uncheck()
 assert.equal(await page.locator('#total').textContent(),'99 / 100')
 await page.locator('#sources summary').click()
 assert.equal(await page.locator('#code article').count(),3)
 assert.equal(await page.locator('#code .hot').count(),3)
 await page.screenshot({path:path.join(__dirname,'rendus/az-desktop.png'),fullPage:true})
 await page.evaluate(()=>window.print=()=>window.printCount=document.querySelectorAll('.lesson').length)
 await page.locator('#print').click()
 assert.equal(await page.evaluate(()=>window.printCount),100)
 assert.equal(await page.locator('.lesson').count(),1)
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844})
  for(const language of ['dr','both','fr']){
   await page.locator('#language').selectOption(language)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow '+width+'/'+language)
  }
 }
 await page.locator('#language').selectOption('both')
 await page.locator('[data-group="0"]').click()
 await page.screenshot({path:path.join(__dirname,'rendus/az-mobile.png'),fullPage:true})
 assert.deepEqual(errors,[])
 console.log('100 points FR/darija, navigation, recherche accentuée et arabe, progression, sources, langues, impression et mobile 320/390 px OK.')
}finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
