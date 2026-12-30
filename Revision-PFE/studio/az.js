'use strict'
const $=id=>document.getElementById(id),esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const key='neonsplit.az.bilingue.v1'
let state={point:1,read:[],language:'both'}
try{const old=JSON.parse(localStorage.getItem(key)||'{}');if(Number.isInteger(old.point)&&old.point>=1&&old.point<=100)state.point=old.point;if(Array.isArray(old.read))state.read=[...new Set(old.read.filter(n=>Number.isInteger(n)&&n>=1&&n<=100))];if(['both','fr','dr'].includes(old.language))state.language=old.language}catch{}
let group=Math.floor((state.point-1)/10)
function save(){try{localStorage.setItem(key,JSON.stringify(state))}catch{}}
function pair(label,drlabel,fr,dr,definition=false){return '<section class="pair '+(definition?'definition':'')+'"><div class="fr" lang="fr"><h3>'+label+'</h3><p>'+esc(fr)+'</p></div><div class="dr" lang="ar" dir="rtl"><h3>'+drlabel+'</h3><p>'+esc(dr)+'</p></div></section>'}
function article(point){
 return '<article class="lesson" id="point-'+point.no+'"><div class="lessonhead"><div class="kicker">Point '+point.no+' / 100 · '+esc(data.groups[point.group].name)+'</div><h2>'+esc(point.title)+'</h2></div><div class="lessonbody">'+pair('Ce que c’est','شنو هي الفكرة؟',point.fr,point.dr,true)+pair('Pourquoi et dans quel but','علاش درناها وشنو الهدف؟',point.why,point.drwhy)+pair('Comment nous l’avons fait','كيفاش درناها؟',point.how,point.drhow)+pair('Un exemple simple','مثال بسيط',point.example,point.drex)+'</div><div class="lessonfoot"><label class="tick"><input id="read" type="checkbox" '+(state.read.includes(point.no)?'checked':'')+'> J’ai relu et expliqué ce point · راجعت وشرحت</label><div class="navbuttons"><button data-prev '+(point.no===1?'disabled':'')+'>← Précédent</button><button class="primary" data-next '+(point.no===100?'disabled':'')+'>Suivant →</button></div></div></article>'
}
function progress(){
 $('total').textContent=state.read.length+' / 100';$('bar').value=state.read.length
 $('chapters').innerHTML=data.groups.map((g,i)=>'<button data-group="'+i+'" class="'+(i===group?'active':'')+'" '+(i===group?'aria-current="page"':'')+'><small>'+String(i*10+1).padStart(2,'0')+'–'+(i+1)*10+'</small><span>'+esc(g.name)+'</span></button>').join('')
}
function list(){
 const term=norm($('search').value.trim())
 const filtered=data.points.filter(p=>term?norm([p.title,p.fr,p.dr,p.why,p.how,p.example,p.drwhy,p.drhow,p.drex].join(' ')).includes(term):p.group===group)
 $('count').textContent=term?filtered.length+' résultat(s) sur 100 · نتائج البحث':data.groups[group].name+' · 10 points'
 $('lessons').innerHTML=filtered.length?filtered.map(p=>'<button data-point="'+p.no+'" class="'+(p.no===state.point?'active':'')+'" '+(p.no===state.point?'aria-current="step"':'')+'><span>'+String(p.no).padStart(2,'0')+'</span><strong>'+esc(p.title)+'</strong>'+(state.read.includes(p.no)?'<b aria-label="Relu">✓</b>':'')+'</button>').join(''):'<p class="empty">Aucun résultat. Essaie un mot plus court. · جرب كلمة أقصر.</p>'
}
function render(scroll=false){
 group=Math.floor((state.point-1)/10);progress();list()
 const point=data.points[state.point-1]
 document.body.className='lang-'+state.language
 $('language').value=state.language
 $('reading').innerHTML=article(point)
 $('question').textContent=data.groups[group].question
 $('code').innerHTML=data.groups[group].sources.map(s=>'<article><p>'+esc(s.path)+' · L'+s.start+'</p><pre><code>'+s.lines.map(l=>'<span class="'+(l.hot?'hot':'')+'"><b>'+l.n+'</b>'+esc(l.code)+'</span>').join('')+'</code></pre></article>').join('')
 const hash='#point-'+state.point
 try{history.replaceState(null,'',hash)}catch{}
 document.title='NeonSplit · '+state.point+'/100 · '+point.title
 if(scroll)$('reading').scrollIntoView({block:'start'})
}
function choose(no,scroll=true){state.point=Math.min(100,Math.max(1,no));save();render(scroll)}
document.addEventListener('click',event=>{
 const btn=event.target.closest('button');if(!btn)return
 const d=btn.dataset
 if('group'in d){$('search').value='';choose(+d.group*10+1,false);$('search').scrollIntoView({block:'nearest'})}
 if('point'in d)choose(+d.point)
 if('next'in d)choose(state.point+1)
 if('prev'in d)choose(state.point-1)
})
$('reading').addEventListener('change',event=>{
 if(event.target.id!=='read')return
 const set=new Set(state.read)
 if(event.target.checked)set.add(state.point);else set.delete(state.point)
 state.read=[...set];save();progress();list()
})
$('search').addEventListener('input',list)
$('language').addEventListener('change',event=>{state.language=event.target.value;save();render()})
$('print').onclick=()=>{
 $('reading').innerHTML=data.points.map(article).join('')
 document.querySelectorAll('#reading input').forEach(x=>x.removeAttribute('id'))
 window.print()
 render()
}
const match=/^#point-(\d+)$/.exec(location.hash)
if(match&&+match[1]>=1&&+match[1]<=100)state.point=+match[1]
render()
