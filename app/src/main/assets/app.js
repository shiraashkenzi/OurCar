'use strict';
const M=CarModel, cfg=window.CAR_CONFIG;
const app=document.querySelector('#app'), nav=document.querySelector('#nav'), mode=document.querySelector('#mode');
const modal=document.querySelector('#modal'), modalForm=document.querySelector('#modalForm');
const names={yair:'יאיר',yitzchak:'יצחק'};
const nativeApp=!!window.AndroidBridge;
let state=null,revision=0,role=cfg.mode==='local'?'yair':null,store=null,page='home',ready=false,busy=false,periodIndex=-1,modalAction=null,toastTimer;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=x=>new Intl.NumberFormat('he-IL').format(x);
const money=x=>new Intl.NumberFormat('he-IL',{style:'currency',currency:'ILS',minimumFractionDigits:2,maximumFractionDigits:2}).format(x/100);
const km=x=>num(x)+' ק״מ';
const date=x=>new Date(x).toLocaleDateString('he-IL',{day:'numeric',month:'numeric',year:'numeric'});
const time=x=>new Date(x).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
const direction=net=>net>0?'יצחק צריך להעביר ליאיר':net<0?'יאיר צריך להעביר ליצחק':'החשבון מאוזן';
const iconPaths={
 car:'<path d="M3 15v-3l3-6h12l3 6v3M3 15h18v4h-3v-2H6v2H3zM3 12h18M7 14h1m8 0h1"/>',
 fuel:'<path d="M4 21V4h10v17M2 21h14M6 6h6v6H6zM14 10h2l3 3v5c0 2 3 2 3 0v-8l-3-4"/>',
 odo:'<circle cx="12" cy="12" r="9"/><path d="M12 12l4-4M5 12h2m10 0h2M12 5v2"/>',
 receipt:'<path d="M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM8 9h8M8 13h8"/>',
 transfer:'<path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4"/>'
};
const icon=n=>'<span class="action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+iconPaths[n]+'</svg></span>';
function act(name,label,kind,main=false){return '<button class="action '+(main?'main-action':'')+'" data-action="'+name+'">'+icon(kind)+'<span>'+label+'</span></button>';}
function showToast(text){const t=document.querySelector('#toast');t.textContent=text;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3300);}
function showError(e){const message=e?.message||'אירעה שגיאה.';app.innerHTML='<section class="intro-card"><h2>לא ניתן לטעון את הנתונים</h2><p class="error">'+esc(message)+'</p><button class="primary" data-action="reload">ניסיון נוסף</button></section>';nav.hidden=true;ready=false;}
function onChange(data){state=data.state;revision=data.revision;ready=true;render();}
function onAuth(nextRole,signedIn){
  role=nextRole;state=null;revision=0;ready=false;
  document.querySelector('#logout').hidden=!signedIn;
  mode.textContent=role?names[role]+' · משותף':'משותף';
  nav.hidden=true;
  if(!signedIn){renderLogin();return;}
  if(!role){app.innerHTML='<section class="intro-card"><h2>אין הרשאה</h2><p>חשבון זה אינו אחד משני החשבונות המוגדרים.</p><button class="primary" data-action="signout">יציאה</button></section>';return;}
  app.innerHTML='<section class="intro-card"><p>טוען את נתוני הרכב…</p></section>';
}
function renderLogin(){
  app.replaceChildren(document.querySelector('#loginTemplate').content.cloneNode(true));
  const form=document.querySelector('#loginForm'), err=document.querySelector('#loginError');
  const authError=()=>{err.textContent='הפעולה לא הצליחה. בדקו את פרטי החשבון ואת הגדרת Firebase.';err.hidden=false;};
  form.addEventListener('submit',async e=>{
    e.preventDefault();const data=new FormData(form),button=form.querySelector('[type=submit]');button.disabled=true;err.hidden=true;
    try{await store.signIn(data.get('email').trim(),data.get('password'));}catch{authError();}finally{button.disabled=false;}
  });
  document.querySelector('#resetPassword').onclick=async()=>{const email=form.elements.email;if(!email.reportValidity())return;try{await store.reset(email.value.trim());showToast('אם החשבון קיים, תישלח הודעת איפוס.');}catch{authError();}};
}
function flowRow(title,detail,value,sub=''){return '<div class="row-line"><div><strong>'+esc(title)+'</strong><span class="sub">'+esc(detail)+'</span></div><div class="right-value">'+esc(value)+(sub?'<small>'+esc(sub)+'</small>':'')+'</div></div>';}
function eventRow(e){
  let label='',value='',detail=time(e.at);
  if(e.type==='tripStart'){label='יאיר לקח את הרכב';value=km(e.odo);}
  if(e.type==='tripEnd'){label='יאיר החזיר את הרכב';value=km(e.odo);}
  if(e.type==='odometer'){label='עדכון קילומטראז׳';value=km(e.odo);}
  if(e.type==='fuel'){label=names[e.by]+' תדלק';value=money(e.amount);}
  if(e.type==='shared'){label='הוצאה משותפת · '+names[e.by];value=money(e.amount);}
  if(e.type==='payment'){label=names[e.by]+' העביר ל'+names[e.by==='yair'?'yitzchak':'yair'];value=money(e.amount);}
  if(e.note)detail+=' · '+e.note;
  return flowRow(label,detail,value);
}
function render(){
  if(!ready||!role)return;
  nav.hidden=!state;
  if(!state){
    app.innerHTML=role==='yair'?'<section class="intro-card"><span class="eyebrow">מתחילים כאן</span><h2>בוא נתחיל לנסוע</h2><p>יש להזין את הקילומטראז׳ המופיע כרגע בלוח המחוונים. מומלץ להתחיל כשהמיכל מלא, כדי שההתחשבנות תהיה מדויקת יותר.</p><form id="initialForm"><label>קריאת קילומטראז׳ התחלתית<input name="odo" type="text" inputmode="numeric" autocomplete="off" placeholder="לדוגמה 150000" required></label><p id="initialError" class="error" hidden></p><button class="primary">תחילת מעקב</button></form><button class="text-button" data-action="import">שחזור מגיבוי קיים</button></section>':'<section class="intro-card"><h2>ממתינים ליאיר</h2><p>ברגע שיאיר יפתח תקופת מעקב, הנתונים יופיעו כאן אוטומטית.</p></section>';
    const f=document.querySelector('#initialForm');if(f)f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector('button');button.disabled=true;try{await save(M.create(M.parseOdo(f.elements.odo.value)));}catch(e){const err=document.querySelector('#initialError');err.textContent=e.message;err.hidden=false;}finally{button.disabled=false;}};
    return;
  }
  for(const b of nav.querySelectorAll('button')){b.classList.toggle('active',b.dataset.page===page);b.setAttribute('aria-current',b.dataset.page===page?'page':'false');}
  if(page==='home')renderHome();else if(page==='history')renderHistory();else renderSettings();
}
function lastReading(){
  const p=M.current(state), e=p.events.slice().reverse().find(x=>['tripStart','tripEnd','odometer'].includes(x.type));
  return e ? {id:e.id,odo:e.odo} : {id:null,odo:p.startOdo};
}
function canCorrectLast(){return lastReading().id!==null||state.periods.length===1;}
function renderHome(){
  const p=M.current(state),s=M.totals(state),isOpen=!!s.active;
  app.innerHTML='<section class="balance simple-balance"><div class="eyebrow">יתרה לתשלום</div><div class="amount">'+money(Math.abs(s.overallNet))+'</div><p class="direction">'+direction(s.overallNet)+'</p>'+(s.previousNet?'<p class="hint">כולל יתרות מתקופות קודמות</p>':'')+'</section>'
  +(s.pendingFuel?'<div class="notice">כדי לחשב את חלוקת הדלק, יש לעדכן קילומטראז׳.</div>':'')
  +(isOpen?'<div class="notice green">יאיר משתמש ברכב · התחלה ב־'+km(s.active.odo)+'</div>':'')
  +(role==='yair'?'<div class="actions simple-actions">'+act(isOpen?'tripEnd':'tripStart',isOpen?'החזרתי את הרכב':'לקחתי את הרכב','car',true)+act('fuelYair','תדלקתי','fuel')+act('fuelYitzchak','יצחק תדלק','fuel')+act('odometer','עדכון קילומטראז׳','odo')+act('payment','העברנו כסף','transfer')+'</div>':'')
  +'<section class="card simple-details"><div class="card-head"><div><h3>נסיעות והוצאות</h3><span class="small">מ־'+date(p.startedAt)+'</span></div><span class="small">'+km(s.totalKm)+' בסך הכל</span></div>'
  +'<div class="metric-grid"><div class="metric"><div class="person"><span class="dot"></span>יאיר</div><b>'+km(s.yairKm)+'</b><span class="small">שילם '+money(s.paidYair)+'</span></div><div class="metric blue"><div class="person"><span class="dot blue"></span>יצחק</div><b>'+km(s.yitzchakKm)+'</b><span class="small">שילם '+money(s.paidYitzchak)+'</span></div></div>'
  +'<div class="compact-line"><span>סה״כ דלק</span><b>'+money(s.fuel)+'</b></div>'
  +(s.shared?'<div class="compact-line"><span>הוצאות משותפות</span><b>'+money(s.shared)+'</b></div>':'')
  +'<div class="compact-line"><span>קריאת קילומטראז׳ אחרונה<br><b>'+num(s.odometer)+'</b></span>'+(role==='yair'&&canCorrectLast()?'<button class="text-button" data-action="correctLast">תיקון קריאה</button>':'')+'</div>'+(nativeApp?'<button class="secondary" style="width:100%;margin-top:12px" data-action="shareSummary">שיתוף סיכום עם יצחק</button>':'')+'</section>';
}
function renderHistory(){
  let idx=periodIndex<0?state.periods.length-1:Math.min(periodIndex,state.periods.length-1);
  const p=state.periods[idx],s=M.summarize(p),options=state.periods.map((period,i)=>'<option value="'+i+'" '+(i===idx?'selected':'')+'>'+date(period.startedAt)+' — '+(period.closedAt?date(period.closedAt):'תקופה פעילה')+'</option>').reverse().join('');
  app.innerHTML='<div class="greeting"><div><h2>היסטוריית פעולות</h2><p>נסיעות, תדלוקים והעברות</p></div></div><label class="period-select">בחירת תקופה<select id="periodSelect">'+options+'</select></label><section class="card"><div class="card-head"><h3>סיכום תקופה</h3><span class="small">'+p.events.length+' פעולות</span></div>'+flowRow('מרחק כולל','יאיר: '+km(s.yairKm)+' | יצחק: '+km(s.yitzchakKm),km(s.totalKm))+flowRow('דלק','',money(s.fuel))+flowRow('הוצאות משותפות','',money(s.shared))+flowRow('יתרה לתקופה',direction(s.net),money(Math.abs(s.net)))+'</section><section class="card">'+(p.events.length?p.events.slice().reverse().map(e=>eventRow(e)+(role==='yair'&&idx===state.periods.length-1&&['tripStart','tripEnd','odometer'].includes(e.type)?'<button class="text-button edit-reading" data-action="correctReading" data-reading="'+esc(e.id)+'">תיקון קריאה</button>':'')).join(''):'<div class="empty">אין פעולות בתקופה הזו.</div>')+flowRow('קריאה בתחילת תקופה',date(p.startedAt),km(p.startOdo))+(role==='yair'&&state.periods.length===1?'<button class="text-button edit-reading" data-action="correctInitial">תיקון קריאה התחלתית</button>':'')+'</section>';
  document.querySelector('#periodSelect').onchange=e=>{periodIndex=Number(e.target.value);renderHistory();};
}
function renderSettings(){
  const s=M.totals(state);
  app.innerHTML='<div class="greeting"><div><h2>ניהול הרכב</h2><p>'+ (cfg.mode==='local'?'מצב מקומי · הנתונים בדפדפן זה בלבד':'מצב משותף · '+names[role])+'</p></div></div>'
  +(role==='yair'?'<section class="card"><h3>הוצאות נוספות</h3><button class="secondary" data-action="shared">רישום הוצאה משותפת</button></section>':'')
  +'<section class="card"><h3>תקופת מעקב</h3><p class="muted">קריאה אחרונה: '+km(s.odometer)+'. אפשר לסגור תקופה ולהתחיל חדשה. יתרות קודמות ממשיכות להיכלל ביתרה הכוללת.</p>'+(role==='yair'?'<button class="primary" data-action="closePeriod">סגירת תקופה ופתיחת חדשה</button>':'')+'</section>'
  +'<section class="card"><h3>גיבוי נתונים</h3><p class="muted">מומלץ לשמור גיבוי JSON באופן תקופתי, ובמיוחד לפני מעבר ממצב מקומי לענן.</p><div class="settings-buttons"><button class="secondary" data-action="export">הורדת גיבוי</button>'+(role==='yair'?'<button class="secondary" data-action="import">שחזור מגיבוי</button>':'')+'</div></section>'
  +(role==='yair'?'<section class="card"><h3>תיקון דיווח אחרון</h3><p class="muted">אפשר לבטל את הפעולה האחרונה בתקופה הפעילה ולדווח אותה מחדש. תקופות שנסגרו אינן ניתנות לביטול דרך כפתור זה.</p><button class="danger-button" data-action="undo" '+(M.current(state).events.length?'':'disabled')+'>ביטול הפעולה האחרונה</button></section>':'')
  +'<section class="card"><h3>כיצד מחושבת היתרה?</h3><p class="muted">יצחק = סה״כ הקילומטרים פחות נסיעות יאיר. הדלק מחולק ביחס למרחק; הוצאות משותפות מתחלקות חצי־חצי. כספים שהועברו מקוזזים מהיתרה. יש לעדכן את הקריאה אחרי נסיעות יצחק כדי שהסיכום יהיה עדכני.</p><p class="small">חלוקת הדלק היא אומדן יחסי. לסיכום מדויק יותר, מומלץ להתחיל ולסגור תקופה עם מיכל מלא ובאותו מצב מילוי.</p></section>';
}
const odoField=(last,initial='')=>'<label class="reading-label">קילומטראז׳<input class="reading-input" name="odo" type="text" inputmode="numeric" autocomplete="off" maxlength="11" placeholder="הקלד מספר" value="'+esc(initial)+'" required><span class="field-hint">קריאה קודמת: '+num(last)+'</span></label>';
const amountField='<label>סכום בשקלים<input name="amount" type="number" min="0.01" max="1000000" step="0.01" inputmode="decimal" placeholder="0.00" required></label>';
const byField=label=>'<label>'+label+'<select name="by"><option value="yair">יאיר</option><option value="yitzchak">יצחק</option></select></label>';
const noteField='<label>הערה (לא חובה)<input name="note" maxlength="160" placeholder="למשל: שם תחנה או סוג טיפול"></label>';
function openModal(title,fields,action,submitText='שמירה'){
  if(busy)return;modalAction=action;document.querySelector('#modalTitle').textContent=title;document.querySelector('#modalFields').innerHTML=fields;document.querySelector('#modalError').hidden=true;document.querySelector('#modalSubmit').textContent=submitText;document.querySelector('#modalSubmit').disabled=false;if(!modal.open)modal.showModal();const first=modalFieldsFirst();if(first){first.focus();if(first.type==="text"&&first.value)first.select();}
}
function modalFieldsFirst(){return document.querySelector('#modalFields input:not([type=checkbox]), #modalFields select');}
function desc(t){return '<p class="modal-description">'+esc(t)+'</p>';}
async function save(next){
  if(busy)throw new Error('מתבצעת שמירה, יש להמתין.');
  if(role!=='yair')throw new Error('הרשאת צפייה בלבד.');
  busy=true;
  try{await store.save(next,revision);showToast('הנתונים נשמרו');}finally{busy=false;}
}
modalForm.onsubmit=async e=>{
  e.preventDefault();const button=document.querySelector('#modalSubmit'),error=document.querySelector('#modalError');button.disabled=true;error.hidden=true;
  try{await modalAction(new FormData(modalForm));modal.close();}catch(e){error.textContent=e.message||'השמירה נכשלה.';error.hidden=false;}finally{button.disabled=false;}
};
for(const id of ['modalClose','modalCancel'])document.querySelector('#'+id).onclick=()=>{if(!busy)modal.close();};
modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
function exportBackup(){
  if(nativeApp){window.AndroidBridge.saveBackup(JSON.stringify(state,null,2));return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='our-car-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
window.receiveAndroidBackup=function(raw){
  if(!nativeApp||role!=='yair'||!ready)return;
  let parsed;
  try{parsed=M.validate(JSON.parse(raw));}catch{showToast('הגיבוי אינו תקין');return;}
  openModal('שחזור גיבוי',desc('השחזור מחליף את כל נתוני הרכב הנוכחיים.')+'<label><input style="display:inline;width:auto;min-height:0;margin:0 0 0 6px" type="checkbox" name="confirm" required>אני מאשר החלפה של כל הנתונים</label>',async()=>{await save(parsed);page='home';render();},'שחזור');
};
function importBackup(){
  if(nativeApp){window.AndroidBridge.openBackup();return;}
  openModal('שחזור גיבוי',desc('השחזור מחליף את כל נתוני הרכב הנוכחיים. מומלץ להוריד גיבוי של הנתונים הקיימים לפני השחזור.')+'<label>קובץ גיבוי JSON<input name="backup" type="file" accept=".json,application/json" required></label><label><input style="display:inline;width:auto;min-height:0;margin:0 0 0 6px" type="checkbox" name="confirm" required>אני מאשר החלפה של כל הנתונים</label>',async form=>{
    const file=form.get('backup');if(!file||file.size>4*1024*1024)throw new Error('יש לבחור קובץ JSON תקין עד 4MB.');
    let parsed;try{parsed=JSON.parse(await file.text());}catch{throw new Error('לא ניתן לקרוא את הקובץ.');}
    await save(M.validate(parsed));page='home';render();
  },'שחזור');
}
function shareSummary(){
  const s=M.totals(state),p=M.current(state);
  const summary=[
    'סיכום הרכב שלנו | '+date(p.startedAt)+' – '+date(new Date()),
    'קריאת קילומטראז׳: '+num(s.odometer),
    'יאיר: '+km(s.yairKm)+' | שולם '+money(s.paidYair),
    'יצחק: '+km(s.yitzchakKm)+' | שולם '+money(s.paidYitzchak),
    'דלק: '+money(s.fuel),
    'יתרה: '+direction(s.overallNet)+' — '+money(Math.abs(s.overallNet)),
    s.pendingFuel?'הדלק עדיין לא חולק.':''
  ].filter(Boolean).join('\n');
  window.AndroidBridge.shareSummary(summary);
}
function handleAction(action,readingId){
  if(action==='shareSummary'&&nativeApp&&state){shareSummary();return;}
  if(action==='reload'){location.reload();return;}
  if(action==='signout'){store.signOut().catch(showError);return;}
  if(action==='export'&&state){exportBackup();return;}
  if(role!=='yair'||!ready)return;
  if(action==='import'){importBackup();return;}
  if(!state)return;
  const s=M.totals(state);
  const add=(type,form,extra={})=>save(M.add(state,{type,...extra,note:form.get('note')||''}));
  if(['tripStart','tripEnd','odometer'].includes(action)){
    const title={tripStart:'לקחתי את הרכב',tripEnd:'החזרתי את הרכב',odometer:'עדכון קילומטראז׳'}[action];
    openModal(title,odoField(s.odometer)+(canCorrectLast()?'<button type="button" class="text-button modal-correction" data-action="correctLast">הקריאה הקודמת שגויה?</button>':''),form=>add(action,form,{odo:M.parseOdo(form.get('odo'))}));
  }else if(action==='correctLast'||action==='correctReading'||action==='correctInitial'){
    const p=M.current(state);
    const reading=action==='correctLast'?lastReading():action==='correctInitial'?{id:null,odo:p.startOdo}:p.events.find(e=>e.id===readingId);
    if(!reading)return;
    const id=reading.id===null?null:reading.id;
    if(id===null&&state.periods.length!==1)return;
    openModal('תיקון קריאה',desc('הזינו את הקריאה הנכונה במקום הקריאה שנשמרה.')+odoField(reading.odo,String(reading.odo)),form=>save(M.correctReading(state,id,M.parseOdo(form.get('odo')))),'עדכון');

  }else if(action==='fuelYair'||action==='fuelYitzchak'){
    const by=action==='fuelYair'?'yair':'yitzchak';
    openModal(by==='yair'?'תדלקתי':'יצחק תדלק',amountField,form=>add('fuel',form,{by,amount:M.toAgorot(form.get('amount'))}));
  }else if(action==='shared'){
    openModal('הוצאה משותפת',desc('ההוצאה תחולק 50/50, למשל ביטוח, טסט או טיפול.')+byField('מי שילם?')+amountField+noteField,form=>add('shared',form,{by:form.get('by'),amount:M.toAgorot(form.get('amount'))}));
  }else if(action==='payment'){
    openModal('העברת כסף',desc('רישום העברה שכבר בוצעה בין יאיר ליצחק. הסכום יופחת מחוב הצד ששילם.')+byField('מי העביר כסף לצד השני?')+amountField+noteField,form=>add('payment',form,{by:form.get('by'),amount:M.toAgorot(form.get('amount'))}));
  }else if(action==='closePeriod'){
    openModal('סגירת תקופה',desc('מומלץ לסגור במצב מילוי דומה לתחילת התקופה. הקריאה הזו תהיה גם הקריאה ההתחלתית של התקופה החדשה. חובות ימשיכו להופיע ביתרה הכוללת.')+odoField(s.odometer),async form=>{await save(M.close(state,M.parseOdo(form.get('odo'))));page='home';periodIndex=-1;render();},'סיום ופתיחה');
  }else if(action==='undo'){
    const event=M.current(state).events.at(-1);if(!event)return;
    openModal('ביטול פעולה אחרונה',desc('הפעולה הבאה תימחק:')+eventRow(event),()=>save(M.undo(state)),'ביטול הפעולה');
  }
}
document.body.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.page){page=b.dataset.page;if(page==='history')periodIndex=-1;render();}
  if(b.dataset.action)handleAction(b.dataset.action,b.dataset.reading);
});
document.querySelector('#logout').onclick=()=>store?.signOut().catch(showError);
(async function init(){
  try{
    if(cfg.mode==='firebase'){
      mode.textContent='מתחבר…';
      store=await CarStore.firebase(cfg,{onAuth,onChange,onError:showError});
    }else if(cfg.mode==='local'){
      mode.textContent='מקומי בלבד';store=CarStore.local(onChange,showError);
    }else throw new Error('מצב עבודה לא מוכר בקובץ config.js.');
  }catch(e){showError(e);}
  if(!nativeApp&&'serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(console.warn);
})();
