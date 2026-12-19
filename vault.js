// Local profiles. Only the encrypted envelope is exported, never a remembered key.
const utf8=new TextEncoder()
const random=n=>crypto.getRandomValues(new Uint8Array(n))
function encode(bytes){
  let s=''
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(s)
}
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
async function derive(password,salt){
  const material=await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:decode(salt),iterations:600000,hash:'SHA-256'},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
function params(record){
  return {name:'AES-GCM',iv:decode(record.iv),additionalData:utf8.encode(JSON.stringify(['wealthmaki',1,record.user,record.salt]))}
}
async function seal(user,salt,key,report){
  const record={version:1,user,salt,iv:encode(random(12))}
  const bytes=utf8.encode(JSON.stringify({rows:report.rows,history:report.history}))
  record.payload=encode(new Uint8Array(await crypto.subtle.encrypt(params(record),key,bytes)))
  return record
}
async function unseal(record,key){
  const clear=await crypto.subtle.decrypt(params(record),key,decode(record.payload))
  const report=JSON.parse(new TextDecoder().decode(clear))
  return verified(report.rows,report.history)
}
let db,session,pending,restoreRecord,mode='login'
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('wealthmaki-lock'):null
if(channel)channel.onmessage=e=>{
  if(session?.user===e.data)location.reload()
}
function connect(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('wealthmaki-v1',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('profiles')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
// Read, compare revision and replace inside one transaction to avoid lost updates.
function profile(user,change){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('profiles',change?'readwrite':'readonly')
    const store=tx.objectStore('profiles')
    const request=store.get(user)
    let value,error
    request.onsuccess=()=>{
      try{
        value=change?change(request.result):request.result
        if(change)store.put(value,user)
      }catch(err){error=err;tx.abort()}
    }
    tx.oncomplete=()=>resolve(value)
    tx.onabort=()=>reject(error||Error('บันทึกไม่ได้ โปรดตรวจสอบพื้นที่จัดเก็บ'))
  })
}
function currentRecord(saved){
  if(saved?.record.iv!==session.record.iv)throw Error('ข้อมูลเปลี่ยนในอีกแท็บ กรุณาโหลดหน้าใหม่ก่อนดำเนินการ')
}
function verified(rows,history){
  const balances=new Map()
  const chronological=[...rows].sort((a,b)=>iso(a.date).localeCompare(iso(b.date)))
  for(const r of chronological){
    const amount=(balances.get(r.fund)||0)+(['SUB','SWIN'].includes(r.type)?r.units:-r.units)
    if(amount!==r.balance||amount<0)throw Error('ยอดหน่วยไม่ต่อเนื่อง '+r.fund+' '+r.date+' โปรดตรวจรายงานหรือใช้ฉบับเต็ม')
    balances.set(r.fund,amount)
  }
  history.sort((a,b)=>iso(a.date).localeCompare(iso(b.date)))
  const marks=new Map(history.map(m=>[m.fund,m]))
  // Check every closing snapshot, including older reports imported out of order.
  const atDate=new Map()
  let i=0
  for(const m of history){
    while(i<chronological.length&&iso(chronological[i].date)<=iso(m.date)){
      const r=chronological[i++]
      atDate.set(r.fund,r.balance)
    }
    if((atDate.get(m.fund)||0)!==m.units)throw Error('ประวัติไม่ตรงกับยอดวันที่ '+m.date+' ของ '+m.fund)
  }
  for(const [fund,m] of marks){
    if((balances.get(fund)||0)!==m.units)throw Error('ยอดปลายงวดขัดกัน '+fund+' โปรดตรวจสอบไฟล์')
  }
  ledger(rows)
  return {rows,history,marks,funds:marks.size,end:history.length?iso(history.at(-1).date):''}
}
function fingerprint(r){
  return JSON.stringify([r.fund,r.date,r.type,r.amount,r.units,r.nav,r.balance,r.peer??null,r.gain??null])
}
function compare(old,incoming){
  const counts=new Map(),added=[],quotes=[]
  for(const r of old.rows){
    const k=fingerprint(r)
    counts.set(k,(counts.get(k)||0)+1)
  }
  for(const r of incoming.rows){
    const k=fingerprint(r)
    if(counts.get(k))counts.set(k,counts.get(k)-1)
    else added.push(r)
  }
  const history=new Map(old.history.map(m=>[JSON.stringify([m.fund,m.date]),m]))
  for(const [fund,m] of incoming.marks){
    const previous=history.get(JSON.stringify([fund,m.date]))
    if(!previous)quotes.push({fund,...m})
    else if(previous.units!==m.units||previous.value!==m.value)
      throw Error('ยอดปลายงวดวันเดียวกันไม่ตรงกัน '+fund+' '+m.date+' • ไม่ได้แก้ไขข้อมูลเดิม')
  }
  const report=verified([...old.rows,...added],[...old.history,...quotes])
  return {report,added,quotes,duplicates:incoming.rows.length-added.length}
}
function setMode(next){
  mode=next
  const creating=mode==='create'
  const title=creating?'สร้างบัญชีใหม่':mode==='restore'?'กู้คืนข้อมูล':'เข้าสู่ระบบ'
  $('heading').textContent=title
  $('unlock').textContent=title
  $('toggle').textContent=mode==='login'?'สร้างบัญชีใหม่':'กลับไปเข้าสู่ระบบ'
  $('restore').hidden=mode==='restore'
  $('user').readOnly=mode==='restore'
  $('confirmLabel').hidden=!creating
  $('confirm').required=creating
  $('password').autocomplete=creating?'new-password':'current-password'
  $('password').required=mode!=='login'
  $('password').placeholder=creating?'อย่างน้อย 12 ตัวอักษร':mode==='login'?'เว้นว่างได้เฉพาะบัญชีที่จำไว้':'รหัสผ่านเดิมของไฟล์สำรอง'
  $('password').value=$('confirm').value=''
  $('remember').checked=$('ipConsent').checked=$('geoConsent').checked=false
  $('authMessage').textContent=mode==='restore'?'กู้คืนได้เมื่อไม่มีชื่อผู้ใช้นี้ในเบราว์เซอร์ เพื่อป้องกันการเขียนทับ':''
}
$('toggle').onclick=()=>setMode(mode==='login'?'create':'login')
$('restore').onclick=()=>$('backupFile').click()
$('backupFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{
    const {version,user,salt,iv,payload}=JSON.parse(await file.text())
    if(version!==1||typeof user!=='string'||!user||decode(salt).length!==16||decode(iv).length!==12||typeof payload!=='string')throw Error()
    restoreRecord={version,user,salt,iv,payload}
    setMode('restore')
    $('user').value=user
  }catch{$('authMessage').textContent='ไฟล์สำรองไม่ถูกต้อง'}
}
function authBusy(busy){
  for(const id of ['unlock','toggle','restore','user','password','confirm','remember','ipConsent','geoConsent'])$(id).disabled=busy
}
$('login').onsubmit=async e=>{
  e.preventDefault()
  const user=$('user').value.trim().normalize('NFC').toLowerCase()
  const password=$('password').value
  if(!user)return
  authBusy(true)
  try{
    if(!crypto.subtle||!window.indexedDB)throw Error('ต้องใช้ HTTPS และอนุญาตให้เว็บไซต์จัดเก็บข้อมูล')
    if(!db)db=await connect()
    const existing=await profile(user)
    let record,key,report
    if(mode!=='login'&&existing)throw Error('มีชื่อผู้ใช้นี้แล้วในเบราว์เซอร์')
    if(mode==='create'){
      if(password.length<12)throw Error('ตั้งรหัสผ่านอย่างน้อย 12 ตัวอักษร')
      if(password!==$('confirm').value)throw Error('รหัสผ่านทั้งสองช่องไม่ตรงกัน')
      const salt=encode(random(16))
      key=await derive(password,salt)
      report=verified([],[])
      record=await seal(user,salt,key,report)
    }else{
      record=mode==='restore'?restoreRecord:existing?.record
      if(!record||record.user!==user)throw Error('ไม่พบบัญชีนี้ในเบราว์เซอร์')
      if(!password&&!existing?.key)throw Error('กรุณาใส่รหัสผ่าน')
      try{
        key=password?await derive(password,record.salt):existing.key
        report=await unseal(record,key)
      }catch{
        if(existing)await profile(user,saved=>{
          const failed=[...(saved.failed||[]),Date.now()].filter(t=>t>Date.now()-retention).slice(-100)
          return {...saved,failed,events:retain(saved.events).slice(-(1000-failed.length))}
        })
        throw Error('รหัสผ่านไม่ถูกต้องหรือข้อมูลเสียหาย')
      }
    }
    const remember=$('remember').checked||!password
    const {context,decision}=await beginVisit(user,key)
    const method=password?'รหัสผ่าน':'กุญแจที่จำไว้'
    const entered=await eventRecord(context,{create:'สร้างบัญชี',restore:'กู้คืนข้อมูล',login:'เข้าสู่ระบบ'}[mode],
      method+' · '+(remember?'จำเครื่อง':'ไม่จำเครื่อง')+' · '+report.rows.length+' รายการ')
    await profile(user,previous=>{
      if(previous?.record.iv!==existing?.record.iv||(!password&&!previous?.key))throw Error('ข้อมูลเปลี่ยน กรุณาลองอีกครั้ง')
      const failed=(previous?.failed||[]).filter(t=>t>Date.now()-retention)
      const events=retain([...(previous?.events||[]),decision,entered]).slice(-(1000-failed.length))
      return {record,key:remember?key:null,events,failed}
    })
    session={...context,record}
    updatePrivacy()
    $('authMessage').textContent=''
    $('login').reset()
    $('password').value=$('confirm').value=''
    $('identity').textContent=user+(remember?' · จำการเข้าสู่ระบบแล้ว':' · เข้ารหัสในเครื่อง')
    init(report)
    $('gate').hidden=true
    $('workspace').hidden=$('open').hidden=false
    navigator.storage?.persist?.().catch(()=>{})
  }catch(err){$('authMessage').textContent=err.message}
  finally{authBusy(false)}
}
$('logout').onclick=async()=>{
  try{
    const event=await eventRecord(session,'ออกจากระบบและลืมเครื่อง')
    await profile(session.user,saved=>appendEvent({...saved,key:null},event))
    channel?.postMessage(session.user)
    $('workspace').hidden=true
    location.reload()
  }catch{$('status').textContent='ลืมเครื่องไม่สำเร็จ โปรดตรวจสอบพื้นที่จัดเก็บ'}
}
$('backup').onclick=async()=>{
  try{await writeEvent('ขอดาวน์โหลดไฟล์สำรอง',data.rows.length+' รายการ')}
  catch{$('status').textContent='สำรองไม่ได้เนื่องจากบันทึกประวัติไม่สำเร็จ';return}
  const url=URL.createObjectURL(new Blob([JSON.stringify(session.record)],{type:'application/octet-stream'}))
  const link=el('a')
  link.href=url
  link.download='WealthMaki-'+new Date().toISOString().slice(0,10)+'.wmbackup'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
  $('status').textContent='ไฟล์สำรองเข้ารหัสด้วยรหัสผ่านบัญชีนี้ เก็บไว้ในที่ปลอดภัย'
}
function discard(){
  pending=null
  $('review').hidden=true
  $('comparison').replaceChildren()
}
$('cancel').onclick=()=>{noteEvent('ยกเลิกการนำเข้า');discard()}
$('open').onclick=()=>$('files').click()
$('files').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file||!session)return
  discard()
  $('open').disabled=true
  $('status').textContent='กำลังเปรียบเทียบกับข้อมูลที่บันทึกไว้…'
  try{
    const change=compare(data,await parsePDF(file))
    const {added,quotes,duplicates}=change
    const summary='รายการใหม่ '+added.length+' · ซ้ำ '+duplicates+' · ยอดปลายงวดใหม่ '+quotes.length
    await writeEvent('ตรวจสอบ PDF',summary)
    if(!added.length&&!quotes.length){
      $('status').textContent=summary+' • ข้อมูลตรงกัน ไม่มีการบันทึกซ้ำ'
      return
    }
    pending=change
    $('status').textContent=''
    const list=el('ul')
    for(const r of added)list.append(el('li',r.date+' · '+r.fund+' · '+r.type+' · '+baht(r.amount)))
    for(const m of quotes)list.append(el('li',m.date+' · '+m.fund+' · ปลายงวด '+baht(m.value)))
    $('comparison').append(el('div',summary),el('div','ตรวจว่าเป็นรายงานของ '+session.user+' ก่อนบันทึก ข้อมูลเดิมจะยังอยู่','basis'),list)
    $('review').hidden=false
    $('review').scrollIntoView()
  }catch(err){noteEvent('ตรวจสอบ PDF ไม่สำเร็จ');$('status').textContent='นำเข้าไม่ได้ • '+err.message+' • ยังไม่ได้บันทึก'}
  finally{$('open').disabled=false}
}
$('save').onclick=async()=>{
  if(!pending||!session)return
  const {report,added,quotes}=pending
  const controls=['save','cancel','open','logout','backup']
  controls.forEach(id=>$(id).disabled=true)
  try{
    const record=await seal(session.user,session.record.salt,session.key,report)
    const event=await eventRecord(session,'บันทึกข้อมูลใหม่','เพิ่ม '+added.length+' · ซ้ำ '+pending.duplicates+' · ยอดปลายงวด '+quotes.length+' · รวม '+report.rows.length+' รายการ')
    await profile(session.user,saved=>{
      currentRecord(saved)
      return appendEvent({...saved,record},event)
    })
    session.record=record
    discard()
    init(report)
    $('status').textContent='บันทึกแล้ว '+added.length+' รายการ · ยอดปลายงวดใหม่ '+quotes.length+' • ควรสำรองข้อมูลหลังบันทึก'
  }catch(err){noteEvent('บันทึกข้อมูลไม่สำเร็จ');$('status').textContent='บันทึกไม่สำเร็จ • '+err.message}
  finally{controls.forEach(id=>$(id).disabled=false)}
}
setMode('login')

// Reopen the sign-in screen on back/forward cache restoration.
window.addEventListener('pagehide',()=>{$('workspace').hidden=true})
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
