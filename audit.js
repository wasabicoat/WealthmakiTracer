// Each event uses a fresh IV and a different authenticated context from the portfolio.
const policyVersion='1'
const retention=90*86400000
function retain(events=[]){
  return events.filter(e=>e.time>Date.now()-retention).slice(-1000)
}
function auditParams(user,time,iv){
  return {name:'AES-GCM',iv,additionalData:utf8.encode(JSON.stringify(['audit',1,user,time]))}
}
async function eventRecord(context,action,detail='',time=Date.now()){
  const {user,key,visit,consent,place}=context
  const event={action,detail,visit,consent,place,policyVersion}
  const iv=random(12)
  const payload=await crypto.subtle.encrypt(auditParams(user,time,iv),key,utf8.encode(JSON.stringify(event)))
  return {time,iv,payload}
}
function appendEvent(saved,event){
  const failed=(saved.failed||[]).filter(t=>t>Date.now()-retention)
  const events=retain([...(saved.events||[]),event]).slice(-(1000-failed.length))
  return {...saved,events,failed}
}
async function writeEvent(action,detail=''){
  const event=await eventRecord(session,action,detail)
  await profile(session.user,saved=>appendEvent(saved,event))
}
function noteEvent(action,detail){
  writeEvent(action,detail).catch(()=>{$('auditWarning').textContent='บันทึกประวัติไม่สำเร็จ กรุณาตรวจพื้นที่จัดเก็บ'})
}
async function lookupIP(){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),6500)
  try{
    const response=await fetch('https://ipapi.co/json/',{
      credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:controller.signal
    })
    if(!response.ok)throw Error()
    const info=await response.json()
    if(info.error||typeof info.ip!=='string'||!/^[a-f\d:.]{2,45}$/i.test(info.ip))throw Error()
    const text=value=>typeof value==='string'?value.slice(0,100):'ไม่ทราบ'
    return 'IP '+info.ip+' · เมือง '+text(info.city)+' · จังหวัด/ภูมิภาค '+text(info.region)+' · ประเทศ '+text(info.country_name)+' (ประมาณจาก ipapi.co)'
  }catch{return 'ไม่สามารถตรวจ IP ได้ในครั้งนี้'}
  finally{clearTimeout(timer)}
}
function deviceLocation(){
  // Browsers may exclude time waiting for permission from the geolocation timeout.
  return new Promise(done=>{
    const timeout=setTimeout(()=>done('หมดเวลาขออนุญาตตำแหน่ง'),20000)
    const resolve=value=>{clearTimeout(timeout);done(value)}
    const unavailable='ไม่สามารถระบุตำแหน่งอุปกรณ์ได้'
    try{
      navigator.geolocation.getCurrentPosition(({coords:c})=>{
        resolve('พิกัด '+c.latitude.toFixed(5)+', '+c.longitude.toFixed(5)+' · ความแม่นยำประมาณ '+Math.ceil(c.accuracy)+' เมตร')
      },err=>resolve(err.code===1?'ไม่ได้รับอนุญาตจากอุปกรณ์':unavailable),
      {enableHighAccuracy:true,timeout:10000,maximumAge:0})
    }catch{resolve(unavailable)}
  })
}
async function beginVisit(user,key){
  const consent={ip:$('ipConsent').checked,geo:$('geoConsent').checked,at:Date.now()}
  const visit=encode(random(9))
  const context={user,key,visit,consent,place:{}}
  const decision=await eventRecord(context,'เลือกความยินยอม','',consent.at)
  if(consent.ip||consent.geo)$('authMessage').textContent='กำลังตรวจตำแหน่งตามที่เลือก…'
  const [ip,geo]=await Promise.all([consent.ip?lookupIP():null,consent.geo?deviceLocation():null])
  context.place={ip,geo}
  return {context,decision}
}
function choices(consent){
  return 'IP '+(consent.ip?'ยินยอม':'ไม่ยินยอม')+' · พิกัด '+(consent.geo?'ยินยอม':'ไม่ยินยอม')
}
function updatePrivacy(){
  const {consent,place}=session
  $('privacyState').textContent=[choices(consent),place.ip,place.geo].filter(Boolean).join(' • ')
  $('stopIP').hidden=!consent.ip
  $('stopGeo').hidden=!consent.geo
}
function withdraw(kind){
  session.consent={...session.consent,[kind]:false,at:Date.now()}
  session.place={...session.place,[kind]:null}
  updatePrivacy()
  writeEvent('ถอนความยินยอม',kind==='ip'?'IP':'พิกัดอุปกรณ์').then(refreshLog).catch(()=>{
    $('auditWarning').textContent='หยุดใช้ตำแหน่งแล้ว แต่บันทึกประวัติไม่สำเร็จ'
  })
}
$('stopIP').onclick=()=>withdraw('ip')
$('stopGeo').onclick=()=>withdraw('geo')
let logEntries=[]
function drawLog(){
  const box=$('logList')
  box.replaceChildren()
  for(const event of logEntries){
    if($('eventFilter').value&&event.action!==$('eventFilter').value)continue
    const item=el('details')
    item.append(el('summary',new Date(event.time).toLocaleString('th-TH')+' · '+event.action))
    item.append(el('div','บัญชี '+session.user+' · '+new Date(event.time).toISOString()))
    if(event.detail)item.append(el('div',event.detail))
    if(event.consent){
      item.append(el('div',choices(event.consent)+' · นโยบาย '+event.policyVersion+' · รอบ '+event.visit))
      for(const value of [event.place.ip,event.place.geo])if(value)item.append(el('div',value))
    }
    box.append(item)
  }
}
async function refreshLog(){
  const saved=await profile(session.user)
  logEntries=await Promise.all(retain(saved.events).map(async e=>{
    try{
      const plain=await crypto.subtle.decrypt(auditParams(session.user,e.time,e.iv),session.key,e.payload)
      return {...JSON.parse(new TextDecoder().decode(plain)),time:e.time}
    }catch{return {time:e.time,action:'ตรวจสอบความถูกต้องของรายการไม่ได้'}}
  }))
  for(const time of saved.failed||[]){
    if(time>Date.now()-retention)logEntries.push({time,action:'เข้าสู่ระบบไม่สำเร็จ'})
  }
  logEntries.sort((a,b)=>b.time-a.time)
  const filter=$('eventFilter'),value=filter.value
  filter.replaceChildren(new Option('ทุกเหตุการณ์',''),...[...new Set(logEntries.map(e=>e.action))].map(a=>new Option(a,a)))
  filter.value=[...filter.options].some(o=>o.value===value)?value:''
  drawLog()
}
$('eventFilter').onchange=drawLog
$('refreshLog').onclick=refreshLog
$('audit').ontoggle=async()=>{
  if(!$('audit').open||!session)return
  try{await writeEvent('เปิดประวัติการใช้งาน');await refreshLog()}
  catch{$('auditWarning').textContent='เปิดประวัติไม่สำเร็จ'}
}
