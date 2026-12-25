/* Business logic shared by browser and unit tests. All amounts use integer agorot. */
(function(root){
  'use strict';
  const people = ['yair','yitzchak'];
  const isMoney = x => Number.isSafeInteger(x) && x>0 && x<=100000000;
  const isOdo = x => Number.isSafeInteger(x) && x>=0 && x<=9999999;
  const dateOK = x => typeof x==='string' && Number.isFinite(Date.parse(x));
  const require = (condition, message) => { if(!condition) throw new Error(message); };
  const copy = x => JSON.parse(JSON.stringify(x));
  const now = () => new Date().toISOString();
  const uid = () => globalThis.crypto?.randomUUID?.() || `e-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const makePeriod = (odo, time=now()) => ({id:uid(), startOdo:odo, startedAt:time, events:[], closedAt:null});
  function create(odo,time=now()){
    require(isOdo(odo),'יש להזין קילומטראז׳ שלם ותקין.');
    require(dateOK(time),'תאריך לא תקין.');
    return {schemaVersion:1,periods:[makePeriod(odo,time)]};
  }
  const current = state => state.periods[state.periods.length-1];
  function summarize(period){
    require(isOdo(period.startOdo),'קילומטראז׳ התחלתי לא תקין.');
    let odometer=period.startOdo, active=null, yairKm=0;
    let fuel=0, shared=0, paidYair=0, paidYitzchak=0, transfer=0, tripCount=0;
    require(Array.isArray(period.events),'רשימת פעולות לא תקינה.');
    for (const e of period.events){
      require(e && typeof e.id==='string' && dateOK(e.at),'נתוני פעולה לא תקינים.');
      require(typeof e.note==='string' && e.note.length<=160,'הערה לא תקינה.');
      if(['tripStart','tripEnd','odometer'].includes(e.type)){
        require(isOdo(e.odo) && e.odo>=odometer,'הקריאה נמוכה מהקריאה הקודמת. אם הקריאה הקודמת שגויה, תקנו אותה לפני הזנה חדשה.');
        odometer=e.odo;
        if(e.type==='tripStart'){
          require(active===null,'כבר קיימת נסיעה פתוחה.');
          active={odo:e.odo,at:e.at};
        } else if(e.type==='tripEnd'){
          require(active!==null,'אין נסיעה פתוחה לסיום.');
          yairKm+=e.odo-active.odo; active=null; tripCount++;
        }
      } else if (e.type==='fuel'||e.type==='shared'){
        require(people.includes(e.by)&&isMoney(e.amount),'סכום או משלם לא תקינים.');
        if(e.type==='fuel') fuel+=e.amount; else shared+=e.amount;
        if(e.by==='yair') paidYair+=e.amount; else paidYitzchak+=e.amount;
      } else if(e.type==='payment'){
        require(people.includes(e.by)&&isMoney(e.amount),'העברה לא תקינה.');
        transfer += e.by==='yair' ? e.amount : -e.amount;
      } else throw new Error('סוג פעולה לא מוכר.');
    }
    // Distance observed during an open Yair trip must not be attributed to Yitzchak.
    const openKm=active ? odometer-active.odo : 0;
    const totalKm=odometer-period.startOdo;
    yairKm+=openKm;
    const yitzchakKm=totalKm-yairKm;
    require(yitzchakKm>=0,'מרחק נסיעות יאיר גדול מהמרחק הכולל.');
    const pendingFuel=totalKm===0 && fuel>0;
    const yairFuel=totalKm ? Math.round(fuel*yairKm/totalKm) : 0;
    const yitzchakFuel=totalKm ? fuel-yairFuel : 0;
    const yairShared=Math.round(shared/2), yitzchakShared=shared-yairShared;
    // For zero km, keep fuel unallocated (including paid fuel) until readings arrive.
    let yairFuelPaid=0;
    if(pendingFuel) for(const e of period.events) if(e.type==='fuel'&&e.by==='yair') yairFuelPaid+=e.amount;
    const net=paidYair-yairFuelPaid-yairFuel-yairShared+transfer;
    return {odometer,active,totalKm,yairKm,yitzchakKm,yairFuel,yitzchakFuel,yairShared,yitzchakShared,fuel,shared,paidYair,paidYitzchak,net,pendingFuel,tripCount};
  }
  function validate(state){
    require(state&&state.schemaVersion===1&&Array.isArray(state.periods)&&state.periods.length>0,'גיבוי לא תקין.');
    require(state.periods.length<=1000,'יותר מדי תקופות.');
    const ids=new Set();
    for(let i=0;i<state.periods.length;i++){
      const p=state.periods[i];
      require(typeof p.id==='string'&&!ids.has(p.id)&&dateOK(p.startedAt),'תקופה לא תקינה.');
      ids.add(p.id);
      require(p.events.length<=20000,'יותר מדי פעולות בתקופה.');
      for(const e of p.events){require(!ids.has(e.id),'מזהה כפול.');ids.add(e.id);}
      const s=summarize(p);
      if(i<state.periods.length-1){
        require(dateOK(p.closedAt)&&!s.active&&!s.pendingFuel,'תקופה סגורה לא תקינה.');
        require(state.periods[i+1].startOdo===s.odometer,'פער בין קריאות תקופות.');
      } else require(p.closedAt===null,'אין תקופה פעילה.');
    }
    return state;
  }
  function add(state,fields){
    const next=copy(state);
    const e={...fields,id:uid(),at:now(),note:String(fields.note||'').trim()};
    current(next).events.push(e);
    validate(next);
    return next;
  }
  // Corrections replace an existing reading instead of inventing a new trip.
  function correctReading(state,eventId,odo){
    require(isOdo(odo),'יש להזין קריאת קילומטראז׳ שלמה ותקינה.');
    const next=copy(state), p=current(next);
    if(eventId===null){
      require(next.periods.length===1,'קריאה זו שייכת לתקופה סגורה ואינה ניתנת לשינוי.');
      p.startOdo=odo;
    }else{
      const event=p.events.find(e=>e.id===eventId);
      require(event&&['tripStart','tripEnd','odometer'].includes(event.type),'לא נמצאה קריאה לתיקון.');
      event.odo=odo;
    }
    return validate(next);
  }
  function undo(state){
    const next=copy(state);
    require(current(next).events.length,'אין פעולה לביטול.');
    current(next).events.pop();
    return validate(next);
  }
  function close(state,odo){
    let next=copy(state);
    const old=current(next);
    require(!summarize(old).active,'יש לסיים את הנסיעה של יאיר לפני סגירת התקופה.');
    next=add(next,{type:'odometer',odo});
    const p=current(next);
    require(!summarize(p).pendingFuel,'אין מרחק לחישוב חלוקת הדלק. יש להשאיר את התקופה פתוחה.');
    p.closedAt=now();
    next.periods.push(makePeriod(odo,p.closedAt));
    return validate(next);
  }
  function totals(state){
    const active=summarize(current(state));
    const previousNet=state.periods.slice(0,-1).reduce((sum,p)=>sum+summarize(p).net,0);
    return {...active,previousNet,overallNet:previousNet+active.net};
  }
  function toAgorot(value){
    const str=String(value).trim();
    require(/^\d+(\.\d{1,2})?$/.test(str),'יש להזין סכום חיובי עם עד שתי ספרות אחרי הנקודה.');
    const parts=str.split('.');
    const amount=Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0'));
    require(isMoney(amount),'יש להזין סכום חיובי ותקין.');
    return amount;
  }
  function parseOdo(value){
    const raw=String(value).trim();
    require(/^\d+$/.test(raw)||/^\d{1,3}([, ]\d{3})+$/.test(raw),'יש להזין את המספר המלא שמופיע במד הקילומטראז׳.');
    const n=Number(raw.replace(/[, ]/g,''));
    require(isOdo(n),'קריאת קילומטראז׳ לא תקינה.'); return n;
  }
  const api={create,current,summarize,validate,add,undo,correctReading,close,totals,toAgorot,parseOdo};
  if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.CarModel=api;
})(typeof globalThis!=='undefined'?globalThis:this);
