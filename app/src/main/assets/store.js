/* Local persistence and optional real-time Firebase persistence. */
window.CarStore = (function(){
  const key='our-car-ledger-v1';
  function loadLocal(){
    const raw=localStorage.getItem(key);
    if(!raw) return {revision:0,state:null};
    const data=JSON.parse(raw);
    if(!Number.isSafeInteger(data.revision)||data.revision<0) throw new Error('גיבוי מקומי לא תקין.');
    if(data.state) CarModel.validate(data.state);
    return data;
  }
  function local(onChange,onError){
    const read=()=>{try{onChange(loadLocal());}catch(e){onError(e);}};
    addEventListener('storage',e=>{if(e.key===key)read();});
    read();
    return {
      async save(state,revision){
        CarModel.validate(state);
        const fresh=loadLocal();
        if(fresh.revision!==revision) throw new Error('הנתונים השתנו בחלון אחר. יש לרענן ולנסות שוב.');
        const data={revision:revision+1,state};
        localStorage.setItem(key,JSON.stringify(data));
        onChange(data);
      }
    };
  }
  async function firebase(config,callbacks){
    if(!config.firebase.apiKey||!config.firebase.projectId||!config.firebase.authDomain||!config.firebase.appId||!config.yairUid||!config.yitzchakUid||config.yairUid===config.yitzchakUid) throw new Error('חסרים פרטי Firebase או מזהי משתמשים בקובץ config.js.');
    // Pinned SDK modules, loaded only in Firebase mode.
    const base='https://www.gstatic.com/firebasejs/11.10.0/';
    const [app,authLib,dbLib]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
    const instance=app.initializeApp(config.firebase);
    const auth=authLib.getAuth(instance), db=dbLib.getFirestore(instance);
    const ref=dbLib.doc(db,'cars','shared-car');
    let unsubscribe=null, role=null;
    authLib.onAuthStateChanged(auth,user=>{
      if(unsubscribe){unsubscribe();unsubscribe=null;}
      role=!user?null:user.uid===config.yairUid?'yair':user.uid===config.yitzchakUid?'yitzchak':null;
      callbacks.onAuth(role,!!user);
      if(!role) return;
      unsubscribe=dbLib.onSnapshot(ref,snapshot=>{
        try {
          if(!snapshot.exists()) return callbacks.onChange({revision:0,state:null});
          const data=snapshot.data();
          if(!Number.isSafeInteger(data.revision)||data.revision<1) throw new Error('גרסת נתונים לא תקינה.');
          CarModel.validate(data.state);
          callbacks.onChange(data);
        } catch(err){callbacks.onError(err);}
      },callbacks.onError);
    },callbacks.onError);
    return {
      async signIn(email,password){await authLib.signInWithEmailAndPassword(auth,email,password);},
      async signOut(){await authLib.signOut(auth);},
      async reset(email){await authLib.sendPasswordResetEmail(auth,email);},
      async save(state,revision){
        if(role!=='yair')throw new Error('לחשבון זה אין הרשאת עריכה.');
        CarModel.validate(state);
        await dbLib.runTransaction(db,async tx=>{
          const snapshot=await tx.get(ref);
          const latest=snapshot.exists()?snapshot.data().revision:0;
          if(latest!==revision)throw new Error('הנתונים השתנו בינתיים. יש לנסות שוב.');
          tx.set(ref,{revision:revision+1,state});
        });
      }
    };
  }
  return {local,firebase};
})();
