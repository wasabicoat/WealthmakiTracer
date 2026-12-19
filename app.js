const $=id=>document.getElementById(id)
const types=[...$('kind').options].slice(1).map(o=>o.value)
const fmt=(v,n=2)=>v.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n})
const baht=cents=>'฿'+fmt(cents/100)
const qty=units=>fmt(units/10000,4)+' หน่วย'
function iso(date){
  const [d,m,y]=date.split('/')
  return [Number(y)-543,m,d].join('-')
}
function fixed(s,scale){
  const n=Number(s?.replaceAll(',',''))
  if(!Number.isFinite(n)) throw Error('ตรวจไม่พบตัวเลขในคอลัมน์ของรายงาน')
  return Math.round(n*scale)
}
// Keep PDF spacing between words. Some embedded Thai glyphs decode as NUL.
function fundTitle(items,header){
  const text=items.filter(i=>i.transform[4]>header.x+2 && Math.abs(i.transform[5]-header.y)<2)
    .map(i=>i.str).join('').trim()
    .replace(/ +\x00/g,'์')
    .replace(/(หุ)\x00น/g,'$1้น')
    .replace(/ปุ\x00น/g,"ปุ่น")
    .replace(/(จ|น|ค)\x00([าว])/g,'$1่$2')
    .replace(/\x00/g,'�')
  return text.startsWith('กองทุน')?text:''
}
function searchable(text){
  return text.toUpperCase().replace(/\s+/g,'')
}
function fundLabel(r,tag){
  const label=el(tag,r.fund,tag==='button'?'link':'')
  label.append(el('span',categoryOf(r),'category'))
  if(r.fullName)label.append(el('span',r.fullName,'full-name'))
  return label
}
async function parsePDF(file){
  const task=loadPDF({data:await file.arrayBuffer(),isEvalSupported:false,useWorkerFetch:false})
  const rows=[],marks=new Map()
  let fund,fullName,active=false,balance=0,end='',funds=0
  try{
    const doc=await task.promise
    for(let page=1;page<=doc.numPages;page++){
      const {items}=await (await doc.getPage(page)).getTextContent()
      const cells=items.filter(i=>i.str.trim()).map(i=>({
        text:i.str.trim(),x:Math.round(i.transform[4]),y:i.transform[5]
      }))
      cells.sort((a,b)=>b.y-a.y)
      for(const c of cells){
        if(c.x===61 && /^[A-Z0-9]/.test(c.text)){
          fund=c.text
          fullName=fundTitle(items,c)
        }
        if(c.x!==28||!/^\d\d\/\d\d\/\d{4}$/.test(c.text))continue
        const line=cells.filter(i=>Math.abs(i.y-c.y)<2).sort((a,b)=>a.x-b.x)
        const [date,type,a,b,u,v,g,h]=line.map(i=>i.text)
        if(type==='BB'){
          if(!fund||active||fixed(b,10000)!==0) throw Error('ต้องใช้รายงานเต็มที่เริ่มจากยอดศูนย์')
          active=true
          funds++
          balance=0
          continue
        }
        if(!active)throw Error('อ่านลำดับกองทุนไม่ได้')
        if(type==='EB'){
          if(fixed(b,10000)!==balance)throw Error('ยอดคงเหลือไม่ตรงกับรายงาน')
          marks.set(fund,{date,value:fixed(u,100),units:balance})
          if(iso(date)>end)end=iso(date)
          active=false
          fund=null
          continue
        }
        if(!types.includes(type))throw Error('พบประเภทธุรกรรมที่ยังไม่รองรับ')
        const out=type==='RED'||type==='SWOUT'
        const units=fixed(u,10000)
        balance+=out?-units:units
        if(units<=0||balance<0||balance!==fixed(v,10000))throw Error('จำนวนหน่วยไม่ตรงกับรายงาน หน้า '+page)
        rows.push({fund,fullName,date,type,page,units,amount:fixed(a,100),nav:fixed(b,10000)/10000,
          gain:out?fixed(g,100):null,peer:type==='SWIN'?g:h})
      }
    }
    if(!rows.length||active)throw Error('ไม่พบรายงานครบถ้วน')
    return {rows,end,funds,marks}
  }finally{await task.destroy()}
}
// Integer units (1/10000) and satang. Preserve the statement's order within a day.
function ledger(source, historical=false){
  const rows=source.map((r,id)=>({...r,id:r.id??id,time:iso(r.date),left:r.units,from:[],to:[]}))
    .sort((a,b)=>a.time.localeCompare(b.time))
  const lots=new Map()
  for(const r of rows){
    if(!lots.has(r.fund))lots.set(r.fund,[])
    const queue=lots.get(r.fund)
    if(['SUB','SWIN'].includes(r.type)){
      queue.push(r)
      continue
    }
    let allocated=0
    while(r.left){
      const lot=queue[0]
      if(!lot)throw Error('ไม่มีหน่วยต้นทางเพียงพอ')
      const units=Math.min(lot.left,r.left)
      lot.left-=units
      r.left-=units
      const total=Math.round(r.amount*(r.units-r.left)/r.units)
      const edge={units,amount:total-allocated}
      allocated=total
      lot.to.push({...edge,row:r})
      r.from.push({...edge,row:lot})
      if(!lot.left)queue.shift()
    }
  }
  for(const out of rows.filter(r=>r.type==='SWOUT')){
    const matches=rows.filter(r=>r.type==='SWIN'&&r.fund===out.peer&&r.peer===out.fund
      &&r.amount===out.amount&&r.time>=out.time)
    if(historical && !matches.length)continue
    if(matches.length!==1||matches[0].from.length)throw Error('จับคู่สับเปลี่ยนไม่ได้แน่ชัด')
    const entry=matches[0]
    out.to.push({row:entry})
    entry.from.push({row:out})
  }
  if(rows.some(r=>r.type==='SWIN'&&!r.from.length))throw Error('ไม่พบต้นทางของรายการรับเข้า')
  return rows
}
const demo=[
 ['02/01/2568','SUB','DEMO-A',10000,1000],
 ['01/03/2568','SUB','DEMO-A',6000,500],
 ['08/04/2568','SWOUT','DEMO-A',7200,600,'DEMO-B',1200],
 ['09/04/2568','SWIN','DEMO-B',7200,360,'DEMO-A'],
 ['20/05/2568','RED','DEMO-A',5500,500,null,300],
 ['10/06/2568','RED','DEMO-B',2200,100,null,200]
].map(([date,type,fund,amount,units,peer,gain])=>({date,type,fund,fullName:fund==='DEMO-A'?'กองทุนหุ้นตัวอย่าง':'กองทุนตราสารหนี้ตัวอย่าง',amount:amount*100,units:units*10000,nav:amount/units,peer,gain:gain==null?null:gain*100}))
let data,rows,selected,direction=-1
function init(report){
  report.rows.forEach((r,id)=>r.id=id)
  ledger(report.rows)
  data=report
  const groups=new Map()
  for(const row of report.rows){
    const name=categoryOf(row)
    if(!groups.has(name))groups.set(name,new Set())
    groups.get(name).add(row.fund)
  }
  for(const id of ['originType','category']){
    $(id).replaceChildren(new Option('ทุกประเภทกองทุน',''),
      ...Array.from(groups,([name,set])=>new Option(name+' ('+set.size+')',name)))
  }
  $('until').max=data.end
  $('until').value=data.end
  $('year').replaceChildren(new Option('ทุกปี',''),...[...new Set(data.rows.map(r=>r.date.slice(-4)))].sort().reverse().map(y=>new Option(y,y)))
  $('notice').textContent=data.rows===demo?'ข้อมูลจำลอง • กด “เปิด PDF” แล้วเลือกไฟล์รายงานธุรกรรมเพื่อดูประวัติจริงของคุณ':
    'อ่านครบ '+data.funds+' กองทุน · '+data.rows.length+' รายการ • เลือกธุรกรรมในตาราง แล้วกดที่ก้อนเงินเพื่อไล่ดูต่อ'
  selected=null
  $('query').value=$('year').value=$('kind').value=''
  replay()
}
function replay(){
  const cutoff=$('until').value||data.end
  rows=ledger(data.rows.filter(r=>iso(r.date)<=cutoff),true)
  showProfit(cutoff)
  purchases=allocateOrigins(rows,data.marks,cutoff)
  showOrigins()
  selected=rows.find(r=>r.id===selected?.id)??rows.find(r=>r.to.length>1)??rows.at(-1)
  types.forEach(t=>{
    const card=document.querySelector('article.'+t)
    const group=rows.filter(r=>r.type===t)
    card.querySelector('strong').textContent=baht(group.reduce((s,r)=>s+r.amount,0))
    card.querySelector('div').textContent=group.length+' รายการ'
  })
  render()
}
function el(tag,text,cls){
  const e=document.createElement(tag)
  e.textContent=text??''
  if(cls)e.className=cls
  return e
}
function choose(r){
  selected=r
  render()
  $('trace').focus({preventScroll:true})
  $('trace').scrollIntoView({block:'start'})
}
function badge(r){return el('b',$('kind').options[types.indexOf(r.type)+1].text,r.type)}
function node(r,edge){
  const card=el(edge?'button':'div',null,edge?'node':'node focus')
  card.append(badge(r),fundLabel(r,'strong'),el('em',r.date+' · '+baht(r.amount)),el('em',qty(r.units)+' · NAV '+fmt(r.nav,4)))
  if(edge){
    card.onclick=()=>choose(r)
    card.append(el('div',edge.units?'ส่วนที่เชื่อมกัน '+qty(edge.units)+' · '+baht(edge.amount):'รายการคู่สับเปลี่ยน','branch'))
  }else{
    if(r.gain!=null)card.append(el('em','กำไร/ขาดทุน '+baht(r.gain)))
    if(r.page)card.append(el('em','PDF หน้า '+r.page+' · รายการ #'+(r.id+1)))
  }
  return card
}
function trace(r){
  const box=$('paths')
  box.replaceChildren()
  $('hint').textContent='แบ่งล็อตโดยประมาณด้วย FIFO · กดแต่ละก้อนเพื่อดูต่อ'
  if(!r){box.textContent='ยังไม่มีรายการถึงวันที่เลือก';return}
  const flow=el('div',null,'flow')
  const [before,center,after]=['01  เงินมาจากไหน','02  รายการที่เลือก','03  เงินไปไหน'].map(label=>{
    const stage=el('div',null,'stage'),list=el('div')
    stage.append(el('h3',label),list)
    flow.append(stage)
    return list
  })
  center.append(node(r))
  for(const e of r.from)before.append(node(e.row,e))
  for(const e of r.to)after.append(node(e.row,e))
  if(r.type==='SUB')before.append(el('div','เงินซื้อใหม่ · '+baht(r.amount),'node'))
  if(r.type==='RED')after.append(el('div','ขายคืนเป็นเงินสด · '+baht(r.amount),'node'))
  if(r.type==='SWOUT'&&!r.to.length)after.append(el('div','รอรับเข้า '+r.peer+' · '+baht(r.amount),'node'))
  if(r.left)after.append(el('div','ยังถืออยู่ใน '+r.fund+' · '+qty(r.left),'node'))
  const related=purchases.filter(p=>p.path.has(r))
  if(related.length){
    const block=el('div',null,'related')
    block.append(el('h3','ผลรวมของเงินซื้อที่เกี่ยวข้อง '+related.length+' ก้อน'))
    block.append(resultLine(combine(related)),el('div','รวมทุกปลายทางของเงินต้นเหล่านี้ แม้เลือกเพียงบางส่วนของเส้นทาง','basis'))
    box.append(block)
  }
  box.append(flow,route(r))
}
function render(){
  trace(selected)
  const visible=rows.filter(r=>(!$('category').value||categoryOf(r)===$('category').value)
    &&(!$('kind').value||r.type===$('kind').value)
    &&(!$('year').value||r.date.endsWith($('year').value))
    &&searchable(r.fund+' '+r.fullName).includes(searchable($('query').value)))
    .sort((a,b)=>direction*a.time.localeCompare(b.time))
  $('count').textContent=visible.length+' รายการ'
  const body=document.querySelector('tbody')
  body.replaceChildren()
  if(!visible.length){
    const cell=body.insertRow().insertCell()
    cell.colSpan=6
    cell.textContent='ไม่พบรายการที่ตรงกับตัวกรอง'
  }
  for(const r of visible){
    const tr=body.insertRow()
    if(r===selected)tr.className='active'
    tr.onclick=()=>choose(r)
    tr.insertCell().textContent=r.date
    tr.insertCell().append(fundLabel(r,'button'))
    tr.insertCell().append(badge(r))
    for(const n of [fmt(r.units/10000,4),fmt(r.nav,4),baht(r.amount)])tr.insertCell().textContent=n
  }
}
$('open').onclick=()=>$('files').click()
$('files').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  $('open').disabled=true
  $('notice').textContent='กำลังตรวจสอบยอดหน่วยและคู่สับเปลี่ยน…'
  try{init(await parsePDF(file))}
  catch(err){
    $('notice').textContent='เปิดไม่ได้ • ยังแสดงข้อมูลเดิม ('+(data.rows===demo?'ตัวอย่าง':'รายงานก่อนหน้า')+') '+err.message
  }finally{$('open').disabled=false}
}
$('clear').onclick=()=>init({rows:demo,end:'2025-06-10',marks:new Map([['DEMO-A',{date:'10/06/2568',units:4000000,value:460000}],['DEMO-B',{date:'10/06/2568',units:2600000,value:572000}]])})
$('latest').onclick=()=>{$('until').value=data.end; replay()}
$('until').onchange=replay
$('reset').onclick=()=>{$('query').value=$('year').value=$('kind').value=''; setCategory('')}
$('order').onclick=()=>{
  direction*=-1
  $('order').textContent=direction===1?'วันที่ ↑':'วันที่ ↓'
  render()
}
for(const id of ['query','year','kind']) $(id).oninput=render
// Traverse each direction separately so sibling purchases do not enter a selected lot's route.
function route(root){
  const connected=new Set([root])
  function walk(r,key){
    for(const {row} of r[key]){
      if(connected.has(row))continue
      connected.add(row)
      walk(row,key)
    }
  }
  walk(root,'from')
  walk(root,'to')
  const route=el('div',null,'route')
  route.append(el('h3','เส้นทางทั้งหมดที่เชื่อมกับรายการนี้ · เรียงตามเวลา'))
  const strip=el('div',null,'strip')
  for(const item of rows.filter(i=>connected.has(i))){
    const button=el('button',null,item===root?'step chosen':'step')
    button.append(badge(item),fundLabel(item,'strong'),el('small',item.date),el('div',baht(item.amount)))
    if(item.left)button.append(el('em','เหลือ '+qty(item.left)))
    if(item.type==='RED')button.append(el('em','เงินสด'))
    if(item.type==='SWOUT'&&!item.to.length)button.append(el('em','รอรับเข้า'))
    button.onclick=()=>choose(item)
    strip.append(button)
  }
  route.append(strip,el('span','แสดงยอดเต็มของแต่ละรายการ • ดูเฉพาะส่วนที่แบ่งจากล็อตในช่องด้านบน'))
  return route
}

function signed(value){
  return value==null?'—':(value>0?'+':value<0?'−':'')+baht(Math.abs(value))
}
function profitFigure(label,value){
  const cell=el('div',label)
  cell.append(el('strong',signed(value),value>0?'positive':value<0?'negative':''))
  return cell
}
function showProfit(cutoff){
  const panel=$('profit')
  panel.replaceChildren()
  if(!rows.length){panel.textContent='ยังไม่มีเงินลงทุน ณ วันที่เลือก';return}
  const funds=new Map()
  let bought=0,realized=0,held=0,market=0,complete=true
  for(const r of rows){
    if(!funds.has(r.fund))funds.set(r.fund,{row:r,cost:0,units:0,closed:0})
    const f=funds.get(r.fund)
    if(r.type==='SUB')bought+=r.amount
    if(r.type==='SUB'||r.type==='SWIN'){
      f.cost+=r.amount
      f.units+=r.units
    }else{
      // The statement's proceeds less reported gain give the disposed cost basis.
      f.cost-=r.amount-r.gain
      f.units-=r.units
      f.closed+=r.gain
      realized+=r.gain
    }
  }
  for(const f of funds.values()){
    const mark=data.marks.get(f.row.fund)
    if(!f.units)f.value=0
    else if(mark&&iso(mark.date)<=cutoff&&mark.units===f.units){
      f.value=mark.value
      f.date=mark.date
    }else{
      complete=false
      continue
    }
    f.open=f.value-f.cost
    f.total=f.closed+f.open
    held+=f.open
    market+=f.value
  }
  const total=complete?realized+held:null
  const summary=el('div',null,'profits')
  const main=profitFigure('กำไรขาดทุนสะสมทั้งพอร์ต (ทุกประเภท)',total)
  if(complete&&bought)main.append(el('span',fmt(total/bought*100)+'% ของยอดซื้อใหม่สะสม'))
  summary.append(main,profitFigure('ขายคืนและสับเปลี่ยนออกแล้ว',realized),profitFigure('ส่วนที่ยังถืออยู่',complete?held:null))
  panel.append(summary,el('div',complete?
    'มูลค่าคงเหลือ '+baht(market)+' · ต้นทุนคงเหลือ '+baht(market-held)+' · ใช้ยอดปลายงวดตามวันที่ของแต่ละกองทุน':
    'ไม่มีราคาย้อนหลังครบทุกกองทุน ณ วันที่เลือก จึงแสดง — ในส่วนที่ยังประเมินไม่ได้','basis'))
  const details=el('details')
  details.append(el('summary','ดูผลเฉพาะช่วงที่อยู่ในแต่ละกองทุน ('+funds.size+')'))
  for(const f of [...funds.values()].sort((a,b)=>(b.total??-Infinity)-(a.total??-Infinity))){
    const line=el('div',null,'profits fund-result')
    const name=fundLabel(f.row,'button')
    name.onclick=()=>choose(f.row)
    const info=el('div')
    info.append(name,el('div',!f.units?'ปิดสถานะแล้ว':f.date?'มูลค่า '+baht(f.value)+' ณ '+f.date:'ไม่มีราคาย้อนหลัง'))
    line.append(info,profitFigure('ขาย / สับเปลี่ยน',f.closed),profitFigure('ยังถือ',f.open),profitFigure('รวม',f.total))
    details.append(line)
  }
  panel.append(details,el('div','คำนวณจากรายการในรายงานเท่านั้น ไม่รวมเงินปันผลที่ไม่ได้ระบุ • เปอร์เซ็นต์เป็นผลสะสม ไม่ใช่ผลตอบแทนต่อปี','basis'))
}

function categoryOf(r){
  const code=searchable(r.fund), name=searchable(r.fullName||'')
  if(code.includes('THAIESGX'))return 'Thai ESGX'
  if(code.includes('THAIESG')||name.includes('ไทยเพื่อความยั่งยืน'))return 'Thai ESG'
  if(code.includes('RMF')||name.includes('เพื่อการเลี้ยงชีพ'))return 'RMF'
  if(code.includes('SSFX')||name.includes('เพื่อการออมพิเศษ'))return 'SSFX'
  if(code.includes('SSF')||name.includes('เพื่อการออม'))return 'SSF'
  if(code.includes('LTF')||name.includes('หุ้นระยะยาว'))return 'LTF'
  if(/เงินลงทุนเดิม|ครบเงื่อนไขทางภาษี/.test(name))return 'เงินเดิม / ครบเงื่อนไขภาษี'
  return 'ทั่วไป / ไม่ระบุสิทธิ'
}

let purchases=[]
// Split terminal proceeds in satang, rounding cumulative shares so the sum stays exact.
function distribute(total,parts,weight,assign){
  const sum=parts.reduce((n,p)=>n+weight(p),0)
  let used=0,paid=0
  for(const part of parts){
    used+=weight(part)
    const end=used===sum?total:Math.round(total*(used/sum))
    assign(part,end-paid)
    paid=end
  }
}
function allocateOrigins(events,marks,cutoff){
  const roots=new Map(),positions=new Map()
  for(const r of events){
    if(r.type==='SUB')roots.set(r,{root:r,path:new Set(),cost:r.amount,cash:0,held:0,pending:0,known:true,ends:[]})
    if(r.left){
      if(!positions.has(r.fund))positions.set(r.fund,[])
      positions.get(r.fund).push(r)
    }
  }
  // Only cash, unsettled transfers and surviving units are endpoints.
  // A switch itself never contributes additional profit or new capital.
  function back(r,amount,key,label,path=[]){
    const chain=[r,...path]
    if(r.type==='SUB'){
      const p=roots.get(r)
      chain.forEach(node=>p.path.add(node))
      if(amount==null)p.known=false
      else p[key]+=amount
      p.ends.push({label,amount})
    }else if(r.type==='SWIN'){
      back(r.from[0].row,amount,key,label,chain)
    }else{
      distribute(amount??0,r.from,e=>e.units,(e,value)=>
        back(e.row,amount==null?null:value,key,label,chain))
    }
  }
  for(const r of events){
    if(r.type==='RED')back(r,r.amount,'cash','ขายคืน '+r.fund+' · '+r.date)
    if(r.type==='SWOUT'&&!r.to.length)back(r,r.amount,'pending','รอรับเข้า '+r.peer)
  }
  for(const [fund,lots] of positions){
    const mark=marks.get(fund)
    const priced=mark&&iso(mark.date)<=cutoff&&mark.units===lots.reduce((n,r)=>n+r.left,0)
    distribute(priced?mark.value:0,lots,r=>r.left,(r,value)=>
      back(r,priced?value:null,'held','ยังถือ '+fund+(priced?' · '+mark.date:' · ไม่มีราคา')))
  }
  return [...roots.values()]
}
function combine(list){
  const out={cost:0,cash:0,held:0,pending:0,known:true}
  for(const part of list){
    for(const k of ['cost','cash','held','pending'])out[k]+=part[k]
    out.known&&=part.known
  }
  out.gain=out.known?out.cash+out.held+out.pending-out.cost:null
  return out
}
function resultLine(p){
  const line=el('div',null,'return-line')
  for(const [key,title] of [['cost','เงินซื้อเดิม'],['cash','ขายคืนแล้ว'],['held','ยังถืออยู่'],['pending','รอรับเข้า']]){
    if(key==='pending'&&!p.pending)continue
    const col=el('div',title)
    col.append(el('strong',key==='held'&&!p.known?'ไม่มีราคา':baht(p[key])))
    line.append(col)
  }
  const gain=profitFigure(!p.known?'ยังสรุปไม่ได้':p.gain<0?'ขาดทุนสุทธิ':p.gain>0?'กำไรสุทธิ':'เท่าทุน',p.gain)
  if(p.known&&p.cost)gain.append(el('span',fmt(p.gain/p.cost*100)+'%'))
  line.append(gain)
  return line
}
function showOrigins(){
  const box=$('origins'),type=$('originType').value
  const list=purchases.filter(p=>!type||categoryOf(p.root)===type)
  box.replaceChildren()
  if(!list.length){box.textContent='ไม่มีเงินซื้อใหม่ในกลุ่มนี้ถึงวันที่เลือก';return}
  box.append(resultLine(combine(list)),el('div','ขายคืน + มูลค่าที่ยังถือ + เงินรอรับเข้า − เงินเงินซื้อเดิม • ไม่บวกยอดสับเปลี่ยนซ้ำ','basis'))
  box.append(el('div','จัดกลุ่มตามกองแรกที่ซื้อ • ประมาณรายล็อตด้วย FIFO และเฉลี่ยตามสัดส่วนหน่วยเมื่อรวมเงินหลายก้อน • ใช้ราคาปลายงวดใน PDF','basis'))
  const groups=new Map()
  for(const p of list){
    if(!groups.has(p.root.fund))groups.set(p.root.fund,[])
    groups.get(p.root.fund).push(p)
  }
  const outer=el('details')
  outer.append(el('summary','ดูต้นทาง '+groups.size+' กองทุน · '+list.length+' ก้อน'))
  for(const group of [...groups.values()].sort((a,b)=>Number(b.some(p=>p.path.size>1))-Number(a.some(p=>p.path.size>1)))){
    const details=el('details'),title=el('summary')
    const names=new Set(group.flatMap(p=>[...p.path].filter(r=>r.type==='SWIN').map(r=>r.fund)))
    title.append(group[0].root.fund+' · '+group.length+' ก้อน',el('span',categoryOf(group[0].root),'category'))
    if(names.size)title.append(el('div','สับเปลี่ยนไป '+[...names].join(', '),'basis'))
    title.append(resultLine(combine(group)))
    details.append(title)
    for(const p of group){
      const lot=el('div',null,'lot')
      const button=el('button','ดูเส้นทาง · ซื้อ '+p.root.date+' #'+(p.root.id+1))
      button.onclick=()=>choose(p.root)
      lot.append(button,resultLine(combine([p])))
      for(const end of p.ends)lot.append(el('div',end.label+' • '+(end.amount==null?'—':baht(end.amount)),'basis'))
      details.append(lot)
    }
    outer.append(details)
  }
  box.append(outer)
}
function setCategory(value){
  $('originType').value=$('category').value=value
  showOrigins()
  render()
}
for(const id of ['originType','category'])$(id).onchange=e=>setCategory(e.target.value)
$('clear').click()
