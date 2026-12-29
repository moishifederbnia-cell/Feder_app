(function(){
'use strict';
var SUPABASE_URL='https://jaaidfpfeihxfhzxsuak.supabase.co';
var SUPABASE_KEY='sb_publishable_I7m0DLUAqWRNdkKdPq9JBw_2khMl1No';
var sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true}});

var TABLES=['projects','tasks','expenses','suppliers','orders','docs','messages','events','profiles','client_projects','plans','team_members','project_suppliers','supplier_docs','worker_access','gantt_items','sched_rows','resp_items','payments','change_requests','leads','stage_dependencies','weekly_updates','infra_items','topics','doc_stages','order_lines'];
var S={plans:[],projects:[],tasks:[],expenses:[],suppliers:[],orders:[],docs:[],messages:[],events:[],profiles:[],client_projects:[],team_members:[],project_suppliers:[],supplier_docs:[],worker_access:[],gantt_items:[],sched_rows:[],resp_items:[],payments:[],change_requests:[],leads:[],stage_dependencies:[],weekly_updates:[],infra_items:[]};
var loaded={};
var AUTH={state:'loading',uid:null,name:'',role:'',msg:'',ok:'',fin:false,exp:false};
var FINKEYS={budget:1,amount:1,price:1,quote_amount:1,subcontractor_quote:1};
var FIN_TBLS={projects:1,leads:1};
var SEC={mfa:null,enroll:null,msg:'',logs:null,finMfa:'off',factorId:null};
function FIN(){return !!AUTH.fin;}
function EXP(){return !!(AUTH.fin||AUTH.exp);}
function fieldsOf(cfg){var ok=cfg.col==='expenses'?EXP():FIN();return ok?cfg.fields:cfg.fields.filter(function(f){return !FINKEYS[f.k];});}
var UI={calMonth:null,calSel:null,view:'home',projectId:null,tab:'tasks',taskFilter:'open',taskProject:'',taskPerson:'',justDone:'',projSup:'',projSupFor:'',expProject:'',supQuery:'',supField:'',supProject:'',clientProject:null,leadStage:'active',leadOwner:'',leadQuery:''};
var form=null;
var APP_VER=(function(){try{var m=/[?&]v=(\d+)/.exec((document.currentScript||{}).src||'');return m?m[1]:'';}catch(e){return '';}})();
function verTxt(){return APP_VER?'גרסה '+APP_VER:'';}
var LOGO='icons/logo-greige.svg';
var LOGO_LIGHT='icons/logo-blue.svg';
var PHOTO={};
var GCLIENT='1063410484052-87j7o27ouilgpomismvuvq3l8ov0o9g2.apps.googleusercontent.com';
var G={token:null,exp:0,events:[],range:'',loading:false,err:'',srv:false,linked:false};
function lsGet(k){try{return localStorage.getItem(k);}catch(e){return null;}}
function lsSet(k,v){try{localStorage.setItem(k,v);}catch(e){}}
function gReady(){return !!G.token&&Date.now()<G.exp;}
function gWasConnected(){return lsGet('feder_gcal')==='1';}
function gSave(){try{localStorage.setItem('feder_gtok',JSON.stringify({t:G.token,e:G.exp}));}catch(e){}}
function gRestore(){try{var o=JSON.parse(localStorage.getItem('feder_gtok')||'null');if(o&&o.t&&o.e>Date.now()+60000){G.token=o.t;G.exp=o.e;}}catch(e){}}
function gRequest(silent){
  if(!(window.google&&google.accounts&&google.accounts.oauth2)){if(!silent){G.err='שירות הכניסה של גוגל עדיין לא נטען. נסה שוב בעוד רגע.';render();}return;}
  var tc=google.accounts.oauth2.initTokenClient({client_id:GCLIENT,scope:'https://www.googleapis.com/auth/calendar.events',
    callback:function(r){
      if(r&&r.access_token){G.token=r.access_token;G.exp=Date.now()+((r.expires_in||3600)-60)*1000;G.err='';lsSet('feder_gcal','1');gSave();G.range='';render();}
      else if(!silent){G.err='החיבור ליומן גוגל לא הושלם.';render();}
    },
    error_callback:function(){if(!silent){G.err='החיבור ליומן גוגל בוטל או נחסם.';render();}}});
  tc.requestAccessToken({prompt:silent?'none':(gWasConnected()?'':'consent')});
}
/* permanent connection: the server (gcal-auth) keeps the long-lived key and hands out one-hour tokens.
   G.srv=false (function or secret not set up yet) keeps the old browser-only way. */
var GCAL_URL=SUPABASE_URL+'/functions/v1/gcal-auth';
async function gServer(action,extra){
  var uid=AUTH.uid,s=(await sb.auth.getSession()).data.session;
  if(!s||s.user.id!==uid)throw {code:'auth'};
  var r=await fetch(GCAL_URL,{method:'POST',headers:{'Content-Type':'application/json','apikey':SUPABASE_KEY,'Authorization':'Bearer '+s.access_token},body:JSON.stringify(Object.assign({action:action},extra||{}))});
  var d=await r.json().catch(function(){return {};});
  if(AUTH.uid!==uid)throw {code:'auth'};
  d.status=r.status;return d;
}
function gUse(d){G.token=d.access_token;G.exp=Date.now()+((d.expires_in||3600)-60)*1000;G.err='';lsSet('feder_gcal','1');gSave();G.range='';render();}
function gForget(){try{localStorage.removeItem('feder_gtok');}catch(e){}G.token=null;G.exp=0;G.events=[];G.range='';lsSet('feder_gcal','0');}
async function gServerToken(){
  try{
    var d=await gServer('token');
    if(d.configured===false||d.status===404)G.srv=false;
    else if(d.configured){G.srv=true;G.linked=!!d.connected;if(d.access_token)gUse(d);else render();}
  }catch(e){/* no network: keep what we have, try again later */}
}
function gConnect(){
  if(!G.srv){gRequest(false);return;}
  if(!(window.google&&google.accounts&&google.accounts.oauth2)){G.err='שירות הכניסה של גוגל עדיין לא נטען. נסה שוב בעוד רגע.';render();return;}
  google.accounts.oauth2.initCodeClient({client_id:GCLIENT,scope:'https://www.googleapis.com/auth/calendar.events',ux_mode:'popup',
    callback:async function(r){
      if(!r||!r.code){G.err='החיבור ליומן גוגל לא הושלם.';render();return;}
      try{
        var d=await gServer('connect',{code:r.code});
        if(d.access_token){G.linked=true;gUse(d);return;}
        G.err=d.error==='again'?'כמעט סיימנו: גוגל צריכה אישור חדש. לחץ שוב על חיבור היומן.':d.error==='scope'?'לא סומנה הרשאה ליומן. לחץ שוב וסמן את תיבת היומן.':'החיבור ליומן גוגל לא הושלם. נסה שוב.';
      }catch(e){G.err='החיבור ליומן גוגל לא הושלם. נסה שוב.';}
      render();
    },
    error_callback:function(){G.err='החיבור ליומן גוגל בוטל או נחסם.';render();}}).requestCode();
}
var gSilentAt=0;
function gSilent(){
  if(G.srv?!G.linked:!gWasConnected())return;
  if(gReady()||Date.now()-gSilentAt<60000)return;
  gSilentAt=Date.now();
  if(G.srv){gServerToken();return;}
  var tries=0,t=setInterval(function(){
    tries++;
    if(window.google&&google.accounts&&google.accounts.oauth2){clearInterval(t);gRequest(true);}
    else if(tries>20)clearInterval(t);
  },300);
}
document.addEventListener('click',function(){if(!gReady())gSilent();},true);
async function gDisconnect(){
  if(G.srv&&G.linked){
    var ok=false;try{ok=(await gServer('disconnect')).connected===false;}catch(e){}
    if(!ok){G.err='הניתוק לא הצליח. נסה שוב.';render();return;}
    G.linked=false;
  }
  gForget();render();
}
function gApi(method,path,body){
  return fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events'+path,{method:method,headers:{'Authorization':'Bearer '+G.token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}).then(function(res){
    if(res.status===401){G.token=null;G.exp=0;try{localStorage.removeItem('feder_gtok');}catch(e){}throw {code:'auth'};}
    if(!res.ok)throw {code:'http'+res.status};
    return res.status===204?null:res.json();
  });
}
function gMonthKey(){var m=(UI.view==='calendar'&&UI.calMonth)?UI.calMonth:new Date();return m.getFullYear()+'-'+m.getMonth();}
function gEnsure(){
  if(G.srv&&G.linked&&!gReady())gSilent();
  if(!gReady()||G.loading||(UI.view!=='calendar'&&UI.view!=='home'))return;
  if(G.range===gMonthKey())return;
  gLoad();
}
function gLoad(){
  var m=(UI.view==='calendar'&&UI.calMonth)?UI.calMonth:new Date();
  var from=new Date(m.getFullYear(),m.getMonth(),1-7),to=new Date(m.getFullYear(),m.getMonth()+1,8);
  var key=gMonthKey();G.loading=true;
  return gApi('GET','?singleEvents=true&orderBy=startTime&maxResults=250&timeMin='+encodeURIComponent(from.toISOString())+'&timeMax='+encodeURIComponent(to.toISOString())).then(function(d){
    var out=[];
    (d.items||[]).forEach(function(it){
      if(it.status==='cancelled')return;
      var base={gid:it.id,google:true,title:it.summary||'(ללא כותרת)',location:it.location||'',notes:it.description||'',projectId:(it.extendedProperties&&it.extendedProperties.private&&it.extendedProperties.private.feder_project)||''};
      if(it.start&&it.start.dateTime){
        var a=new Date(it.start.dateTime),b=it.end&&it.end.dateTime?new Date(it.end.dateTime):null;
        out.push(Object.assign({id:'g:'+it.id,date:ymd(a),startTime:hm(a),endTime:b?hm(b):''},base));
      }else if(it.start&&it.start.date){
        var d0=pd(it.start.date),d1=it.end&&it.end.date?pd(it.end.date):new Date(d0.getTime()+86400000),n=0;
        for(var x=new Date(d0);x<d1&&n<31;x=new Date(x.getFullYear(),x.getMonth(),x.getDate()+1),n++){
          out.push(Object.assign({id:'g:'+it.id,date:ymd(x),startTime:'',endTime:''},base));
        }
      }
    });
    G.events=out;G.range=key;G.loading=false;G.err='';render();gSyncBot();
  }).catch(function(e){G.loading=false;G.range=key;G.err=(e&&e.code==='auth')?'החיבור ליומן גוגל פג. לחץ לחיבור מחדש.':'לא הצלחנו לטעון את יומן גוגל.';render();});
}
var gSyncing=false,gTried={};
function gSyncBot(){
  if(gSyncing||!gReady()||!isStaff())return;
  var from=Date.now()-86400000;
  var todo=S.events.filter(function(e){return !e.google_id&&!gTried[e.id]&&e.start_at&&Date.parse(e.start_at)>=from;}).slice(0,15);todo.forEach(function(e){gTried[e.id]=1;});
  if(!todo.length)return;
  gSyncing=true;
  var chain=Promise.resolve();
  todo.forEach(function(e){
    chain=chain.then(function(){
      var gid='feder'+String(e.id).replace(/-/g,'');
      var s0=new Date(e.start_at),e0=e.end_at?new Date(e.end_at):new Date(s0.getTime()+3600000);
      var body={id:gid,summary:e.title,description:e.notes||'',location:e.location||''};
      if(e.projectId||e.project_id)body.extendedProperties={private:{feder_project:e.projectId||e.project_id}};
      if(e.all_day){var d=ymd(s0);body.start={date:d};body.end={date:ymd(new Date(s0.getFullYear(),s0.getMonth(),s0.getDate()+1))};}
      else{body.start={dateTime:s0.toISOString()};body.end={dateTime:e0.toISOString()};}
      var att=evAttendees(e.id);if(att.length)body.attendees=att;
      return gApi('POST',att.length?'?sendUpdates=all':'',body).catch(function(er){if(er&&er.code==='http409')return null;throw er;}).then(function(){
        return sb.from('events').update({google_id:gid}).eq('id',e.id);
      });
    });
  });
  chain.catch(function(){}).then(function(){gSyncing=false;G.range='';return loadTable('events').then(function(){return gLoad();});});
}
/* meeting with several people: invite each one's Google calendar */
function evAttendees(evId){
  var t=S.tasks.filter(function(x){return x.event_id===evId;})[0];if(!t)return [];
  var me=myMember();
  return tAsg(t).map(function(i){return byId('team_members',i);}).filter(function(m){return m&&m.email&&!(me&&me.id===m.id);}).map(function(m){return {email:m.email};});
}
function gBodyRow(r){
  var s0=new Date(r.start_at),e0=r.end_at?new Date(r.end_at):new Date(s0.getTime()+3600000);
  var b={summary:r.title,description:'',location:'',start:{dateTime:s0.toISOString()},end:{dateTime:e0.toISOString()}};
  if(r.project_id)b.extendedProperties={private:{feder_project:r.project_id}};
  return b;
}
function gBody(ev){
  var body={summary:ev.title,description:ev.notes||'',location:ev.location||''};
  if(ev.projectId)body.extendedProperties={private:{feder_project:ev.projectId}};
  if(!ev.startTime){var d=pd(ev.date);body.start={date:ev.date};body.end={date:ymd(new Date(d.getFullYear(),d.getMonth(),d.getDate()+1))};}
  else{var s0=new Date(ev.date+'T'+ev.startTime),e0=ev.endTime?new Date(ev.date+'T'+ev.endTime):new Date(s0.getTime()+3600000);body.start={dateTime:s0.toISOString()};body.end={dateTime:e0.toISOString()};}
  return body;
}
var VAPID='BHE_9uosyXwJ9gzXq_0yQK3M6SIdmFE9ea5l3rwm_7XAnzBl4MbPFNHcRNHvGqonCCpm02vh6HbCkx_RyMTSQHk';
var RMIN={'בזמן האירוע':0,'10 דקות לפני':10,'30 דקות לפני':30,'שעה לפני':60,'יום לפני':1440,'יומיים לפני':2880};
function remindWhen(date,startTime,opt){
  if(!opt||opt==='ללא'||RMIN[opt]===undefined)return null;
  var m=RMIN[opt];
  var base=startTime?new Date(date+'T'+startTime):new Date(date+'T08:00');
  if(!startTime&&m<1440)m=0;
  return new Date(base.getTime()-m*60000);
}
var BOT_URL='https://jaaidfpfeihxfhzxsuak.supabase.co/functions/v1/smooth-worker';
function botCall(body){
  return sb.auth.getSession().then(function(s){
    var tok=s&&s.data&&s.data.session&&s.data.session.access_token;if(!tok)throw new Error('no session');
    return fetch(BOT_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+tok},body:JSON.stringify(body)}).then(function(r){return r.json();});
  });
}
function translateRow(table,id){botCall({action:'translate',table:table,id:id}).then(function(){loadTable(table);}).catch(function(){});}
function translateAll(){
  var jobs=[];
  S.projects.forEach(function(p){if(!p.name_ar)jobs.push(['projects',p.id]);});
  S.tasks.forEach(function(t){if(!t.title_ar)jobs.push(['tasks',t.id]);});
  if(!jobs.length){toast('הכול כבר מתורגם ✓');return;}
  var total=jobs.length,done=0,fail=0,idx=0,running=0;
  toast('מתרגם '+total+' פריטים… נא לא לצאת מהדף');
  function next(){
    if(idx>=jobs.length){
      if(running===0){
        loadTable('tasks');loadTable('projects');
        toast(fail?('תורגמו '+(done-fail)+', נכשלו '+fail+'. לחץ שוב לניסיון נוסף.'):('תורגמו '+done+' פריטים ✓'));
      }
      return;
    }
    var j=jobs[idx++];running++;
    botCall({action:'translate',table:j[0],id:j[1]}).then(function(r){if(!r||!r.ok||!r.translated)fail++;}).catch(function(){fail++;}).then(function(){
      running--;done++;
      if(done%10===0&&done<total)toast('תורגמו '+done+' מתוך '+total+'…');
      next();
    });
  }
  for(var k=0;k<4;k++)next();
}
function confetti(){
  try{if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;}catch(e){}
  var c=document.createElement('div');c.className='confetti';var cols=['#F7941D','#384E69','#2E9E5B','#DDD6CB','#E53935','#4F7CAC'],h='';
  for(var i=0;i<34;i++){h+='<i style="left:'+(Math.random()*100)+'%;background:'+cols[i%cols.length]+';animation-delay:'+(Math.random()*.35)+'s;--dx:'+Math.round(Math.random()*120-60)+'px;--rot:'+Math.round(Math.random()*720-360)+'deg"></i>';}
  c.innerHTML=h;document.body.appendChild(c);setTimeout(function(){c.remove();},2200);
}
function toast(t){
  var d=document.createElement('div');d.textContent=t;
  d.style.animation='fadeUp .3s ease-out';d.style.cssText+='position:fixed;left:12px;right:12px;bottom:96px;z-index:99;background:#384E69;color:#fff;padding:12px 14px;border-radius:12px;font-weight:700;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.3)';
  document.body.appendChild(d);setTimeout(function(){d.remove();},5000);
}
async function setReminder(ref,title,body,when,uid){
  try{
    await sb.from('reminders').delete().eq('ref',ref);
    if(!when){return;}
    if(when.getTime()<=Date.now()){toast('התזכורת לא נשמרה: הזמן שלה כבר עבר.');return;}
    var r=await sb.from('reminders').insert({user_id:uid||AUTH.uid,ref:ref,title:title,body:body||'',remind_at:when.toISOString()});
    if(r.error){toast('התזכורת לא נשמרה: '+(r.error.message||'שגיאה'));return;}
    toast('תזכורת נקבעה ל-'+when.toLocaleDateString('he-IL',{day:'numeric',month:'numeric'})+' '+hm(when));
  }catch(e){toast('התזכורת לא נשמרה: '+(e&&e.message||'שגיאה'));}
}
function pushSupported(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
function b64u(s){var p='='.repeat((4-s.length%4)%4),b=(s+p).replace(/-/g,'+').replace(/_/g,'/'),r=atob(b),o=new Uint8Array(r.length);for(var i=0;i<r.length;i++)o[i]=r.charCodeAt(i);return o;}
async function pushEnable(){
  var st=$('#pushst');function say(t){if(st)st.textContent=t;}
  if(!pushSupported()){say('הדפדפן הזה לא תומך בהתראות. פתח מ-Chrome באפליקציה המותקנת.');return;}
  try{
    var perm=await Notification.requestPermission();
    if(perm!=='granted'){say('ההתראות נחסמו. אפשר לאשר אותן בהגדרות הטלפון > אפליקציות > פדר > התראות.');return;}
    var reg=await navigator.serviceWorker.ready;
    var sub=await reg.pushManager.getSubscription();
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(VAPID)});
    var r=await sb.from('push_subscriptions').upsert({endpoint:sub.endpoint,user_id:AUTH.uid,sub:sub.toJSON()});
    if(r.error)throw r.error;
    try{localStorage.setItem('feder_push','1');}catch(e){}
    say('ההתראות פעילות במכשיר הזה ✓');
    reg.showNotification('פדר בניה',{body:'ההתראות מחוברות. כך ייראו התזכורות.',icon:'icons/icon-192.png'});
  }catch(e){say('לא הצלחתי להפעיל התראות. נסה שוב.');}
}
function pushOn(){try{return localStorage.getItem('feder_push')==='1'&&pushSupported()&&Notification.permission==='granted';}catch(e){return false;}}
var BELL=[];
function bellSeen(){try{return +localStorage.getItem('feder_bell_seen')||0;}catch(e){return 0;}}
async function loadBell(){
  try{
    var r=await sb.from('reminders').select('id,ref,title,body,remind_at').eq('user_id',AUTH.uid).eq('sent',true).order('remind_at',{ascending:false}).limit(30);
    if(r.data){var a=JSON.stringify(BELL.map(function(x){return x.id;}));BELL=r.data;if(a!==JSON.stringify(BELL.map(function(x){return x.id;})))render();}
  }catch(e){}
}
function bellBtn(){
  var seen=bellSeen(),n=BELL.filter(function(x){return Date.parse(x.remind_at)>seen;}).length;
  return '<button class="bellbtn'+(n?' ring':'')+'" data-act="bell" aria-label="התראות'+(n?' ('+n+' חדשות)':'')+'">'+ico('bell',26)+(n?'<span class="bdg">'+n+'</span>':'')+'</button>';
}
function openBell(){
  var seen=bellSeen();
  var html='<div class="scrim" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true"><h2>התראות</h2>'+
   (BELL.length?'<div class="stack" style="margin-bottom:12px">'+BELL.map(function(x){
     var d=new Date(x.remind_at),isNew=d.getTime()>seen;
     var inner='<b>'+esc(x.title)+'</b>'+(isNew?' '+chip('warn','חדש'):'')+(x.body?'<br><span class="muted">'+esc(x.body)+'</span>':'')+'<br><span class="muted">'+d.toLocaleDateString('he-IL',{day:'numeric',month:'numeric'})+' · '+hm(d)+'</span>';
     return refTarget(x.ref)?'<button class="item bellit" data-act="bellopen" data-id="'+esc(x.id)+'" data-ref="'+esc(x.ref)+'" style="padding:10px 12px;width:100%;text-align:start"><span style="flex:1">'+inner+'</span>'+'<span style="transform:scaleX(-1);display:inline-flex;opacity:.55">'+ico('back',18)+'</span></button>':'<div class="item" style="padding:10px 12px">'+inner+'</div>';
   }).join('')+'</div>':'<p class="muted" style="margin-bottom:12px">עוד לא הגיעו התראות.</p>')+
   '<div class="fbtns">'+(BELL.length?'<button class="btn btn-line" type="button" data-act="bellclear">נקה הכול</button>':'')+'<button class="btn btn-line" type="button" data-act="closeSheet">סגור</button></div></div>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
  try{localStorage.setItem('feder_bell_seen',String(Date.now()));}catch(e){}
  setTimeout(render,0);
}
function bellDrop(id){if(!id)return;BELL=BELL.filter(function(x){return x.id!==id;});sb.from('reminders').delete().eq('id',id).eq('sent',true).then(function(){},function(){});}
function bellClear(){var ids=BELL.map(function(x){return x.id;});BELL=[];if(ids.length)sb.from('reminders').delete().in('id',ids).eq('sent',true).then(function(){},function(){});closeSheet();render();toast('ההתראות נוקו');}
/* ---------- open the thing a notification is about ---------- */
function refTarget(ref){
  ref=String(ref||'');var m;
  if((m=/^(?:task|assign):([^:]+)/.exec(ref)))return {k:'task',id:m[1]};
  if((m=/^ev:(g:[^:]+|[^:]+)/.exec(ref)))return {k:'ev',id:m[1]};
  return null;
}
function flashItem(sel){setTimeout(function(){var b=document.querySelector(sel);var it=b&&(b.closest('.item')||b);if(!it)return;it.scrollIntoView({block:'center',behavior:'smooth'});it.classList.add('flash');setTimeout(function(){it.classList.remove('flash');},2600);},120);}
function openRef(ref){
  var t=refTarget(ref);if(!t)return false;
  if($('#layer .sheet')||form){closeSheet(true);try{if(history.state&&history.state.sheet){var hs=navSnap();history.replaceState(hs,'');navKey=JSON.stringify(hs);}}catch(e){}}
  if(AUTH.role==='worker'){
    if(t.k!=='task')return false;
    var wt=WK.tasks.filter(function(q){return q.id===t.id;})[0];
    if(!wt){toast(wkTr('المهمة غير موجودة (ربما حُذفت)'));return false;}
    WK.proj='';WK.mine=false;if(wt.status==='הושלם')WK.showDone=true;render();
    flashItem('[data-act="wtoggle"][data-id="'+t.id+'"]');return true;
  }
  if(t.k==='task'){
    var tk=byId('tasks',t.id);
    if(!tk){toast('המשימה לא נמצאה (אולי נמחקה)');return false;}
    if(tk.projectId&&byId('projects',tk.projectId)){UI.view='project';UI.projectId=tk.projectId;UI.tab='tasks';}
    else{UI.view='tasks';UI.taskFilter='all';UI.taskProject='';UI.taskPerson='';}
    window.scrollTo(0,0);render();
    setTimeout(function(){openForm('task',t.id);},60);return true;
  }
  var ev=allEvents().filter(function(e){return String(e.id)===t.id;})[0];
  if(!ev){toast('האירוע לא נמצא ביומן');return false;}
  var dt=new Date(ev.date+'T12:00:00');
  UI.view='calendar';UI.calMonth=new Date(dt.getFullYear(),dt.getMonth(),1);UI.calSel=ev.date;
  window.scrollTo(0,0);render();
  if(byId('events',t.id))setTimeout(function(){openForm('event',t.id);},60);
  return true;
}
/* a tapped push notification: find which reminder it was, then open it once data is in */
var PENDING_OPEN=null;
(function(){try{var q=new URLSearchParams(location.search);if(q.has('nt')||q.has('ref')){PENDING_OPEN={ref:q.get('ref')||'',title:q.get('nt')||'',body:q.get('nb')||''};history.replaceState(history.state,'',location.pathname);}}catch(e){}})();
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',function(e){var d=e.data||{};if(d.type==='notif-open'){PENDING_OPEN={ref:d.ref||'',title:d.title||'',body:d.body||''};runPendingOpen();}});
/* direct link to a screen, e.g. ?view=leads. Kept in the address until sign-in is done; staff only, and only these screens.
   It only picks the screen: what can be seen there is still decided by the role and by the server. */
var LINK_VIEWS=['home','calendar','leads','projects','tasks','suppliers','expenses'];
function takeLinkView(){
  try{
    var q=new URLSearchParams(location.search),v=q.get('view');if(v===null)return;
    history.replaceState(history.state,'',location.pathname);
    if(!isStaff()||LINK_VIEWS.indexOf(v)<0||(v==='expenses'&&!EXP()))return;
    UI.view=v;
  }catch(e){}
}
async function runPendingOpen(){
  if(!PENDING_OPEN||AUTH.state!=='app')return;
  if(AUTH.role==='worker'?!WK.ok:!loaded.tasks)return;
  var p=PENDING_OPEN;PENDING_OPEN=null;var ref=p.ref,bid=null;
  if(!ref&&p.title){
    try{var q=sb.from('reminders').select('id,ref').eq('user_id',AUTH.uid).eq('sent',true).eq('title',p.title);if(p.body)q=q.eq('body',p.body);
      var r=await q.order('remind_at',{ascending:false}).limit(1);if(r.data&&r.data[0]){ref=r.data[0].ref;bid=r.data[0].id;}}catch(e){}
  }
  if(!bid&&ref){var bm=BELL.filter(function(x){return x.ref===ref;})[0];if(bm)bid=bm.id;else{try{var r2=await sb.from('reminders').select('id').eq('user_id',AUTH.uid).eq('sent',true).eq('ref',ref).order('remind_at',{ascending:false}).limit(1);if(r2.data&&r2.data[0])bid=r2.data[0].id;}catch(e){}}}
  bellDrop(bid);
  var t=refTarget(ref);
  if(t&&AUTH.role!=='worker'&&t.k==='task'&&!byId('tasks',t.id)){try{await loadAll();}catch(e){}}
  if(AUTH.role==='worker'&&t&&!WK.tasks.some(function(q){return q.id===t.id;})){try{await loadWorker();}catch(e){}}
  if(!openRef(ref)&&AUTH.role!=='worker')openBell();
}
function teamName(id){var m=byId('team_members',id);return m?m.name:'';}
function tAsg(t){var a=Array.isArray(t.assignee_ids)?t.assignee_ids.filter(Boolean):[];if(!a.length&&t.assigneeId)a=[t.assigneeId];return a;}
function hasAsg(t,mid){return !!mid&&tAsg(t).indexOf(mid)>=0;}
function asgNames(t){return tAsg(t).map(teamName).filter(Boolean);}
function myMember(){return S.team_members.filter(function(m){return m.user_id&&m.user_id===AUTH.uid;})[0]||null;}
function myFirstName(){var n=AUTH.name||(myMember()||{}).name||'';return String(n).trim().split(/\s+/)[0]||'';}
function assigneeOptions(sel){return '<option value="">ללא</option>'+S.team_members.map(function(m){return '<option value="'+esc(m.id)+'"'+(sel===m.id?' selected':'')+'>'+esc(m.name)+(m.title?' · '+esc(m.title):'')+'</option>';}).join('');}
function allEvents(){return S.events.filter(function(e){return !(e.google_id&&gReady());}).concat(G.events);}
var BLANK='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

var MAP={projectId:'project_id',clientName:'client_name',clientPhone:'client_phone',supplierId:'supplier_id',assigneeId:'assignee_id',orderId:'order_id'};
var RMAP={};Object.keys(MAP).forEach(function(k){RMAP[MAP[k]]=k;});
function fromRow(r){var o={};Object.keys(r).forEach(function(k){o[RMAP[k]||k]=r[k];});o.createdAt=r.created_at?Date.parse(r.created_at):0;
  if(r.done_at){o.doneDate=ymd(new Date(r.done_at));}
  if(r.start_at){var d=new Date(r.start_at);o.date=ymd(d);o.startTime=r.all_day?'':hm(d);o.endTime=(r.end_at&&!r.all_day)?hm(new Date(r.end_at)):'';}
  return o;}
function ymd(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function hm(d){return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
function toRow(d){var o={};Object.keys(d).forEach(function(k){var v=d[k];o[MAP[k]||k]=(v===''?null:v);});return o;}

function $(s,r){return (r||document).querySelector(s);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function money(n){n=Number(n)||0;return '₪'+n.toLocaleString('he-IL',{maximumFractionDigits:2});}
function todayStr(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function pd(s){if(!s)return null;var p=String(s).split('-');if(p.length<3)return null;return new Date(+p[0],+p[1]-1,+p[2]);}
function fdate(s){var d=pd(s);if(!d)return '';var o={day:'numeric',month:'long'};if(d.getFullYear()!==new Date().getFullYear())o.year='numeric';return d.toLocaleDateString('he-IL',o);}
function byId(col,id){for(var i=0;i<S[col].length;i++)if(S[col][i].id===id)return S[col][i];if(col==='events'){for(var j=0;j<G.events.length;j++)if(G.events[j].id===id)return G.events[j];}return null;}
function pname(id){if(!id)return 'כללי';var p=byId('projects',id);return p?p.name:'פרויקט שנמחק';}
function sum(a){return a.reduce(function(t,x){return t+(Number(x.amount)||0);},0);}
function chip(cls,t){return '<span class="chip c-'+cls+'">'+esc(t)+'</span>';}
function purl(path){return PHOTO[path]||BLANK;}
function tPhotos(t){var a=Array.isArray(t.photos)?t.photos.filter(Boolean):[];if(!a.length&&t.photo)a=[t.photo];return a;}
function tpGalHtml(){
  var h=(form.tphotos||[]).map(function(ph,i){return '<div class="tpi"><button type="button" class="tpz" data-act="photo" data-id="'+esc(ph)+'" aria-label="הגדלה">'+mediaTag(ph)+'</button><button type="button" class="tpx" data-act="tprm" data-i="'+i+'" aria-label="הסר תמונה">✕</button></div>';}).join('')+
    (form.tnew||[]).map(function(fl,i){var u=URL.createObjectURL(fl);return '<div class="tpi new">'+(/^video\//.test(fl.type)?'<video src="'+u+'" muted playsinline></video>':'<img src="'+u+'" alt="">')+'<button type="button" class="tpx" data-act="tprm" data-n="1" data-i="'+i+'" aria-label="הסר תמונה">✕</button></div>';}).join('');
  return h||'<div class="tpempty">'+ico('camera',30)+'<span>עוד אין תמונות</span></div>';
}
function isVid(p){return /\.(mp4|mov|webm|3gp|m4v)$/i.test(p||'');}
function isPdf(p){return /\.pdf$/i.test(p||'');}
function mediaTag(p,full){if(isPdf(p))return '<span class="pdft">PDF</span>';return isVid(p)?'<video src="'+purl(p)+'#t=0.1" preload="metadata" muted playsinline'+(full?' controls':'')+'></video>'+(full?'':'<span class="vplay">'+ico('play',26)+'</span>'):'<img loading="lazy" decoding="async" src="'+purl(p)+'" alt="">';}
function isStaff(){return AUTH.role==='admin'||AUTH.role==='team'||AUTH.role==='ceo';}
function isAdmin(){return AUTH.role==='admin';}
function canUsers(){return AUTH.role==='admin'||!!AUTH.partner;}
function isPartner(){return !!AUTH.partner;}

var I={play:'<polygon points="6 4 20 12 6 20 6 4" fill="currentColor"/>',
 home:'<path d="M4 11l8-7 8 7v9H4z"/><path d="M8 20v-6h8v6"/><rect x="4" y="19" width="16" height="2" fill="var(--accent)" stroke="none"/>',
 folder:'<path d="M5 21V7l7-4 7 4v14"/><path d="M9 10h2M13 10h2M9 14h2M13 14h2M10 21v-3h4v3"/><rect x="3" y="20" width="18" height="2" fill="var(--accent)" stroke="none"/>',
 check:'<path d="M4 4h16v16H4z"/><path d="M8 12l3 3 5-6"/><rect x="17" y="2" width="5" height="5" fill="var(--accent)" stroke="none"/>',
 people:'<circle cx="9" cy="7.5" r="3.2"/><path d="M3 20v-2a6 6 0 0 1 12 0v2z"/><path d="M16 4.5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 4.5V20"/><rect x="3" y="20" width="12" height="2" fill="var(--accent)" stroke="none"/>',
 receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/><rect x="9" y="15" width="6" height="2" fill="var(--accent)" stroke="none"/>',
 bell:'<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4z"/><path d="M10 21h4"/>',
 camera:'<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13.5" r="3.5"/><rect x="17" y="10" width="2.5" height="2" fill="var(--accent)" stroke="none"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 image:'<path d="M3 5h18v14H3z"/><circle cx="9" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
 back:'<path d="M9 5l7 7-7 7"/>',
 phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
 send:'<path d="M4 12l16-8-6 16-3-7z"/>',
 cal:'<path d="M4 5h16v15H4z"/><path d="M4 10h16M9 3v4M15 3v4"/><rect x="13" y="13" width="4" height="4" fill="var(--accent)" stroke="none"/>',
 tasks:'<path d="M4 4h16v16H4z"/><path d="M8 12l3 3 5-6"/>',
 box:'<path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v9"/>',
 link:'<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
 gantt:'<path d="M4 3v18h17"/><path d="M8 7h7M11 12h8M8 17h6"/><rect x="16" y="5" width="4" height="4" fill="var(--accent)" stroke="none"/>',
 plan:'<path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/><path d="M14 3v4h4z" fill="var(--accent)" stroke="var(--accent)"/>',
 truck:'<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
 chat:'<path d="M4 4h16v12H9l-5 4z"/><rect x="8" y="8" width="3" height="3" fill="var(--accent)" stroke="none"/><path d="M13 9.5h3"/>',
 report:'<path d="M4 3v18h17"/><path d="M8 17v-5M12 17V8M16 17v-8"/><rect x="15" y="4" width="3" height="3" fill="var(--accent)" stroke="none"/>',
 money:'<path d="M3 4h18v16H3z"/><path d="M8 8v5a3 3 0 0 0 3 3h0M8 8h2a3 3 0 0 1 3 3v5M16 8v8"/><rect x="3" y="18" width="18" height="2" fill="var(--accent)" stroke="none"/>',
 lock:'<path d="M5 11h14v10H5z"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/><rect x="11" y="14" width="2" height="4" fill="var(--accent)" stroke="none"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 8 0 0 1 16 0v1z"/>',
 out:'<path d="M14 4H4v16h10"/><path d="M10 12h11M17 8l4 4-4 4"/>',
 more:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><rect x="14" y="14" width="6" height="6" fill="var(--accent)" stroke="none"/>',
 inbox:'<path d="M4 13l2-8h12l2 8v6H4z"/><path d="M4 13h5l1.5 2h3L15 13h5"/><rect x="10" y="7" width="4" height="3" fill="var(--accent)" stroke="none"/>'
};
function ico(n,s){s=s||22;return '<svg width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">'+(I[n]||'')+'</svg>';}

/* ---------- forms config ---------- */
var AREAS0=['כללי','ריצוף','חשמל','אינסטלציה','טיח','איטום','צבע','מוסטפה'];
function areaList(){var o=AREAS0.slice();S.tasks.forEach(function(t){if(t.area&&o.indexOf(t.area)<0)o.push(t.area);});return o;}
var STAGES=['שלד','אינסטלציה','חשמל','איטום','טיח','ריצוף','גמר','אחר'];
var F={
 project:{title:'פרויקט',col:'projects',fields:[
  {k:'name',l:'שם הפרויקט',t:'text',req:1},{k:'address',l:'כתובת',t:'text'},
  {k:'clientName',l:'שם הלקוח',t:'text'},{k:'clientPhone',l:'טלפון הלקוח (לוואטסאפ)',t:'tel'},
  {k:'architect_name',l:'אדריכלית / מעצבת – שם',t:'text'},{k:'architect_phone',l:'אדריכלית – טלפון (לוואטסאפ)',t:'tel'},
  {k:'status',l:'סטטוס',t:'select',o:[['בהתחלה','בהתחלה'],['בביצוע','בביצוע'],['בפינישים','גמרים'],['הסתיים','הסתיים']],d:'בביצוע',seg:1},
  {k:'budget',l:'תקציב (₪)',t:'number'}]},
 task:{title:'משימה',col:'tasks',fields:[
  {k:'projectId',l:'פרויקט',t:'project',req:1},{k:'title',l:'מה צריך לעשות',t:'text',req:1},{k:'title_ar',l:'כותרת בערבית (לא חובה, לעובד שטח)',t:'text'},
  {k:'assignee_ids',l:'אחראים (אפשר לבחור כמה – כולם יקבלו התראה)',t:'assignees'},{k:'due',l:'עד תאריך',t:'date'},{k:'due_time',l:'שעה (לא חובה, תזכורת חצי שעה לפני)',t:'time'},{k:'area',l:'תחום',t:'select',o:areaList,d:'כללי',add:1},{k:'kind',l:'סוג',t:'select',o:[['משימה','משימה'],['פגישה','פגישה']],d:'משימה',seg:1},{k:'remind',l:'תזכורת בטלפון (דרך יומן גוגל)',t:'select',o:['ללא','בבוקר של היום (8:00)','יום לפני (18:00)'],d:'ללא'},{k:'status',l:'סטטוס',t:'select',o:[['לביצוע','לביצוע'],['בתהליך','בעבודה'],['ממתין להחלטה','מחכה'],['הושלם','בוצע']],d:'לביצוע',seg:1},
  {k:'stage_id',l:'שלב בגאנט',t:'stage'},{k:'weight',l:'השפעה על התקדמות',t:'select',o:[['1','רגיל'],['3','גדול']],d:'1',seg:1},{k:'required_for_stage',l:'חובה לסגירת שלב',t:'bool',cl:'בלי המשימה הזו השלב לא נסגר'},{k:'evidence_required',l:'תיעוד',t:'select',o:[['','ללא'],['photo','תמונה'],['infrastructure','תשתית'],['approval','אישור'],['signature','חתימה']],d:'',seg:1},{k:'blocked_reason',l:'תקוע? למה',t:'select',o:[['','לא תקוע'],['material','מחכה לחומר'],['client','מחכה ללקוח'],['architect','מחכה לאדריכלית'],['subcontractor','מחכה לקבלן משנה'],['crew','חסר צוות'],['weather','מזג אוויר'],['other','אחר']],d:''},{k:'notes',l:'הערות',t:'textarea'},{k:'photos',l:'תמונות (לא חובה, אפשר כמה)',t:'photos'},{k:'client_visible',l:'להציג ללקוח',t:'bool',cl:'הלקוח יראה את המשימה באזור שלו'}]},
 topic:{title:'נושא',col:'topics',fields:[
  {k:'title',l:'נושא',t:'text',req:1},
  {k:'status',l:'מצב',t:'select',o:['לא דובר','דובר','בוצע'],d:'לא דובר',seg:1},{k:'decision',l:'החלטה',t:'textarea'}]},
 resp:{title:'פריט אחריות / אספקה / הזמנה',col:'resp_items',fields:[
  {k:'projectId',l:'פרויקט',t:'project',req:1},{k:'grp',l:'באחריות',t:'select',o:[['client','הלקוח'],['client_supply','אספקות של הלקוח'],['architect','האדריכלית'],['office','מוישי / המשרד']],d:'client'},
  {k:'item',l:'פריט',t:'text',req:1},{k:'note',l:'הערה',t:'text'},{k:'stage',l:'שלב בגאנט (למשל: גבס)',t:'text'},{k:'week',l:'שבוע',t:'number'},
  {k:'kind',l:'מה צריך',t:'select',o:[['do','לבצע'],['approve','לאשר']],d:'do',seg:1},{k:'due',l:'עד תאריך (אחריו תישלח תזכורת)',t:'date'},{k:'plan_id',l:'תוכנית / מסמך מצורף (יפורסם יחד עם המשימה)',t:'planref'},
  {k:'audience',l:'למי להציג',t:'select',o:[['','לא מוצג'],['client','לקוח בלבד'],['architect','אדריכלית בלבד'],['both','שניהם']],d:'',seg:1},{k:'urgent',l:'דחיפות',t:'bool',cl:'מיידי'},{k:'done',l:'מצב',t:'bool',cl:'בוצע'},{k:'reply',l:'תשובה מהלקוח / האדריכלית',t:'text'}]},
 payment:{title:'תשלום של הלקוח',col:'payments',fields:[
  {k:'projectId',l:'פרויקט',t:'project',req:1},{k:'title',l:'אבן דרך / תיאור (למשל: מקדמה, סיום תשתיות)',t:'text',req:1},{k:'stage_id',l:'שלב בגאנט שמפעיל את התשלום',t:'stage'},
  {k:'amount',l:'סכום (₪)',t:'number'},{k:'pct_of_contract',l:'או אחוז מהחוזה',t:'number'},{k:'vat_included',l:'מע״מ',t:'bool',cl:'הסכום כולל מע״מ'},
  {k:'trigger_kind',l:'מה מפעיל את התשלום',t:'select',o:[['manual','ידני'],['stage_done','סיום שלב מאושר'],['approval','אישור'],['date','תאריך'],['contract','חתימת חוזה'],['handover','מסירה']],d:'manual'},
  {k:'due',l:'מועד יעד',t:'date'},{k:'due_days_after_trigger',l:'או ימים אחרי אישור אבן הדרך',t:'number'},
  {k:'status',l:'סטטוס',t:'select',o:[['future','עתידי'],['ready_to_request','מוכן לבקשה'],['sent_to_client','נשלח ללקוח'],['approved','אושר'],['partially_paid','שולם חלקית'],['paid','שולם'],['overdue','באיחור'],['cancelled','בוטל']],d:'future'},
  {k:'amount_paid',l:'שולם בפועל (₪)',t:'number'},{k:'client_visible',l:'אזור הלקוח',t:'bool',cl:'להציג ללקוח בלוח התשלומים'},
  {k:'external_ref',l:'אסמכתא במערכת הכספים (לא חובה)',t:'text'},{k:'note',l:'הערה',t:'text'}]},
 change:{title:'בקשת שינוי',col:'change_requests',fields:[
  {k:'body',l:'הבקשה',t:'textarea',req:1},{k:'status',l:'מצב',t:'select',o:['חדש','הצעת מחיר','אושר','נדחה','בוצע'],d:'חדש'},{k:'price',l:'מחיר (₪) – אישור הלקוח מחייב כמו חתימה',t:'number'},{k:'vat_included',l:'מע״מ',t:'bool',cl:'המחיר כולל מע״מ'},{k:'payment_due_days',l:'ימים לתשלום אחרי אישור',t:'number'},{k:'reply',l:'תשובה ללקוח',t:'textarea'}]},
 expense:{title:'הוצאה / קבלה',col:'expenses',fields:[
  {k:'photo',l:'תמונת הקבלה או קובץ PDF',t:'photo',pdf:1},{k:'projectId',l:'פרויקט (השאר ריק להוצאה כללית)',t:'project',empty:'הוצאה כללית, בלי פרויקט'},
  {k:'vendor',l:'ספק / על מה ההוצאה',t:'text',list:'suppliers',req:1},{k:'amount',l:'סכום (₪)',t:'number',req:1},
  {k:'pay',l:'אמצעי תשלום',t:'select',o:['לא צוין','מזומן','אשראי'],d:'מזומן'},{k:'date',l:'תאריך',t:'date',d:'today'},{k:'note',l:'פירוט / הערה',t:'text'}]},
 supplier:{title:'ספק',col:'suppliers',fields:[
  {k:'name',l:'שם הספק / החנות',t:'text',req:1},{k:'field',l:'תחום / קטגוריה',t:'text',list:'fields'},
  {k:'phone',l:'טלפון החנות',t:'tel'},{k:'contacts',l:'אנשי קשר',t:'contacts'},{k:'notes',l:'הערות',t:'textarea'}]},
 order:{title:'הזמנה',col:'orders',fields:[
  {k:'projectId',l:'פרויקט',t:'project',req:1},{k:'item',l:'מה להזמין',t:'text',req:1},
  {k:'supplierId',l:'ספק',t:'supplier'},{k:'status',l:'מצב',t:'select',o:['לא הוזמן','הוזמן','הגיע'],d:'לא הוזמן'},
  {k:'note',l:'הערה',t:'text'}]},
 gantt:{title:'שבוע בלוח הזמנים',col:'gantt_items',fields:[
  {k:'projectId',l:'פרויקט',t:'project',req:1},{k:'start_date',l:'מתאריך',t:'date',req:1,d:'today'},{k:'end_date',l:'עד תאריך',t:'date',req:1,d:'today'},
  {k:'title',l:'התקדמות צפויה (מה מתבצע בתקופה הזו)',t:'textarea',req:1},
  {k:'pct',l:'הושלם (%)',t:'select',o:['0','10','20','25','30','40','50','60','70','75','80','90','100'],d:'0'},
  {k:'color',l:'צבע ההתקדמות',t:'select',o:['אוטומטי (לפי אחוז)','ירוק','כתום','כחול','אדום','סגול','אפור'],d:'אוטומטי (לפי אחוז)'},
  {k:'milestone',l:'אבן דרך (לא חובה)',t:'text'},{k:'notes',l:'הערות',t:'text'},{k:'client_task',l:'משימות ללקוח / אדריכלית',t:'text'}]},
 event:{title:'אירוע ביומן',col:'events',fields:[
  {k:'title',l:'כותרת',t:'text',req:1},{k:'date',l:'תאריך',t:'date',req:1,d:'today'},
  {k:'startTime',l:'שעת התחלה (אפשר להשאיר ריק ליום שלם)',t:'time'},{k:'endTime',l:'שעת סיום',t:'time'},
  {k:'remind',l:'תזכורת בטלפון (דרך יומן גוגל)',t:'select',o:['ללא','בזמן האירוע','10 דקות לפני','30 דקות לפני','שעה לפני','יומיים לפני','יום לפני'],d:'30 דקות לפני'},{k:'projectId',l:'פרויקט (לא חובה)',t:'project'},{k:'location',l:'מקום',t:'text'},{k:'notes',l:'הערות',t:'textarea'}]},
 plan:{title:'תוכנית / מסמך',col:'plans',fields:[
  {k:'file',l:'הקובץ (PDF, תמונה, DWG...)',t:'file'},{k:'projectId',l:'פרויקט',t:'project',req:1},
  {k:'kind',l:'סוג',t:'select',o:['תוכנית','חוזה','היתר','הצעת מחיר','מפרט','מסמך אחר'],d:'תוכנית'},{k:'title',l:'שם',t:'text'},{k:'client_visible',l:'אזור הלקוח',t:'bool',cl:'להציג ללקוח באזור הלקוח'},{k:'architect_visible',l:'אזור האדריכלית',t:'bool',cl:'להציג לאדריכלית (תוכניות עבודה בלבד)'},{k:'notes',l:'הערות',t:'textarea'}]},
 supdoc:{title:'תעודה / תיעוד של ספק',col:'supplier_docs',fields:[
  {k:'photo',l:'תמונה או וידאו',t:'photo',vid:1},{k:'projectId',l:'פרויקט',t:'project',req:1},{k:'supplierId',l:'ספק',t:'supplier',req:1},
  {k:'kind',l:'סוג',t:'select',o:['תעודת משלוח','תיעוד'],d:'תעודת משלוח'},
  {k:'title',l:'כותרת (לא חובה)',t:'text'},{k:'link',l:'קישור (דרייב וכו׳, לא חובה)',t:'url'},{k:'date',l:'תאריך',t:'date',d:'today'},{k:'note',l:'הערה',t:'textarea'}]},
 doc:{title:'תיעוד',col:'docs',fields:[
  {k:'photo',l:'תמונה או וידאו',t:'photo',vid:1},{k:'projectId',l:'פרויקט',t:'project',req:1},{k:'title',l:'כותרת (לא חובה)',t:'text'},
  {k:'stage',l:'תחום',t:'text',list:'dstage',d:'אחר'},{k:'substage',l:'תת-תחום (לא חובה)',t:'text',list:'dsub'},
  {k:'infra',l:'תיק תשתיות',t:'bool',cl:'גם לתיק תשתיות'},{k:'infra_note',l:'איזו תשתית ולמה (לא חובה)',t:'text'},
  {k:'link',l:'קישור (גוגל דרייב וכו׳, לא חובה, לקבצים גדולים)',t:'url'},{k:'date',l:'תאריך',t:'date',d:'today'},{k:'note',l:'הערה',t:'textarea'},{k:'client_visible',l:'אזור הלקוח',t:'bool',cl:'להציג ללקוח באזור האישי'}]},
 lead:{title:'מתעניין',col:'leads',fields:[
  {k:'clientName',l:'שם',t:'text',req:1},{k:'phone',l:'טלפון (לוואטסאפ)',t:'tel'},{k:'email',l:'מייל',t:'email'},
  {k:'contact_name',l:'איש קשר',t:'text'},{k:'contact2_name',l:'איש קשר נוסף',t:'text'},{k:'contact2_phone',l:'טלפון איש קשר נוסף',t:'tel'},
  {k:'address',l:'אזור / כתובת',t:'text'},{k:'work_type',l:'סוג עבודה',t:'text'},
  {k:'source',l:'מקור הליד',t:'select',o:['המלצה','אדריכלית','אחר'],d:'המלצה'},
  {k:'source_name',l:'מי המליץ / שם האדריכלית',t:'text'},
  {k:'owner',l:'אחראי',t:'select',o:['אבי','אמתי'],d:'אבי',seg:0},{k:'owner2',l:'אחראי נוסף',t:'select',o:[['','אין'],['אבי','אבי'],['אמתי','אמתי']],d:'',seg:1},
  {k:'status',l:'שלב',t:'select',o:function(){return LEAD_STAGES;},d:'חדש'},
  {k:'next_followup_date',l:'תאריך מעקב הבא',t:'date'},
  {k:'plans_url',l:'קישור לתוכניות (דרייב וכו׳)',t:'url'},
  {k:'site_visit_date',l:'תאריך ביקור שטח שלנו',t:'date'},
  {k:'site_visit_summary',l:'סיכום ביקור שטח',t:'textarea'},
  {k:'subcontractor_name',l:'קבלן משנה לתמחור',t:'text',list:'suppliers'},
  {k:'pricing_sent_date',l:'תאריך שליחה לתמחור',t:'date'},
  {k:'needs_subcontractor_visit',l:'ביקור קבלן בשטח',t:'bool',cl:'נדרש ביקור קבלן בשטח (אופציונלי)'},
  {k:'subcontractor_visit_date',l:'תאריך ביקור קבלן בשטח',t:'date'},
  {k:'subcontractor_quote',l:'סכום תמחור קבלן (₪)',t:'number'},
  {k:'quote_amount',l:'סכום הצעת מחיר ללקוח (₪)',t:'number'},
  {k:'quote_sent_date',l:'תאריך שליחת הצעה',t:'date'},
  {k:'avi_meeting_date',l:'תאריך פגישה עם אבי על ההצעה',t:'date'},
  {k:'lost_reason',l:'סיבה שלא התקדם',t:'select',o:['','מחיר','זמן','בחר אחר','לא רלוונטי','אחר']},
  {k:'return_date',l:'תאריך חזרה (לליד שלא התקדם / מושהה)',t:'date'},
  {k:'notes',l:'הערות',t:'textarea'}]}
};
var LEAD_STAGES=['חדש','ביקשנו תוכניות','תוכניות התקבלו','ביקור שטח שלנו','נשלח לתמחור קבלן','ביקור קבלן בשטח','תמחור התקבל','הצעת מחיר בהכנה','פגישה עם אבי על ההצעה','משא ומתן','חוזה ומקדמה','חוזה קבלן משנה','הפך לפרויקט','לא התקדם','מושהה'];
var LEAD_CLOSED=['הפך לפרויקט','לא התקדם','מושהה'];
var LEAD_CHIP={'חדש':'start','הפך לפרויקט':'ok','לא התקדם':'neutral','מושהה':'neutral','משא ומתן':'warn','חוזה ומקדמה':'run','חוזה קבלן משנה':'run'};
function leadActive(l){return LEAD_CLOSED.indexOf(l.status)<0;}
function leadOverdue(l){return leadActive(l)&&l.next_followup_date&&l.next_followup_date<todayStr();}
function leadQuoteStale(l){
  if(!leadActive(l)||!l.quote_sent_date)return false;
  if(['פגישה עם אבי על ההצעה','משא ומתן'].indexOf(l.status)<0)return false;
  var limit=ymd(new Date(Date.now()-3*86400000));
  return l.quote_sent_date<=limit&&(!l.next_followup_date||l.next_followup_date<todayStr());
}
function leadProfit(l){
  if(l.expected_profit!=null)return Number(l.expected_profit);
  if(l.quote_amount!=null&&l.subcontractor_quote!=null)return Number(l.quote_amount)-Number(l.subcontractor_quote);
  return null;
}
var ST_LABEL={'לביצוע':'לביצוע','בתהליך':'בעבודה','ממתין להחלטה':'מחכה','הושלם':'בוצע'};
function stl(v){return ST_LABEL[v]||v||'';}
var TASK_CHIP={'לביצוע':'neutral','בתהליך':'warn','ממתין להחלטה':'start','הושלם':'ok'};
var PST_LABEL={'בפינישים':'גמרים'};function pstl(v){return PST_LABEL[v]||v||'';}
var PROJ_CHIP={'בהתחלה':'start','בביצוע':'run','בפינישים':'info','הסתיים':'ok','סיום':'ok'};
var ORD_CHIP={'לא הוזמן':'warn','הוזמן':'info','הגיע':'ok'};
var ORD_NEXT={'לא הוזמן':'הוזמן','הוזמן':'הגיע','הגיע':'לא הוזמן'};

/* ---------- views ---------- */
function bandHtml(title,sub,opts){
  opts=opts||{};
  var back=opts.back?'<button class="backlink" data-act="back">'+ico('back',20)+opts.back+'</button>':'';
  var right=opts.right||'';
  return '<header class="band"><div class="wrap">'+back+'<div class="top"><div style="min-width:0">'+(sub?'<div class="sub">'+esc(sub)+'</div>':'')+'<h1>'+esc(title)+'</h1>'+(opts.sub2?'<div class="sub" style="margin-top:2px">'+esc(opts.sub2)+'</div>':'')+'</div>'+right+'</div></div></header>';
}
function emptyBox(msg,btn){return '<div class="empty"><p>'+esc(msg)+'</p>'+(btn||'')+'</div>';}
function addBtn(e,label,proj){return '<button class="btn btn-accent" data-act="add" data-e="'+e+'"'+(proj?' data-project="'+esc(proj)+'"':'')+'>'+ico('plus',20)+esc(label)+'</button>';}
var PULL='padding-top:16px;margin-top:-30px;position:relative';

function projectCard(p){
  var tasks=S.tasks.filter(function(t){return t.projectId===p.id;});
  var done=tasks.filter(function(t){return t.status==='הושלם';}).length;
  var open=tasks.length-done;
  var sm=hasSched(p)?sSummary(p):null,hasG=!!sm||gItems(p).length>0;
  var pct=sm?sm.act:(hasG?schedOverall(p):(tasks.length?Math.round(done/tasks.length*100):0));
  var pctLabel=hasG?'התקדמות גאנט':'התקדמות משימות';
  var spent=sum(S.expenses.filter(function(x){return x.projectId===p.id;}));
  return '<div class="pcard" role="button" tabindex="0" data-act="project" data-id="'+esc(p.id)+'">'+
   '<div class="row1"><div class="name">'+esc(p.name)+'</div>'+(isStaff()?stBtn('project',p):chip(PROJ_CHIP[p.status]||'neutral',pstl(p.status)))+'</div>'+
   (p.address?'<div class="muted">'+esc(p.address)+'</div>':'')+
   '<div class="bar" role="img" aria-label="התקדמות '+pct+' אחוז"><i style="width:'+pct+'%"></i></div>'+
   '<div class="meta"><span>'+open+' משימות פתוחות</span>'+(EXP()?'<span>'+money(spent)+'</span>':'')+'</div></div>';
}
var PSORT=[['az','לפי א-ב'],['status','לפי סטטוס'],['new','החדשים ראשון'],['old','הישנים ראשון']];
var PST=['בהתחלה','בביצוע','בפינישים','הסתיים','סיום'];
function projSortKey(){var v=lsGet('feder_psort');return PSORT.some(function(x){return x[0]===v;})?v:'az';}
function sortedProjects(){
  var k=projSortKey(),az=function(a,b){return String(a.name||'').localeCompare(String(b.name||''),'he');},ts=function(p){return Number(p.createdAt)||0;};
  return S.projects.slice().sort(function(a,b){
    if(k==='status'){var d=PST.indexOf(a.status)-PST.indexOf(b.status);return d||az(a,b);}
    if(k==='new')return ts(b)-ts(a)||az(a,b);
    if(k==='old')return ts(a)-ts(b)||az(a,b);
    return az(a,b);
  });
}

function vHome(){
  var tdy=todayStr(),tmr=ymd(new Date(Date.now()+86400000));
  var openT=S.tasks.filter(function(t){return t.status!=='הושלם';});
  var toOrder=S.orders.filter(function(o){return o.status==='לא הוזמן';}).length;
  var dateStr=new Date().toLocaleDateString('he-IL',{weekday:'long',day:'numeric',month:'long'});
  var rank=function(t){return !t.due?4:(t.due<tdy?0:(t.due===tdy?1:(t.due===tmr?2:3)));};
  var late=openT.filter(function(t){return t.due&&t.due<tdy;});
  var today=openT.filter(function(t){return t.due&&t.due<=tdy;}).sort(function(a,b){return rank(a)-rank(b)||String(a.due_time||'').localeCompare(String(b.due_time||''));});
  var list=today.length?today:openT.slice().sort(function(a,b){return rank(a)-rank(b)||String(a.due||'9999').localeCompare(String(b.due||'9999'));});
  var first=myFirstName(),mm=myMember();
  var leadOpen=isStaff()?S.leads.filter(leadActive).length:0,leadOver=isStaff()?S.leads.filter(leadOverdue).length:0;
  var active=S.projects.filter(function(p){return p.status!=='הסתיים'&&p.status!=='סיום';});
  var newBtn='<button class="btn btn-navy hnew" data-act="add" data-e="task">'+ico('plus',22)+'משימה חדשה</button>';
  var h='<header class="band hband"><div class="wrap"><div class="top"><div style="min-width:0"><h1>שלום'+(first?' '+esc(first):'')+'</h1><div class="sub">'+esc(dateStr)+'</div></div>'+
    '<div class="hright">'+newBtn.replace('hnew','hnew dsk')+bellBtn()+'<img class="logo" src="'+LOGO+'" alt="פדר - לבנות בראש שקט"></div></div></div></header>';
  h+='<main class="wrap home">';
  if(isCeo())h+='<button class="ceo-back" data-act="nav" data-v="ceo">'+ico('home',20)+'חזרה לדשבורד שלי</button>';
  h+=newBtn.replace('hnew','hnew mob');
  // things that need attention (counted for the cube, shown right after today's tasks)
  var att='',attN=0;
  var stk=stuckHomeHtml();if(stk){att+=stk;attN++;}
  if(leadOver){att+='<button class="card hrow2" data-act="nav" data-v="leads"><span><b>'+leadOver+' מתעניינים</b> במעקב באיחור</span><span class="link">הצג</span></button>';attN++;}
  if(toOrder){att+='<button class="card hrow2" data-act="nav" data-v="toorder"><span><b>'+toOrder+'</b> פריטים עוד לא הוזמנו</span><span class="link">הצג</span></button>';attN++;}
  if(mm){var myOpen=openT.filter(function(t){return hasAsg(t,mm.id);}).length;if(myOpen){att+='<button class="card hrow2" data-act="mytasks"><span><b>'+myOpen+'</b> משימות פתוחות שלך</span><span class="link">הצג</span></button>';attN++;}}
  if(!gWasConnected()&&isStaff())att+='<div class="card hrow2"><span><b>יומן גוגל</b><br><span class="muted">הפגישות שלך ייכנסו ליומן שלך.</span></span><button class="btn btn-line" data-act="gconnect">חבר יומן</button></div>';
  if(!pushOn()&&pushSupported())att+='<div class="card hrow2"><span><b>התראות לטלפון</b><br><span class="muted" id="pushst">תזכורות גם כשהאפליקציה סגורה.</span></span><button class="btn btn-line" data-act="pushon">הפעל</button></div>';
  h+='<div class="hkpis">'+
    '<button class="kpi" data-act="hjump" data-v="htoday"><span>משימות להיום</span><b>'+today.length+'</b></button>'+
    '<button class="kpi'+(late.length?' warn':'')+'" data-act="hjump" data-v="htoday"><span>באיחור</span><b>'+late.length+'</b></button>'+
    '<button class="kpi'+(attN?' warn':'')+'" data-act="hjump" data-v="att"><span>לטיפול</span><b>'+attN+'</b></button>'+
    (isStaff()?'<button class="kpi" data-act="nav" data-v="leads"><span>מתעניינים</span><b>'+leadOpen+'</b></button>':
      '<button class="kpi" data-act="nav" data-v="projects"><span>פרויקטים</span><b>'+active.length+'</b></button>')+'</div>';
  // 1. today's tasks
  var todayL=today.slice(0,8);
  var tcard='<section class="card hcol" id="htoday"><div class="sec"><h2>משימות להיום</h2>'+(today.length?chip(late.length?'warn':'neutral',today.length+(late.length?' · '+late.length+' באיחור':'')):'')+'</div>';
  tcard+=todayL.length?'<div class="hlist">'+todayL.map(taskRow.bind(null,true,true)).join('')+'</div>'+(today.length>8?'<button class="link hall" data-act="nav" data-v="tasks">עוד '+(today.length-8)+'</button>':''):'<p class="muted" style="margin:4px 0 6px">אין משימות להיום.</p>';
  tcard+='</section>';
  // 2. needs attention
  var acard='<section class="card hcol" id="att"><div class="sec"><h2>לטיפול</h2></div>'+(att?'<div class="hatt">'+att+'</div>':'<p class="muted" style="margin:4px 0 6px">אין כרגע דברים שמחכים לך.</p>')+'</section>';
  h+='<div class="hgrid">'+tcard+acard+'</div>';
  // 3. the week + weather, bigger
  var wk=allEvents().filter(function(e){return e.date>=tdy&&e.date<=ymd(new Date(Date.now()+6*86400000));}).sort(function(a,b){return String(a.date).localeCompare(String(b.date))||evSort(a,b);}).slice(0,5);
  var wcard='<section class="card hcol"><div class="sec"><h2>השבוע</h2><button class="link" data-act="nav" data-v="calendar">יומן</button></div>'+
    (wk.length?'<div class="hlist">'+wk.map(function(e){return '<div class="hev">'+ico('cal',22)+'<div><b>'+esc(e.title||'')+'</b><span>'+esc(e.date===tdy?'היום':e.date===tmr?'מחר':fdate(e.date))+(e.startTime?' · '+esc(e.startTime):'')+'</span></div></div>';}).join('')+'</div>':'<p class="muted" style="margin:4px 0 10px">אין פגישות השבוע.</p>')+'</section>';
  var wxc=wxStrip();
  h+='<div class="hgrid">'+wcard+(wxc?'<section class="card hcol hwx"><div class="sec"><h2>מזג אוויר</h2></div>'+wxc+(UI.wxFull?wxWidget():'')+'</section>':'')+'</div>'+wxBanner();
  // 4. quick actions
  h+='<div class="hacts2">'+
     '<button class="qa" data-act="add" data-e="doc">'+ico('camera',26)+'<span>תיעוד</span></button>'+
     '<button class="qa" data-act="add" data-e="expense">'+ico('receipt',26)+'<span>קבלה</span></button>'+
     (isStaff()?'<button class="qa" data-act="add" data-e="lead">'+ico('inbox',26)+'<span>מתעניין</span></button>':'')+
     (EXP()?'<button class="qa" data-act="reportall">'+ico('report',26)+'<span>דוחות</span></button>':'')+'</div>';
  // 5. every other open task, at the bottom
  var rest=openT.filter(function(t){return today.indexOf(t)<0;}).sort(function(a,b){return rank(a)-rank(b)||String(a.due||'9999').localeCompare(String(b.due||'9999'));});
  h+='<section class="card hcol hrest"><div class="sec"><h2>כל המשימות הפתוחות</h2>'+chip('neutral',String(rest.length))+'</div>'+
    (rest.length?'<div class="hlist">'+rest.slice(0,15).map(taskRow.bind(null,true,true)).join('')+'</div><button class="link hall" data-act="nav" data-v="tasks">'+(rest.length>15?'לכל '+rest.length+' המשימות':'למסך המשימות')+'</button>':
      (openT.length?'<p class="muted">כל המשימות הפתוחות הן להיום.</p>':emptyBox('אין משימות פתוחות.',addBtn('task','משימה חדשה'))))+'</section>';
  h+='<div class="muted" style="text-align:center;margin-top:18px">'+verTxt()+'</div>';
  return h+'</main>';
}
function wxStrip(){
  var locs=WX.locs||[];if(!locs.length)return '';
  var L=locs[WX.sel||0]||locs[0],c=L.cur||{},d=L.daily;if(!d||!d.time)return '';
  var now=c.temperature_2m!=null?Math.round(c.temperature_2m):Math.round(d.temperature_2m_max[0]),code=c.weather_code!=null?c.weather_code:d.weather_code[0];
  var days='';for(var i=0;i<Math.min(3,d.time.length);i++){var dn=i===0?'היום':i===1?'מחר':new Date(d.time[i]+'T12:00').toLocaleDateString('he-IL',{weekday:'short'});
    var rain=d.precipitation_probability_max?d.precipitation_probability_max[i]:null;
    days+='<div class="wxd">'+'<span>'+esc(dn)+'</span>'+wxIcon(d.weather_code[i],30)+'<b>'+Math.round(d.temperature_2m_max[i])+'°</b><small>'+Math.round(d.temperature_2m_min[i])+'°'+(rain!=null&&rain>=30?' · גשם '+rain+'%':'')+'</small></div>';}
  return '<div class="wxnow">'+wxIcon(code,44)+'<div><b>'+now+'°</b><span>'+esc(wxText(code))+' · '+esc(L.name)+'</span></div></div><div class="wxdays">'+days+'</div>'+
    '<button class="link" data-act="wxtoggle" aria-expanded="'+(!!UI.wxFull)+'">'+(UI.wxFull?'פחות':'כל השבוע ומיקומים')+'</button>';
}
function wxMini(){
  var locs=WX.locs||[];if(!locs.length)return '';
  var L=locs[WX.sel||0]||locs[0],c=L.cur||{},d=L.daily;
  var now=c.temperature_2m!=null?Math.round(c.temperature_2m):Math.round(d.temperature_2m_max[0]),code=c.weather_code!=null?c.weather_code:d.weather_code[0];
  return '<button class="wxm" data-act="wxtoggle" aria-expanded="'+(!!UI.wxFull)+'">'+wxIcon(code,26)+'<b>'+now+'°</b><span>'+esc(wxText(code))+' · '+esc(L.name)+'</span><em>'+(UI.wxFull?'פחות':'עוד ימים')+'</em></button>';
}
function vToOrder(){
  var list=S.orders.filter(function(o){return o.status==='לא הוזמן';}).slice().sort(function(a,b){return pname(a.projectId).localeCompare(pname(b.projectId),'he');});
  var h=bandHtml('עדיין לא הוזמנו',list.length+' פריטים מחכים להזמנה',{back:'בית'});
  h+='<main class="wrap" style="'+PULL+'">';
  h+=list.length?'<div class="stack">'+list.map(function(o){
    var s=byId('suppliers',o.supplierId);
    return '<div class="card" style="padding:10px 12px"><div class="item" style="border:0;padding:0;box-shadow:none;background:none"><button class="main" data-act="edit" data-e="order" data-id="'+esc(o.id)+'"><div class="t">'+esc(o.item)+'</div><div class="muted">'+esc(pname(o.projectId))+' · '+esc(s?s.name:'ספק לא נבחר')+(o.note?' · '+esc(o.note):'')+'</div></button>'+
      '<button class="chip c-'+(ORD_CHIP[o.status]||'neutral')+'" style="border:0;min-height:40px;font-size:14px" data-act="cycle" data-id="'+esc(o.id)+'" aria-label="שנה מצב הזמנה">'+esc(o.status)+'</button></div></div>';
  }).join('')+'</div>':emptyBox('הכול הוזמן. אין פריטים שמחכים להזמנה.');
  return h+'</main>';
}
function vProjects(){
  var h=bandHtml('הפרויקטים',null,{right:'<button class="btn btn-accent" data-act="add" data-e="project">'+ico('plus',20)+'חדש</button>'});
  h+='<main class="wrap" style="'+PULL+'">';
  if(S.projects.length)h+='<button class="btn btn-line" style="width:100%;margin-bottom:12px;background:var(--surface)" data-act="reportall">דוח כללי לכל הפרויקטים</button>';
  if(S.projects.length>1)h+='<div class="fld" style="margin:0 0 12px"><label for="psort">מיין לפי</label><select id="psort" data-psort="1">'+PSORT.map(function(x){return '<option value="'+x[0]+'"'+(projSortKey()===x[0]?' selected':'')+'>'+x[1]+'</option>';}).join('')+'</select></div>';
  h+=S.projects.length?'<div class="stack">'+sortedProjects().map(projectCard).join('')+'</div>':emptyBox('עוד אין פרויקטים.',addBtn('project','פרויקט חדש'));
  return h+'</main>';
}

function taskRow(showProj,editable,t){
  var overdue=t.status!=='הושלם'&&t.due&&t.due<todayStr();
  var cls=t.status==='הושלם'?'d':(t.status==='בתהליך'?'p':'');
  var dtm=t.due_time?' · '+esc(t.due_time):'';
  var due=t.due?(overdue?chip('warn','באיחור · '+fdate(t.due)+dtm):'<span class="muted">'+fdate(t.due)+dtm+'</span>'):'';
  var tick=editable?'<button class="tick '+cls+(UI.justDone===t.id?' pop':'')+'" data-act="toggle" data-id="'+esc(t.id)+'" aria-label="'+(t.status==='הושלם'?'החזר לביצוע':'סמן כהושלם')+'">'+(t.status==='הושלם'?ico('check',20):'')+'</button>':'<span class="tick '+cls+'">'+(t.status==='הושלם'?ico('check',20):'')+'</span>';
  var main='<div class="t"'+(t.status==='הושלם'?' style="text-decoration:line-through;opacity:.7"':'')+'>'+(t.kind==='פגישה'?ico('cal',16)+' ':'')+esc(t.title)+(tPhotos(t).length?' <span class="tcam" aria-label="'+tPhotos(t).length+' תמונות">'+ico('camera',16)+(tPhotos(t).length>1?'<small>'+tPhotos(t).length+'</small>':'')+'</span>':'')+'</div><div class="muted">'+(showProj?esc(pname(t.projectId))+(t.due?' · ':''):'')+due+'</div>';
  var chips=asgNames(t).map(function(n){return chip('info',n);}).join('')+(editable&&isStaff()?stBtn('task',t):(t.status!=='לביצוע'&&t.status!=='הושלם'?chip(TASK_CHIP[t.status]||'neutral',stl(t.status)):''))+(t.area&&t.area!=='כללי'?chip('neutral',t.area):'');
  return '<div class="item">'+tick+'<div class="tcol">'+(editable?'<button class="main" data-act="edit" data-e="task" data-id="'+esc(t.id)+'">'+main+'</button>':'<div class="main">'+main+'</div>')+(chips?'<div class="tchips">'+chips+'</div>':'')+'</div></div>';
}
function sortTasks(a){return a.slice().sort(function(x,y){
  var dx=x.status==='הושלם',dy=y.status==='הושלם';if(dx!==dy)return dx?1:-1;
  return String(x.due||'9999').localeCompare(String(y.due||'9999'));});}
function projSelect(id,key){return '<div class="fld"><label for="'+id+'" class="sr">פרויקט</label><select id="'+id+'" data-sel="'+key+'"><option value="">כל הפרויקטים</option>'+(key==='expProject'?'<option value="__gen"'+(UI[key]==='__gen'?' selected':'')+'>הוצאות כלליות (בלי פרויקט)</option>':'')+S.projects.map(function(p){return '<option value="'+esc(p.id)+'"'+(UI[key]===p.id?' selected':'')+'>'+esc(p.name)+'</option>';}).join('')+'</select></div>';}

function vTasks(){
  var list=S.tasks.filter(function(t){
    if(UI.taskProject&&t.projectId!==UI.taskProject)return false;
    if(UI.taskPerson){var pid=UI.taskPerson==='me'?(myMember()||{}).id:UI.taskPerson;if(!hasAsg(t,pid))return false;}
    if(UI.taskFilter==='open')return (t.status!=='הושלם'||t.id===UI.justDone)&&t.status!=='ממתין להחלטה';
    if(UI.taskFilter==='dec')return t.status==='ממתין להחלטה';
    if(UI.taskFilter==='done')return t.status==='הושלם';
    return true;});
  var h=bandHtml('משימות',null,{right:'<div style="display:flex;gap:8px"><button class="btn bandbtn" data-act="taskrep" data-id="">'+ico('report',20)+'דוח</button><button class="btn btn-accent" data-act="add" data-e="task">'+ico('plus',20)+'חדשה</button></div>'});
  h+='<main class="wrap" style="'+PULL+'">';
  h+='<div class="filters">'+[['open','פתוחות'],['dec','מחכות ('+S.tasks.filter(function(t){return t.status==='ממתין להחלטה';}).length+')'],['all','הכול'],['done','בוצעו']].map(function(x){return '<button class="fchip" data-act="tfilter" data-v="'+x[0]+'" aria-pressed="'+(UI.taskFilter===x[0])+'">'+x[1]+'</button>';}).join('')+'</div>';
  h+=projSelect('tproj','taskProject');
  h+='<div class="fld"><label for="tper" class="sr">אחראי</label><select id="tper" data-sel="taskPerson"><option value="">כל האנשים</option>'+(myMember()?'<option value="me"'+(UI.taskPerson==='me'?' selected':'')+'>המשימות שלי</option>':'')+S.team_members.map(function(m){return '<option value="'+esc(m.id)+'"'+(UI.taskPerson===m.id?' selected':'')+'>'+esc(m.name)+'</option>';}).join('')+'</select></div>';
  h+=list.length?'<div class="stack">'+sortTasks(list).map(taskRow.bind(null,true,true)).join('')+'</div>':emptyBox(UI.taskFilter==='done'?'עוד לא הושלמה אף משימה.':'אין משימות להצגה.',addBtn('task','משימה חדשה'));
  return h+'</main>';
}

function expRow(showProj,x){
  return '<div class="item">'+(x.photo?'<button class="thumb" data-act="photo" data-id="'+esc(x.photo)+'" aria-label="הצג קבלה">'+(isPdf(x.photo)?'<span class="pdft">PDF</span>':'<img loading="lazy" decoding="async" class="thumb" src="'+purl(x.photo)+'" alt="">')+'</button>':'')+
   '<button class="main" data-act="edit" data-e="expense" data-id="'+esc(x.id)+'"><div class="t">'+esc(x.vendor)+'</div><div class="muted">'+(showProj?esc(pname(x.projectId))+' · ':'')+fdate(x.date)+(x.pay?' · '+esc(x.pay):'')+(x.note?' · '+esc(x.note):'')+'</div></button>'+
   '<div class="amt">'+money(x.amount)+'</div></div>';
}
function sortExp(a){return a.slice().sort(function(x,y){return String(y.date||'').localeCompare(String(x.date||''));});}
function expFilt(x){return !UI.expProject||(UI.expProject==='__gen'?!x.projectId:x.projectId===UI.expProject);}
function vExpenses(){
  var list=S.expenses.filter(expFilt);
  var mk=todayStr().slice(0,7);
  var month=sum(list.filter(function(x){return String(x.date||'').slice(0,7)===mk;}));
  var h=bandHtml('הוצאות',null,{right:'<button class="btn btn-accent" data-act="add" data-e="expense">'+ico('camera',20)+'קבלה</button>'});
  h+='<main class="wrap" style="'+PULL+'">';
  h+='<div class="grid2"><div class="card stat"><div class="k">החודש</div><div class="v">'+money(month)+'</div></div><div class="card stat"><div class="k">סה״כ</div><div class="v">'+money(sum(list))+'</div></div></div>';
  h+='<div style="margin-top:14px">'+projSelect('eproj','expProject')+'</div>';
  h+=list.length?'<div class="stack">'+sortExp(list).map(expRow.bind(null,true)).join('')+'</div>':emptyBox('עוד אין הוצאות. צלם קבלה ראשונה.',addBtn('expense','צלם קבלה'));
  return h+'</main>';
}

function supplierFields(){var o={};S.suppliers.forEach(function(s){if(s.field)o[s.field]=1;});return Object.keys(o).sort();}
function waNum(p){var d=String(p||'').replace(/\D/g,'');if(d.indexOf('00')===0)d=d.slice(2);else if(d.charAt(0)==='0')d='972'+d.slice(1);return d;}
function callBtns(phone,label){
  if(!phone)return '';
  return '<span class="callrow"><a class="call" href="tel:'+esc(String(phone).replace(/[^0-9+]/g,''))+'" aria-label="התקשר ל'+esc(label)+'">'+ico('phone',20)+'</a>'+
   '<a class="call wa" href="https://wa.me/'+esc(waNum(phone))+'" target="_blank" rel="noopener" aria-label="וואטסאפ ל'+esc(label)+'">'+WAI+'</a></span>';
}
var WAI='<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm5.2 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.2-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.8-.1 1.4z"/></svg>';
function supplierList(){
  var q=UI.supQuery.trim().toLowerCase(),mk=todayStr().slice(0,7);
  var list=S.suppliers.filter(function(s){
    if(UI.supField&&s.field!==UI.supField)return false;
    if(UI.supProject){
      var inP=S.orders.some(function(o){return o.projectId===UI.supProject&&o.supplierId===s.id;})||S.expenses.some(function(x){return x.projectId===UI.supProject&&x.vendor===s.name;});
      if(!inP)return false;
    }
    var hay=((s.name||'')+' '+(s.field||'')+' '+(s.phone||'')+' '+(s.contacts||[]).map(function(c){return (c.name||'')+' '+(c.phone||'')+' '+(c.role||'');}).join(' ')).toLowerCase();
    return !q||hay.indexOf(q)>-1;
  }).sort(function(a,b){return String(a.name).localeCompare(String(b.name),'he');});
  if(!list.length)return emptyBox(S.suppliers.length?'לא נמצא ספק מתאים.':'עוד אין ספקים. מוסיפים את הראשון, או מייבאים מאנשי הקשר.',S.suppliers.length?'':addBtn('supplier','ספק חדש'));
  return '<div class="stack">'+list.map(function(s){
    var open=S.orders.filter(function(o){return o.supplierId===s.id&&o.status!=='הגיע';}).length;
    var spent=sum(S.expenses.filter(function(x){return x.vendor===s.name&&String(x.date||'').slice(0,7)===mk;}));
    var cts=(s.contacts||[]).map(function(c){
      return '<div class="contact"><div style="min-width:0"><div style="font-weight:700">'+esc(c.name||'')+'</div><div class="muted">'+(c.role?esc(c.role)+' · ':'')+'<span class="ltr">'+esc(c.phone||'')+'</span></div></div>'+callBtns(c.phone,c.name||s.name)+'</div>';
    }).join('');
    return '<div class="card"><div class="row1"><button class="main" style="flex:1;min-width:0;background:none;border:0;text-align:start;padding:0;color:inherit" data-act="edit" data-e="supplier" data-id="'+esc(s.id)+'">'+
      '<div class="name">'+esc(s.name)+'</div><div class="muted">'+esc(s.field||'')+(s.phone?' · <span class="ltr">'+esc(s.phone)+'</span>':'')+'</div></button>'+callBtns(s.phone,s.name)+'</div>'+
      (cts?'<div class="contacts">'+cts+'</div>':'')+
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">'+chip(open?'warn':'ok',open?open+' הזמנות פתוחות':'אין הזמנות פתוחות')+(EXP()?chip('neutral',money(spent)+' החודש'):'')+'</div></div>';
  }).join('')+'</div>';
}
function vSuppliers(){
  var h=bandHtml('ספקים',null,{right:'<button class="btn btn-accent" data-act="add" data-e="supplier">'+ico('plus',20)+'ספק חדש</button>'});
  h+='<main class="wrap" style="'+PULL+'">';
  h+='<button class="btn btn-line" style="width:100%;margin:12px 0 10px;background:var(--surface)" data-act="import">'+ico('people',22)+'ייבוא מאנשי הקשר בטלפון</button>';
  h+='<label for="sq" class="sr">חיפוש ספק</label><input id="sq" class="search" type="search" placeholder="חפש ספק או תחום" value="'+esc(UI.supQuery)+'" autocomplete="off">';
  var fs=supplierFields();
  if(fs.length){h+='<div class="filters" style="margin-top:8px"><button class="fchip" data-act="sfield" data-v="" aria-pressed="'+(!UI.supField)+'">הכול</button>'+fs.map(function(f){return '<button class="fchip" data-act="sfield" data-v="'+esc(f)+'" aria-pressed="'+(UI.supField===f)+'">'+esc(f)+'</button>';}).join('')+'</div>';}
  if(UI.supField)h+='<button class="link" data-act="renamefield">✎ שנה שם לתחום «'+esc(UI.supField)+'»</button>';
  h+='<div style="margin-top:4px"><div class="fld"><label for="sproj" class="sr">פרויקט</label><select id="sproj" data-sel="supProject"><option value="">ספקים מכל הפרויקטים</option>'+S.projects.map(function(p){return '<option value="'+esc(p.id)+'"'+(UI.supProject===p.id?' selected':'')+'>'+esc(p.name)+'</option>';}).join('')+'</select></div></div>';
  h+='<div id="suplist" style="margin-top:8px">'+supplierList()+'</div>';
  return h+'</main>';
}

function leadCard(l){
  var over=leadOverdue(l),stale=leadQuoteStale(l),profit=leadProfit(l);
  var meta=[l.work_type,l.address].filter(Boolean).join(' · ');
  var src=(l.source||'')+(l.source_name?' · '+l.source_name:'');
  var chips='';
  if(l.owner)chips+=chip('neutral','אחראי: '+[l.owner,l.owner2].filter(Boolean).filter(function(v,i,a){return a.indexOf(v)===i;}).join(' + '));
  if(l.contact_name)chips+=chip('neutral','איש קשר: '+l.contact_name);
  if(over)chips+=chip('warn','מעקב באיחור · '+fdate(l.next_followup_date));
  else if(leadActive(l)&&l.next_followup_date)chips+=chip('neutral','מעקב: '+fdate(l.next_followup_date));
  if(stale)chips+=chip('warn','הצעה נשלחה בלי מעקב');
  if(l.needs_subcontractor_visit&&leadActive(l)&&!l.subcontractor_visit_date)chips+=chip('info','צריך ביקור קבלן בשטח');
  if(l.status==='לא התקדם'&&l.lost_reason)chips+=chip('neutral','סיבה: '+l.lost_reason);
  if(l.return_date&&(l.status==='לא התקדם'||l.status==='מושהה'))chips+=chip('info','לחזור: '+fdate(l.return_date));
  var moneyLine='';
  if(l.quote_amount!=null)moneyLine+='הצעה ללקוח '+money(l.quote_amount);
  if(l.subcontractor_quote!=null)moneyLine+=(moneyLine?' · ':'')+'תמחור קבלן '+money(l.subcontractor_quote);
  if(profit!=null)moneyLine+=(moneyLine?' · ':'')+'רווח צפוי '+money(profit);
  var acts='';
  if(l.plans_url)acts+='<a class="btn btn-line leadbtn" href="'+esc(l.plans_url)+'" target="_blank" rel="noopener">'+ico('plan',18)+' תוכניות</a>';
  if(l.projectId)acts+='<button class="btn btn-navy leadbtn" data-act="leadproj" data-id="'+esc(l.projectId)+'">פתח פרויקט</button>';
  else if(l.status!=='לא התקדם')acts+='<button class="btn btn-accent leadbtn" data-act="leadconvert" data-id="'+esc(l.id)+'">הפוך לפרויקט</button>';
  return '<div class="card leadcard'+(over||stale?' late':'')+'"><div class="row1"><button class="main" style="flex:1;min-width:0;background:none;border:0;text-align:start;padding:0;color:inherit" data-act="edit" data-e="lead" data-id="'+esc(l.id)+'">'+
    '<div class="name">'+esc(l.clientName)+'</div>'+
    (meta?'<div class="muted">'+esc(meta)+'</div>':'')+
    (src?'<div class="muted">'+esc(src)+(l.phone?' · <span class="ltr">'+esc(l.phone)+'</span>':'')+'</div>':'')+
    (moneyLine?'<div class="muted" style="font-weight:700">'+esc(moneyLine)+'</div>':'')+
    '</button>'+callBtns(l.phone,l.clientName)+'</div>'+
    '<div class="leadchips">'+stBtn('lead',l)+chips+'</div>'+
    (acts?'<div class="leadacts">'+acts+'</div>':'')+'</div>';
}
function leadList(){
  var q=UI.leadQuery.trim().toLowerCase();
  var list=S.leads.filter(function(l){
    if(UI.leadStage==='active'&&!leadActive(l))return false;
    if(UI.leadStage!=='active'&&UI.leadStage!=='all'&&l.status!==UI.leadStage)return false;
    if(UI.leadOwner&&l.owner!==UI.leadOwner&&l.owner2!==UI.leadOwner)return false;
    if(q){
      var hay=((l.clientName||'')+' '+(l.phone||'')+' '+(l.address||'')+' '+(l.work_type||'')+' '+(l.source_name||'')+' '+(l.subcontractor_name||'')+' '+(l.email||'')+' '+(l.contact_name||'')+' '+(l.contact2_name||'')).toLowerCase();
      if(hay.indexOf(q)<0)return false;
    }
    return true;
  }).sort(function(a,b){
    var ao=leadOverdue(a)?0:1,bo=leadOverdue(b)?0:1;
    if(ao!==bo)return ao-bo;
    var af=a.next_followup_date||'9999',bf=b.next_followup_date||'9999';
    if(af!==bf)return af<bf?-1:1;
    return (b.createdAt||0)-(a.createdAt||0);
  });
  if(!list.length)return emptyBox(S.leads.length?'לא נמצא מתעניין מתאים.':'עוד אין מתעניינים. מוסיפים את הראשון.',S.leads.length?'':addBtn('lead','מתעניין חדש'));
  return '<div class="stack">'+list.map(leadCard).join('')+'</div>';
}
function vLeads(){
  var active=S.leads.filter(leadActive);
  var over=active.filter(leadOverdue).length;
  var stale=active.filter(leadQuoteStale).length;
  var openQuotes=active.filter(function(l){return ['הצעת מחיר בהכנה','פגישה עם אבי על ההצעה','משא ומתן'].indexOf(l.status)>=0;});
  var quoteSum=openQuotes.reduce(function(t,l){return t+(Number(l.quote_amount)||0);},0);
  var h=bandHtml('מתעניינים',null,{right:'<button class="btn btn-accent" data-act="add" data-e="lead">'+ico('plus',20)+'מתעניין חדש</button>'});
  h+='<main class="wrap" style="'+PULL+'">';
  h+='<div class="grid3"><div class="card stat"><div class="k">לידים פעילים</div><div class="v">'+active.length+'</div></div>'+
     '<div class="card stat"><div class="k">מעקב באיחור</div><div class="v">'+over+'</div></div>'+
     (FIN()?'<div class="card stat"><div class="k">הצעות פתוחות</div><div class="v" style="font-size:20px">'+money(quoteSum)+'</div></div>':'')+'</div>';
  if(stale)h+='<div class="card" style="margin-top:12px">'+chip('warn',stale+' הצעות נשלחו בלי מעקב')+'<div class="muted" style="margin-top:6px">אלה הלידים שהכי חשוב לחזור אליהם — רוב הנפילות קורות אחרי הצעת המחיר.</div></div>';
  var byStage=LEAD_STAGES.map(function(st){var n=S.leads.filter(function(l){return l.status===st;}).length;return n?chip(LEAD_CHIP[st]||'info',st+': '+n):'';}).filter(Boolean).join('');
  if(byStage)h+='<div class="leadchips" style="margin-top:12px">'+byStage+'</div>';
  h+='<label for="lq" class="sr">חיפוש מתעניין</label><input id="lq" class="search" type="search" placeholder="חפש שם, טלפון, אזור או אדריכלית" value="'+esc(UI.leadQuery)+'" autocomplete="off" style="margin-top:12px">';
  h+='<div class="filters" style="margin-top:8px"><button class="fchip" data-act="lstage" data-v="active" aria-pressed="'+(UI.leadStage==='active')+'">פעילים</button><button class="fchip" data-act="lstage" data-v="all" aria-pressed="'+(UI.leadStage==='all')+'">הכול</button>'+
     LEAD_STAGES.map(function(st){return '<button class="fchip" data-act="lstage" data-v="'+esc(st)+'" aria-pressed="'+(UI.leadStage===st)+'">'+esc(st)+'</button>';}).join('')+'</div>';
  h+='<div class="fld"><label for="lown" class="sr">אחראי</label><select id="lown" data-sel="leadOwner"><option value="">כל האחראים</option>'+['אבי','אמתי'].map(function(o){return '<option'+(UI.leadOwner===o?' selected':'')+'>'+o+'</option>';}).join('')+'</select></div>';
  h+='<div id="leadlist" style="margin-top:8px">'+leadList()+'</div>';
  return h+'</main>';
}
async function convertLead(id){
  var l=byId('leads',id);if(!l)return;
  if(l.projectId){UI.projectId=l.projectId;UI.view='project';UI.tab='tasks';render();return;}
  if(!confirm('להפוך את '+l.clientName+' לפרויקט? ייווצר פרויקט עם פרטי הלקוח.'))return;
  var pid=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():null;
  var proj={name:l.clientName+(l.address?' – '+l.address:''),address:l.address||null,
    clientName:l.clientName,clientPhone:l.phone||null,
    architect_name:l.source==='אדריכלית'?(l.source_name||null):null,
    status:'בהתחלה',budget:l.quote_amount!=null?Number(l.quote_amount):null};
  if(pid)proj.id=pid;
  try{
    var r=await saveRow('projects',toRow(proj));if(r.error)throw r.error;
    if(!pid){await loadTable('projects');var np=S.projects.filter(function(p){return p.clientName===l.clientName;})[0];pid=np&&np.id;}
    var u=await sb.from('leads').update({project_id:pid,status:'הפך לפרויקט',converted_at:new Date().toISOString()}).eq('id',id);
    await Promise.all([loadTable('projects'),loadTable('leads')]);
    if(u.error){toast('הפרויקט נוצר, אבל קישור הליד נכשל. בדוק את הליד.');return;}
    toast('נוצר פרויקט ✓');
    if(pid){UI.projectId=pid;UI.view='project';UI.tab='tasks';window.scrollTo(0,0);render();}
  }catch(e){toast('ההמרה לפרויקט לא הצליחה. נסה שוב.');}
}

function msgAudienceName(a){return a==='client'?'פרטי ללקוח':a==='architect'?'פרטי לאדריכלית':a==='internal'?'פנימי לצוות':'תיאום משותף';}
function msgsHtml(pid){
  var list=S.messages.filter(function(m){return m.projectId===pid;}).sort(function(a,b){return a.createdAt-b.createdAt;});
  var h='<div class="msgs">'+(list.length?list.map(function(m){
    var me=m.sender===AUTH.uid;
    var who=me?'אני':(m.sender_role==='client'?'הלקוח':m.sender_role==='architect'?'האדריכלית':(isStaff()?'לקוח / אדריכלית':'פדר בניה'));
    var t=new Date(m.createdAt).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
    return '<div class="msg '+(me?'me':'them')+'"><small>'+who+' · '+esc(t)+' · '+msgAudienceName(m.audience||'shared')+'</small>'+esc(m.body)+'</div>';}).join(''):'<div class="empty"><p>עוד אין הודעות.</p></div>')+'</div>';
  var opts=isStaff()
    ? '<option value="shared">תיאום משותף (לקוח + אדריכלית + צוות)</option><option value="client">פרטי ללקוח (כסף / רגיש)</option><option value="architect">פרטי לאדריכלית</option><option value="internal">פנימי לצוות בלבד</option>'
    : '<option value="shared">תיאום משותף</option><option value="'+AUTH.role+'">פרטי לפדר בניה'+(AUTH.role==='client'?' (כסף / רגיש)':'')+'</option>';
  h+='<form class="sendrow" id="msgf" data-p="'+esc(pid)+'"><label class="sr" for="msgin">הודעה</label><input id="msgin" placeholder="כתוב הודעה…" autocomplete="off" style="min-width:0"><label class="sr" for="msgaud">מי רואה את ההודעה</label><select id="msgaud" aria-label="מי רואה את ההודעה" style="max-width:42%;min-height:50px;border:2px solid var(--field-line);border-radius:14px;background:var(--field);padding:0 8px;font-size:14px">'+opts+'</select><button class="btn btn-accent" type="submit" aria-label="שלח">'+ico('send',22)+'</button></form>';
  h+='<p class="muted" style="margin:6px 4px 0">תיאום משותף נראה ללקוח, לאדריכלית ולצוות. כסף ונושאים רגישים שולחים בפרטי.</p>';
  return h;
}

function projSupIds(pid){return S.project_suppliers.filter(function(x){return x.projectId===pid;}).map(function(x){return x.supplierId;});}
function projSuppliersHtml(p){
  var sid=UI.projSupFor===p.id?UI.projSup:'';
  var s=sid?byId('suppliers',sid):null;
  if(!s||projSupIds(p.id).indexOf(sid)<0){
    var ids=projSupIds(p.id),list=S.suppliers.filter(function(x){return ids.indexOf(x.id)>=0;}).sort(function(a,b){return String(a.name).localeCompare(String(b.name),'he');});
    var h='<div class="sec" style="margin-top:12px"><h2>ספקי הפרויקט</h2><button class="btn btn-accent" data-act="addpsup">'+ico('plus',20)+'הוסף ספק</button></div>';
    h+=list.length?'<div class="stack">'+list.map(function(x){
      var n=S.supplier_docs.filter(function(d){return d.projectId===p.id&&d.supplierId===x.id;}).length;
      return '<div class="item"><button class="main" data-act="opensup" data-id="'+esc(x.id)+'"><div class="t">'+esc(x.name)+'</div><div class="muted">'+esc(x.field||'')+(n?' · '+n+' תעודות/תיעוד':'')+'</div></button>'+(x.phone?callBtns(x.phone,x.name):'')+'</div>';}).join('')+'</div>':emptyBox('עוד לא שויכו ספקים לפרויקט. לחץ "הוסף ספק" ובחר מהרשימה שלך.');
    return h;
  }
  var docs=S.supplier_docs.filter(function(d){return d.projectId===p.id&&d.supplierId===s.id&&!d.orderId;}).sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''));});
  var ords=S.orders.filter(function(o){return o.projectId===p.id&&o.supplierId===s.id;});
  var exps=S.expenses.filter(function(x){return x.projectId===p.id&&x.vendor===s.name;});
  var h='<button class="backlink" style="margin-top:10px" data-act="supback">'+ico('back',20)+'כל הספקים בפרויקט</button>';
  h+='<div class="card" style="margin-top:8px"><div class="name">'+esc(s.name)+'</div><div class="muted">'+esc(s.field||'')+'</div>'+
    (s.phone?'<div style="display:flex;align-items:center;gap:10px;margin-top:8px"><span class="ltr">'+esc(s.phone)+'</span>'+callBtns(s.phone,s.name)+'</div>':'')+
    (s.contacts&&s.contacts.length?s.contacts.map(function(c){return '<div style="display:flex;align-items:center;gap:10px;margin-top:8px"><span>'+esc(c.name||'')+(c.role?' · '+esc(c.role):'')+'</span>'+(c.phone?'<span class="ltr muted">'+esc(c.phone)+'</span>'+callBtns(c.phone,c.name||s.name):'')+'</div>';}).join(''):'')+'</div>';
  if(docs.length)h+='<div class="sec"><h2>תעודות ותיעוד ישנים</h2></div><div class="docs">'+docs.map(function(d){
    return '<button class="doc" data-act="edit" data-e="supdoc" data-id="'+esc(d.id)+'"><div class="im">'+(d.photo?mediaTag(d.photo):ico('image',34))+'</div><div class="tx"><div class="t" style="font-weight:700">'+esc(d.title||d.kind||'')+'</div><div class="muted">'+esc(d.kind||'')+' · '+esc(fdate(d.date))+'</div></div></button>';}).join('')+'</div>';
  if(ords.length)h+='<div class="sec"><h2>הזמנות</h2></div><div class="stack">'+ords.map(function(o){return '<div class="item"><div class="main"><div class="t">'+esc(o.item)+'</div><div class="muted">'+esc(o.note||'')+'</div></div>'+chip(ORD_CHIP[o.status]||'neutral',o.status)+'</div>';}).join('')+'</div>';
  if(exps.length)h+='<div class="sec"><h2>הוצאות · '+money(sum(exps))+'</h2></div><div class="stack">'+sortExp(exps).map(expRow.bind(null,false)).join('')+'</div>';
  h+='<div style="text-align:center;margin:22px 0 4px"><button class="link" data-act="rmpsup" data-id="'+esc(s.id)+'">הסר ספק מהפרויקט</button></div>';
  return h;
}
var SCOL={'ירוק':'#3E8E6A','כתום':'#F7941D','כחול':'#3B73B9','אדום':'#C0392B','סגול':'#7A5C99','אפור':'#8C8C8C'};
function gColor(g){var pc=Number(g.pct)||0;if(SCOL[g.color])return SCOL[g.color];return pc>=100?SCOL['ירוק']:pc>0?SCOL['כתום']:SCOL['אפור'];}
function gsh(d){var p=String(d).split('-');return +p[2]+'/'+ +p[1];}
function gItems(p){return S.gantt_items.filter(function(g){return g.projectId===p.id&&g.start_date&&g.end_date;}).sort(function(a,b){return String(a.start_date).localeCompare(String(b.start_date))||String(a.end_date).localeCompare(String(b.end_date));});}
function schedTable(p,edit){
  var its=gItems(p);
  var rows=its.map(function(g,i){
    var pc=Math.max(0,Math.min(100,Number(g.pct)||0)),c=gColor(g);
    var late=g.end_date<todayStr()&&pc<100;
    return '<tr'+(edit?' class="sedit" data-act="edit" data-e="gantt" data-id="'+esc(g.id)+'" role="button" tabindex="0"':'')+'>'+
     '<td class="sn">'+(i+1)+'</td>'+
     '<td class="sd">'+esc(gsh(g.start_date))+' - '+esc(gsh(g.end_date))+(late?'<div class="slate">באיחור</div>':'')+'</td>'+
     '<td class="st2">'+esc(g.title||'')+'</td>'+
     '<td class="sp"><div class="sbar"><i style="width:'+pc+'%;background:'+c+'"></i><b>'+pc+'%</b></div></td>'+
     '<td class="sm'+(g.milestone?' on':'')+'">'+esc(g.milestone||'')+'</td>'+
     '<td class="sx">'+esc(g.notes||'')+'</td>'+
     '<td class="sc'+(g.client_task?' on':'')+'">'+esc(g.client_task||'')+'</td></tr>';
  }).join('');
  return '<div class="schwrap"><table class="sch"><thead><tr><th class="sn">שבוע מספר</th><th class="sd">תאריכים</th><th>התקדמות צפויה</th><th class="sp">הושלם</th><th>אבני דרך</th><th>הערות</th><th>משימות ללקוח / אדריכלית</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}
function schedOverall(p){var its=gItems(p);if(!its.length)return 0;var w=0,sum=0;its.forEach(function(g){var d=Math.max(1,(Date.parse(g.end_date)-Date.parse(g.start_date))/864e5+1);w+=d;sum+=d*Math.max(0,Math.min(100,Number(g.pct)||0));});return w?Math.round(sum/w):0;}
function ganttHtml(p){
  var its=gItems(p),ov=schedOverall(p);
  var h='<div class="sec" style="margin-top:12px"><h2>לוח זמנים</h2>'+addBtn('gantt','שבוע חדש',p.id)+'</div>';
  if(!its.length)return h+emptyBox('עוד אין לוח זמנים. לחץ "שבוע חדש" והגדר תקופה, מה מתוכנן ואחוז התקדמות.');
  h+='<div class="card" style="margin-bottom:10px"><div class="row1"><span class="muted">התקדמות כללית</span><b>'+ov+'%</b></div><div class="bar" role="img" aria-label="'+ov+' אחוז"><i style="width:'+ov+'%"></i></div></div>';
  h+=schedTable(p,true);
  h+='<button class="btn btn-navy" style="width:100%;margin-top:12px" data-act="schprint">'+ico('plan',20)+' הדפס / שמור כ-PDF</button>';
  return h;
}
function schedReport(p){
  if(!p)return '<div class="rnote">בחר פרויקט כדי להפיק לוח זמנים.</div>';
  var its=gItems(p);
  var h='<div class="rhead"><img class="rlogo" src="icons/logo-blue.svg" alt=""><div><div class="rbrand">פדר בניה · לבנות בראש שקט</div></div></div><!--INTRO-->';
  h+='<div class="sch-title">לוח זמנים פרויקט '+esc(p.name)+(p.address?' - '+esc(p.address):'')+'</div>';
  var live=!its.length&&hasSched(p);
  h+=its.length?schedTable(p,false):live?sGrid(p,{compact:true}):'<div class="rnote">עוד אין שלבים בלוח הזמנים.</div>';
  if(live)h+='<div class="sch-foot">התקדמות כללית: <b>'+((sSummary(p)||{}).act||0)+'%</b> · עודכן: '+esc(new Date().toLocaleDateString('he-IL',{day:'numeric',month:'long',year:'numeric'}))+'</div>';
  if(its.length)h+='<div class="sch-foot">התקדמות כללית: <b>'+schedOverall(p)+'%</b> · עודכן: '+esc(new Date().toLocaleDateString('he-IL',{day:'numeric',month:'long',year:'numeric'}))+'</div>';
  return h;
}
function vProject(){
  var p=byId('projects',UI.projectId);
  if(!p){UI.view='projects';return vProjects();}
  var tasks=S.tasks.filter(function(t){return t.projectId===p.id;});
  var exps=S.expenses.filter(function(x){return x.projectId===p.id;});
  var ords=S.orders.filter(function(o){return o.projectId===p.id;});
  var docs=S.docs.filter(function(d){return d.projectId===p.id;});
  var msgs=S.messages.filter(function(m){return m.projectId===p.id;});
  var spent=sum(exps),bud=Number(p.budget)||0,pct=bud?Math.min(100,Math.round(spent/bud*100)):0;
  var h=bandHtml(p.name,null,{back:'כל הפרויקטים',sub2:p.address||'',right:'<div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px">'+stBtn('project',p)+'<div style="display:flex;gap:8px"><button class="btn bandbtn" data-act="report">דוחות</button><button class="btn bandbtn" data-act="edit" data-e="project" data-id="'+esc(p.id)+'">עריכה</button></div></div>'});
  h+='<main class="wrap" style="'+PULL+'">'+(p.clientName||p.clientPhone?'<div class="card" style="padding:10px 14px;margin-bottom:12px"><span class="muted">לקוח: '+esc(p.clientName||'')+(p.clientPhone?' · <span class="ltr">'+esc(p.clientPhone)+'</span>':'')+'</span></div>':'');
  var plans=S.plans.filter(function(x){return x.projectId===p.id;});
  var meets=allEvents().filter(function(e){return e.projectId===p.id;}).sort(function(a,b){return (String(a.date||'')+String(a.startTime||'')).localeCompare(String(b.date||'')+String(b.startTime||''));});
  var td0=todayStr(),upMeets=meets.filter(function(e){return String(e.date||'')>=td0;});
  var openTasks=tasks.filter(function(t){return t.status!=='הושלם';}).length;
  var tabs=[['tasks','משימות','tasks',openTasks],['meetings','פגישות','cal',upMeets.length],['expenses','הוצאות','receipt',exps.length,'fin'],['orders','הזמנות','box',ords.length],['docs','תיעוד','camera',docs.length],['infra','תיק תשתיות','image',infraItems(p).filter(infraMissing).length],['gantt','גאנט','gantt',0],['plans','תוכניות ומסמכים','plan',plans.length],['suppliers','ספקים','truck',S.project_suppliers.filter(function(x){return x.projectId===p.id;}).length],['msgs','הודעות','chat',msgs.length],['client','אזור לקוח','people',S.change_requests.filter(function(c){return c.projectId===p.id&&c.status==='חדש';}).length]];
  if(!EXP())tabs=tabs.filter(function(t){return t[4]!=='fin';});
  h+='<div class="pgrid" role="group" aria-label="חלקי הפרויקט">'+tabs.map(function(t){return '<button class="pic" data-act="tab" data-t="'+t[0]+'" aria-pressed="'+(UI.tab===t[0])+'"><span class="pcirc">'+ico(t[2],28)+(t[3]?'<span class="pcnt">'+t[3]+'</span>':'')+'</span><span class="plab">'+t[1]+'</span></button>';}).join('')+'</div>';
  if(UI.tab==='tasks'){
    h+='<div class="sec" style="margin-top:12px"><h2>משימות</h2><div style="display:flex;gap:8px;align-items:center"><button class="btn btn-line" style="min-height:44px;font-size:15px" data-act="taskrep" data-id="'+esc(p.id)+'">'+ico('report',20)+'דוח</button>'+addBtn('task','הוסף',p.id)+'</div></div>';
    var tOpen=tasks.filter(function(t){return t.status!=='הושלם'||t.id===UI.justDone;}),tDone=tasks.filter(function(t){return t.status==='הושלם'&&t.id!==UI.justDone;});
    h+=tOpen.length?'<div class="stack">'+sortTasks(tOpen).map(taskRow.bind(null,false,true)).join('')+'</div>':emptyBox(tasks.length?'כל המשימות בפרויקט הושלמו ✓':'עוד אין משימות בפרויקט הזה.');
    if(tDone.length){
      h+='<div style="text-align:center;margin:14px 0 8px"><button class="link" data-act="pdone" aria-expanded="'+(!!UI.projDone)+'">'+(UI.projDone?'הסתר משימות שהושלמו':'הצג משימות שהושלמו ('+tDone.length+')')+'</button></div>';
      if(UI.projDone)h+='<div class="stack" style="opacity:.75">'+tDone.slice().sort(function(a,b){return String(b.done_at||'').localeCompare(String(a.done_at||''));}).map(taskRow.bind(null,false,true)).join('')+'</div>';
    }
  }else if(UI.tab==='expenses'){
    h+='<div class="sec" style="margin-top:12px"><h2>הוצאות</h2>'+addBtn('expense','הוצאה',p.id)+'</div>';
    h+='<div class="card" style="margin-bottom:10px"><div class="row1"><span class="muted">סה״כ הוצאות</span>'+(bud?'<span class="muted">תקציב '+money(bud)+'</span>':'')+'</div><div class="stat"><div class="v">'+money(spent)+'</div></div>'+(bud?'<div class="bar" role="img" aria-label="'+pct+' אחוז מהתקציב"><i style="width:'+pct+'%"></i></div>':'')+'</div>';
    h+=exps.length?'<div class="stack">'+sortExp(exps).map(expRow.bind(null,false)).join('')+'</div>':emptyBox('עוד אין הוצאות בפרויקט הזה.');
  }else if(UI.tab==='meetings'){
    h+='<div class="sec" style="margin-top:12px"><h2>פגישות</h2>'+addBtn('event','פגישה חדשה',p.id)+'</div>';
    h+=meets.length?'<div class="stack">'+(upMeets.length?upMeets:[]).map(function(e){return '<div>'+'<div class="muted" style="margin:6px 4px">'+esc(fdate(e.date))+'</div>'+evRow(e)+'</div>';}).join('')+meets.filter(function(e){return String(e.date||'')<td0;}).reverse().map(function(e){return '<div style="opacity:.65"><div class="muted" style="margin:6px 4px">'+esc(fdate(e.date))+' · עברה</div>'+evRow(e)+'</div>';}).join('')+'</div>':emptyBox('עוד אין פגישות בפרויקט הזה. אפשר לכתוב בוואטסאפ "פגישה מחר ב-10 בפרויקט..." או ללחוץ "פגישה חדשה".');
  }else if(UI.tab==='orders'){
    h+='<div class="sec" style="margin-top:12px"><h2>הזמנות</h2>'+addBtn('order','הוסף',p.id)+'</div>';
    h+=ords.length?'<div class="stack">'+ords.slice().sort(function(a,b){var k=['לא הוזמן','הוזמן','הגיע'];return k.indexOf(a.status)-k.indexOf(b.status);}).map(function(o){
      var s=byId('suppliers',o.supplierId);
      var od=S.supplier_docs.filter(function(d){return d.orderId===o.id;}).sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''));});
      return '<div class="card" style="padding:10px 12px"><div class="item" style="border:0;padding:0;box-shadow:none;background:none"><button class="main" data-act="edit" data-e="order" data-id="'+esc(o.id)+'"><div class="t">'+esc(o.item)+'</div><div class="muted">'+esc(s?s.name:'ספק לא נבחר')+(o.note?' · '+esc(o.note):'')+'</div></button>'+
       '<button class="chip c-'+(ORD_CHIP[o.status]||'neutral')+'" style="border:0;min-height:40px;font-size:14px" data-act="cycle" data-id="'+esc(o.id)+'" aria-label="שנה מצב הזמנה">'+esc(o.status)+'</button></div>'+recvBtnHtml(o)+
       ['תעודת משלוח','תיעוד'].map(function(kd){
         var ks=od.filter(function(d){return (d.kind||'תעודת משלוח')===kd;});
         return '<div style="margin-top:10px"><div style="font-weight:700;font-size:15px;margin-bottom:6px">'+(kd==='תיעוד'?'תיעוד':'תעודת משלוח')+(ks.length?' ('+ks.length+')':'')+'</div>'+
         (ks.length?'<div class="docs">'+ks.map(function(d){return '<div>'+'<button class="doc" style="width:100%" data-act="edit" data-e="supdoc" data-id="'+esc(d.id)+'"><div class="im">'+(d.photo?mediaTag(d.photo):d.link?ico('link',34):ico('image',34))+'</div><div class="tx"><div class="t" style="font-weight:700">'+esc(d.title||kd)+'</div><div class="muted">'+esc(fdate(d.date))+'</div></div></button>'+(d.link?'<a class="btn btn-line" style="margin-top:6px;min-height:38px;font-size:14px;width:100%" href="'+esc(d.link)+'" target="_blank" rel="noopener">'+ico('link',18)+' פתח קישור</a>':'')+'</div>';}).join('')+'</div>':'')+
         '<button class="btn btn-line" style="margin-top:6px;min-height:42px;font-size:15px;width:100%" data-act="add" data-e="supdoc" data-kind="'+kd+'" data-order="'+esc(o.id)+'" data-project="'+esc(p.id)+'"'+(o.supplierId?' data-supplier="'+esc(o.supplierId)+'"':'')+'>'+ico('camera',20)+' הוסף '+(kd==='תיעוד'?'תמונת תיעוד':'תמונת תעודת משלוח')+'</button></div>';}).join('')+'</div>';}).join('')+'</div>':emptyBox('עוד אין הזמנות בפרויקט הזה.');
  }else if(UI.tab==='gantt'){
    h+=schedTabHtml(p);
  }else if(UI.tab==='plans'){
    h+='<div class="sec" style="margin-top:12px"><h2>תוכניות ומסמכים</h2>'+addBtn('plan','הוסף',p.id)+'</div>';
    h+=plans.length?'<div class="stack">'+plans.slice().sort(function(a,b){return b.createdAt-a.createdAt;}).map(function(pl){
      var ty=String(pl.file_type||'').toUpperCase();
      return '<div class="item"><div class="ftype">'+esc(ty||'קובץ')+'</div><button class="main" data-act="edit" data-e="plan" data-id="'+esc(pl.id)+'"><div class="t">'+esc(pl.title)+'</div><div class="muted">'+esc(pl.kind||'תוכנית')+' · '+esc(fdate(String(pl.created_at||'').slice(0,10)))+(pl.client_visible?' · גלוי ללקוח':'')+'</div></button><button class="btn btn-navy" style="min-height:42px;font-size:15px" data-act="openplan" data-id="'+esc(pl.id)+'">פתח</button></div>';}).join('')+'</div>':emptyBox('עוד אין תוכניות ומסמכים. הוסף תוכנית, חוזה, היתר או הצעת מחיר.');
  }else if(UI.tab==='suppliers'){
    h+=projSuppliersHtml(p);
  }else if(UI.tab==='docs'){
    h+='<div class="sec" style="margin-top:12px"><h2>תיעוד</h2><div style="display:flex;gap:8px;align-items:center"><button class="link" data-act="dstopen">תחומים</button>'+addBtn('doc','הוסף',p.id)+'</div></div>';
    h+=docs.length?'<div class="docs">'+docs.slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''));}).map(function(d){
      return '<div><button class="doc" style="width:100%" data-act="edit" data-e="doc" data-id="'+esc(d.id)+'"><div class="im">'+(d.photo?mediaTag(d.photo):d.link?ico('link',34):ico('image',34))+'</div><div class="tx"><div class="t" style="font-weight:700">'+esc(d.title||d.stage||'תיעוד')+'</div><div class="muted">'+(d.stage&&d.stage!==d.title?esc(d.stage)+' · ':'')+(d.substage?esc(d.substage)+' · ':'')+(d.infra?'תשתיות · ':'')+fdate(d.date)+(d.note?' · '+esc(d.note):'')+'</div></div></button>'+(d.link?'<a class="btn btn-line" style="margin-top:6px;min-height:38px;font-size:14px;width:100%" href="'+esc(d.link)+'" target="_blank" rel="noopener">'+ico('link',18)+' פתח קישור</a>':'')+'</div>';}).join('')+'</div>':emptyBox('עוד אין תיעוד. צלם תמונה ראשונה.');
  }else if(UI.tab==='infra'){
    h+=infraLooseHtml(p)+infraStaffHtml(p);
  }else if(UI.tab==='client'){
    h+=clientTabHtml(p);
  }else{
    h+='<div class="sec" style="margin-top:12px"><h2>הודעות עם הלקוח</h2></div>'+msgsHtml(p.id);
  }
  return h+'</main>';
}


/* reports */
function repHead(title,p){
  return '<div class="rhead"><img class="rlogo" src="icons/logo-blue.svg" alt=""><div><div class="rbrand">פדר בניה · לבנות בראש שקט</div><h1>'+esc(title)+'</h1></div></div>'+
   '<div class="rmeta"><b>'+esc(p?p.name:'כל הפרויקטים')+'</b>'+(p&&p.address?' · '+esc(p.address):'')+(p&&p.clientName?'<br>לקוח: '+esc(p.clientName):'')+'<br>תאריך הדוח: '+esc(new Date().toLocaleDateString('he-IL',{day:'numeric',month:'long',year:'numeric'}))+'</div><!--INTRO-->';
}
function daysBetween(a,b){return Math.round((pd(b)-pd(a))/86400000);}
function taskState(t){
  var td=todayStr();
  if(t.status==='הושלם'){
    if(t.due&&t.doneDate){return t.doneDate<=t.due?{txt:'עמד ביעד',cls:'okt'}:{txt:'לא עמד ביעד (איחור '+daysBetween(t.due,t.doneDate)+' ימים)',cls:'badt'};}
    return {txt:'בוצע',cls:'okt'};
  }
  if(t.due)return t.due<td?{txt:'לא עמד ביעד (באיחור '+daysBetween(t.due,td)+' ימים)',cls:'badt'}:{txt:'בתוך היעד',cls:''};
  return {txt:'ללא יעד',cls:''};
}
function areaSummary(tasks){
  var by={};tasks.forEach(function(t){var a=t.area||'כללי';(by[a]=by[a]||{n:0,d:0});by[a].n++;if(t.status==='הושלם')by[a].d++;});
  var ks=Object.keys(by).sort(function(a,b){return by[b].n-by[a].n;});
  if(!ks.length)return '';
  return '<h2>סיכום לפי תחום</h2><p class="rarea-sum">'+ks.map(function(k){return by[k].n+' משימות '+esc(k);}).join(' · ')+'</p><table class="rt"><thead><tr><th>תחום</th><th class="rd">משימות</th><th class="rd">הושלמו</th><th class="rd">פתוחות</th></tr></thead><tbody>'+ks.map(function(k){return '<tr><td>'+esc(k)+'</td><td class="rd">'+by[k].n+'</td><td class="rd">'+by[k].d+'</td><td class="rd">'+(by[k].n-by[k].d)+'</td></tr>';}).join('')+'</tbody></table>';
}
function repTasks(title,list,cls,kind){
  if(!list.length)return '';
  var isDone=kind==='done';
  return '<h2 class="'+cls+'">'+esc(title)+' ('+list.length+')</h2><table class="rt"><thead><tr><th>משימה</th><th class="rd">יעד</th>'+(isDone?'<th class="rd">בוצע ב</th>':'')+'<th class="rd">מצב</th></tr></thead><tbody>'+list.map(function(t){
    var st=taskState(t);
    return '<tr><td>'+esc(t.title)+(t.area&&t.area!=='כללי'?' <span class="rarea">'+esc(t.area)+'</span>':'')+(t.notes?'<div class="rn">'+esc(t.notes)+'</div>':'')+(UI.repPhotos!==false&&tPhotos(t).some(function(x){return !isVid(x)&&!isPdf(x);})?'<span class="rtph">'+tPhotos(t).filter(function(x){return !isVid(x)&&!isPdf(x);}).slice(0,3).map(function(ph){return '<img class="rtimg" src="'+purl(ph)+'" alt="">';}).join('')+'</span>':'')+'</td><td class="rd">'+(t.due?esc(fdate(t.due)):'')+'</td>'+(isDone?'<td class="rd">'+(t.doneDate?esc(fdate(t.doneDate)):'')+'</td>':'')+'<td class="rd st '+st.cls+'">'+esc(st.txt)+'</td></tr>';}).join('')+'</tbody></table>';
}
function repPerson(p){
  var pid=UI.reportPerson||'',openOnly=UI.repOpen!==false;
  var tm=pid&&pid!=='none'?byId('team_members',pid):null;
  var h=repHead('דוח משימות'+(tm?' · '+tm.name:(pid==='none'?' · ללא אחראי':'')),p);
  var base=S.tasks.filter(function(t){
    if(p&&t.projectId!==p.id)return false;
    if(pid==='none'&&tAsg(t).length)return false;
    if(pid&&pid!=='none'&&!hasAsg(t,pid))return false;
    if(openOnly&&t.status==='הושלם')return false;
    return true;});
  var people=pid===''?S.team_members.concat([{id:'none',name:'ללא אחראי'}]):[tm||{id:'none',name:'ללא אחראי'}];
  var any=false;
  people.forEach(function(m){
    var list=sortTasks(base.filter(function(t){return m.id==='none'?!tAsg(t).length:hasAsg(t,m.id);}));
    if(!list.length)return;any=true;
    var open=list.filter(function(t){return t.status!=='הושלם';}).length;
    h+='<h2>'+esc(m.name)+' · '+open+' פתוחות'+(openOnly?'':' מתוך '+list.length)+'</h2><table class="rt"><thead><tr><th>משימה</th>'+(p?'':'<th>פרויקט</th>')+'<th class="rd">יעד</th><th class="rd">מצב</th></tr></thead><tbody>'+list.map(function(t){
      var st=taskState(t);
      return '<tr><td>'+(t.kind==='פגישה'?'(פגישה) ':'')+esc(t.title)+(t.area&&t.area!=='כללי'?' <span class="rarea">'+esc(t.area)+'</span>':'')+(t.notes?'<div class="rn">'+esc(t.notes)+'</div>':'')+(UI.repPhotos!==false&&tPhotos(t).some(function(x){return !isVid(x)&&!isPdf(x);})?'<span class="rtph">'+tPhotos(t).filter(function(x){return !isVid(x)&&!isPdf(x);}).slice(0,3).map(function(ph){return '<img class="rtimg" src="'+purl(ph)+'" alt="">';}).join('')+'</span>':'')+'</td>'+(p?'':'<td>'+esc(pname(t.projectId))+'</td>')+'<td class="rd">'+(t.due?esc(fdate(t.due))+(t.due_time?' '+esc(t.due_time):''):'')+'</td><td class="rd st '+st.cls+'">'+esc(t.status==='ממתין להחלטה'?'ממתין להחלטה':st.txt)+'</td></tr>';}).join('')+'</tbody></table>';
  });
  if(!any)h+='<p>אין משימות להצגה.</p>';
  h+=areaSummary(base);
  return h;
}
/* v69: open tasks report – Hebrew or Arabic, grouped by area / person / project */
var AREA_AR={'כללי':'عام','ריצוף':'بلاط','חשמל':'كهرباء','אינסטלציה':'سباكة','טיח':'قصارة','איטום':'عزل','צבע':'دهان','גבס':'جبس','בנייה':'بناء','הריסה':'هدم','נגרות':'نجارة','אלומיניום':'ألمنيوم','מיזוג':'تكييف','שלד':'هيكل','ניקיון':'تنظيف','פיתוח':'تطوير خارجي','מסגרות':'حدادة','שיש':'رخام','קרמיקה':'سيراميك','חלונות':'شبابيك','דלתות':'أبواب'};
var ST_AR={'לביצוע':'للتنفيذ','בתהליך':'قيد التنفيذ','ממתין להחלטה':'بانتظار قرار'};
function repOpenRows(p){
  return S.tasks.filter(function(t){return t.status!=='הושלם'&&(!p||t.projectId===p.id);});
}
function repOpenTxt(t,ar){
  var pr=byId('projects',t.projectId),names=tAsg(t).map(function(id){var m=byId('team_members',id);return m?(ar&&m.name_ar?m.name_ar:m.name):'';}).filter(Boolean);
  var area=t.area||'כללי',td=todayStr(),late=t.due&&t.due<td;
  return {photos:tPhotos(t).filter(function(x){return !isVid(x)&&!isPdf(x);}),title:(ar&&t.title_ar?t.title_ar:t.title)||'',proj:pr?(ar&&pr.name_ar?pr.name_ar:pr.name):'',who:names.join(', ')||(ar?'بدون مسؤول':'ללא אחראי'),
    area:ar?(AREA_AR[area]||area):area,areaKey:area,due:t.due?String(t.due).slice(0,10).split('-').reverse().join('/'):'',late:late,st:ar?(ST_AR[t.status]||t.status||''):stl(t.status),miss:ar&&!t.title_ar};
}
function repOpen(p){
  var ar=UI.repLang==='ar',g=UI.repGroup||'area',L=ar?{h:'تقرير المهام المفتوحة',t:'المهمة',p:'المشروع',w:'المسؤول',a:'المجال',d:'حتى تاريخ',s:'الحالة',n:'مهام',late:'متأخرة',none:'لا توجد مهام مفتوحة.',all:'كل المشاريع',date:'تاريخ التقرير',total:'المجموع'}
    :{h:'דוח משימות פתוחות',t:'משימה',p:'פרויקט',w:'אחראי',a:'תחום',d:'עד תאריך',s:'מצב',n:'משימות',late:'באיחור',none:'אין משימות פתוחות.',all:'כל הפרויקטים',date:'תאריך הדוח',total:'סה״כ'};
  var rows=repOpenRows(p).sort(function(a,b){return String(a.due||'9999').localeCompare(String(b.due||'9999'));}).map(function(t){return repOpenTxt(t,ar);});
  var lateN=rows.filter(function(r){return r.late;}).length;
  var h='<div class="rhead"><img class="rlogo" src="icons/logo-blue.svg" alt=""><div><div class="rbrand">'+(ar?'فدر للبناء':'פדר בניה · לבנות בראש שקט')+'</div><h1>'+esc(L.h)+'</h1></div></div>'+
    '<div class="rmeta"><b>'+esc(p?(ar&&p.name_ar?p.name_ar:p.name):L.all)+'</b><br>'+esc(L.date)+': '+esc(new Date().toLocaleDateString(ar?'ar':'he-IL',{day:'numeric',month:'numeric',year:'numeric'}))+
    '<br>'+esc(L.total)+': '+rows.length+' '+esc(L.n)+(lateN?' · '+lateN+' '+esc(L.late):'')+'</div>';
  if(!rows.length)return h+'<p>'+esc(L.none)+'</p>';
  var key=g==='person'?'who':g==='project'?'proj':'area',groups={},order=[];
  rows.forEach(function(r){var ks=g==='person'?r.who.split(', '):[r[key]];ks.forEach(function(k){if(!groups[k]){groups[k]=[];order.push(k);}groups[k].push(r);});});
  order.sort(function(a,b){return groups[b].length-groups[a].length;});
  order.forEach(function(k){
    var list=groups[k],ln=list.filter(function(r){return r.late;}).length;
    h+='<h2>'+esc(k)+' · '+list.length+' '+esc(L.n)+(ln?' ('+ln+' '+esc(L.late)+')':'')+'</h2><table class="rt"><thead><tr><th>'+esc(L.t)+'</th>'+(p||g==='project'?'':'<th>'+esc(L.p)+'</th>')+(g==='person'?'':'<th>'+esc(L.w)+'</th>')+(g==='area'?'':'<th>'+esc(L.a)+'</th>')+'<th class="rd">'+esc(L.d)+'</th><th class="rd">'+esc(L.s)+'</th></tr></thead><tbody>'+
      list.map(function(r){return '<tr'+(r.late?' class="rlate"':'')+'><td>'+(r.photos.length&&UI.repPhotos!==false?'<span class="rtph">'+r.photos.slice(0,3).map(function(ph){return '<img class="rtimg rtsm" src="'+purl(ph)+'" alt="">';}).join('')+'</span>':'')+esc(r.title)+'</td>'+(p||g==='project'?'':'<td>'+esc(r.proj)+'</td>')+(g==='person'?'':'<td>'+esc(r.who)+'</td>')+(g==='area'?'':'<td>'+esc(r.area)+'</td>')+'<td class="rd">'+esc(r.due)+(r.late?' ⚠':'')+'</td><td class="rd">'+esc(r.st)+'</td></tr>';}).join('')+'</tbody></table>';
  });
  return h;
}
function repOpenCsv(p){
  var ar=UI.repLang==='ar',head=ar?['المهمة','المشروع','المسؤول','المجال','حتى تاريخ','الحالة','متأخرة']:['משימה','פרויקט','אחראי','תחום','עד תאריך','מצב','באיחור'];
  var rows=repOpenRows(p).map(function(t){var r=repOpenTxt(t,ar);return [r.title,r.proj,r.who,r.area,r.due,r.st,r.late?(ar?'نعم':'כן'):''];});
  var q=function(v){v=String(v==null?'':v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  var csv='\ufeff'+[head].concat(rows).map(function(r){return r.map(q).join(',');}).join('\r\n');
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.download=(ar?'مهام مفتوحة':'משימות פתוחות')+' '+todayStr()+'.csv';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);
}
function repOpenTranslate(p){
  var miss=repOpenRows(p).filter(function(t){return !t.title_ar;});
  if(!miss.length){toast('הכול כבר מתורגם ✓');return;}
  toast('מתרגם '+miss.length+' משימות…');var left=miss.length;
  miss.forEach(function(t){botCall({action:'translate',table:'tasks',id:t.id}).catch(function(){}).then(function(){if(--left===0){loadTable('tasks');toast('התרגום הסתיים ✓');}});});
}
function noteKey(part){return 'feder_rn_'+(UI.reportProject||'all')+'_'+(UI.reportType||'open')+'_'+part;}
function noteGet(part){return lsGet(noteKey(part))||'';}
function metLate(tasks){
  var met=0,late=0;
  tasks.forEach(function(t){if(!t.due)return;var st=taskState(t);if(st.cls==='badt')late++;else if(t.status==='הושלם')met++;});
  return {met:met,late:late};
}
function repField(p){
  var tasks=S.tasks.filter(function(t){return t.projectId===p.id;});
  var done=tasks.filter(function(t){return t.status==='הושלם';}),prog=tasks.filter(function(t){return t.status==='בתהליך';}),todo=tasks.filter(function(t){return t.status==='לביצוע';});
  var pct=tasks.length?Math.round(done.length/tasks.length*100):0;
  var h=repHead('דוח מצב עבודה באתר',p);
  var ml=metLate(tasks);
  h+='<div class="rsum"><div><b>'+pct+'%</b><span>הושלם</span></div><div><b>'+done.length+'</b><span>משימות שבוצעו</span></div><div><b>'+(prog.length+todo.length)+'</b><span>משימות שנותרו</span></div>'+((ml.met||ml.late)?'<div><b>'+ml.met+'</b><span>עמדו ביעד</span></div><div><b>'+ml.late+'</b><span>לא עמדו ביעד</span></div>':'')+'</div><div class="rbar"><i style="width:'+pct+'%"></i></div>';
  h+=repTasks('משימות שבוצעו',done,'ok','done')+repTasks('משימות בתהליך',prog,'warn','open')+repTasks('משימות שנותרו לביצוע',todo,'todo','open');
  if(!tasks.length)h+='<p>עדיין לא הוגדרו משימות בפרויקט.</p>';
  h+=areaSummary(tasks);
  if(UI.repPhotos!==false){
    var docs=S.docs.filter(function(d){return d.projectId===p.id&&d.photo&&!isVid(d.photo);}).sort(function(a,b){return String(a.date||'').localeCompare(String(b.date||''));});
    if(docs.length)h+='<h2>תיעוד מהשטח</h2><div class="rphotos">'+docs.map(function(d){return '<figure><img src="'+purl(d.photo)+'" alt=""><figcaption><b>'+esc(d.title||'')+'</b><br>'+(d.stage?esc(d.stage)+' · ':'')+esc(fdate(d.date))+(d.note?'<br>'+esc(d.note):'')+'</figcaption></figure>';}).join('')+'</div>';
  }
  return h;
}
function repFin(p){
  var ex=S.expenses.filter(function(x){return x.projectId===p.id;}).sort(function(a,b){return String(a.date||'').localeCompare(String(b.date||''));});
  var tot=sum(ex),bud=Number(p.budget)||0,byV={};
  ex.forEach(function(x){byV[x.vendor||'אחר']=(byV[x.vendor||'אחר']||0)+(Number(x.amount)||0);});
  var h=repHead('דוח הוצאות',p);
  h+='<div class="rsum">'+(bud?'<div><b>'+money(bud)+'</b><span>תקציב</span></div>':'')+'<div><b>'+money(tot)+'</b><span>הוצאות עד כה</span></div>'+(bud?'<div><b>'+money(bud-tot)+'</b><span>יתרה</span></div>':'')+'<div><b>'+ex.length+'</b><span>תנועות</span></div></div>';
  h+='<h2>פירוט הוצאות</h2>'+(ex.length?'<table class="rt"><thead><tr><th>תאריך</th><th>ספק</th><th>פירוט</th><th>תשלום</th><th class="rd">סכום</th></tr></thead><tbody>'+ex.map(function(x){return '<tr><td>'+esc(fdate(x.date))+'</td><td>'+esc(x.vendor||'')+'</td><td>'+esc(x.note||'')+'</td><td>'+esc(x.pay||'')+'</td><td class="rd">'+money(x.amount)+'</td></tr>';}).join('')+'<tr class="rtot"><td colspan="4">סה״כ</td><td class="rd">'+money(tot)+'</td></tr></tbody></table>':'<p>אין הוצאות בפרויקט.</p>');
  var vs=Object.keys(byV).sort(function(a,b){return byV[b]-byV[a];});
  if(vs.length>1)h+='<h2>סיכום לפי ספק</h2><table class="rt"><tbody>'+vs.map(function(v){return '<tr><td>'+esc(v)+'</td><td class="rd">'+money(byV[v])+'</td></tr>';}).join('')+'</tbody></table>';
  return h;
}
function repAllField(){
  var ps=sortedProjects();
  var h=repHead('דוח מצב עבודה כללי',null);
  var T=S.tasks,done=T.filter(function(t){return t.status==='הושלם';}).length,pct=T.length?Math.round(done/T.length*100):0;
  h+='<div class="rsum"><div><b>'+ps.length+'</b><span>פרויקטים</span></div><div><b>'+pct+'%</b><span>הושלם</span></div><div><b>'+done+'</b><span>בוצע</span></div><div><b>'+(T.length-done)+'</b><span>נותר</span></div></div>';
  h+='<h2>סיכום לפי פרויקט</h2><table class="rt"><thead><tr><th>פרויקט</th><th>סטטוס</th><th class="rd">הושלם</th><th class="rd">בוצע / נותר</th></tr></thead><tbody>'+ps.map(function(p){
    var t=S.tasks.filter(function(x){return x.projectId===p.id;}),d=t.filter(function(x){return x.status==='הושלם';}).length;
    return '<tr><td>'+esc(p.name)+'</td><td>'+esc(pstl(p.status))+'</td><td class="rd">'+(t.length?Math.round(d/t.length*100):0)+'%</td><td class="rd">'+d+' / '+(t.length-d)+'</td></tr>';}).join('')+'</tbody></table>';
  ps.forEach(function(p){
    var open=S.tasks.filter(function(t){return t.projectId===p.id&&t.status!=='הושלם';});
    if(open.length)h+=repTasks(p.name+' · משימות שנותרו',sortTasks(open),'todo','open');
  });
  h+=areaSummary(S.tasks);
  return h;
}
function repAllFin(){
  var ps=sortedProjects(),tot=sum(S.expenses),mk=todayStr().slice(0,7),month=sum(S.expenses.filter(function(x){return String(x.date||'').slice(0,7)===mk;})),byV={};
  S.expenses.forEach(function(x){byV[x.vendor||'אחר']=(byV[x.vendor||'אחר']||0)+(Number(x.amount)||0);});
  var h=repHead('דוח הוצאות כללי',null);
  h+='<div class="rsum"><div><b>'+money(tot)+'</b><span>סה״כ הוצאות</span></div><div><b>'+money(month)+'</b><span>החודש</span></div><div><b>'+S.expenses.length+'</b><span>תנועות</span></div></div>';
  h+='<h2>לפי פרויקט</h2><table class="rt"><thead><tr><th>פרויקט</th><th class="rd">תקציב</th><th class="rd">הוצאות</th><th class="rd">יתרה</th></tr></thead><tbody>'+ps.map(function(p){
    var sp=sum(S.expenses.filter(function(x){return x.projectId===p.id;})),b=Number(p.budget)||0;
    return '<tr><td>'+esc(p.name)+'</td><td class="rd">'+(b?money(b):'-')+'</td><td class="rd">'+money(sp)+'</td><td class="rd">'+(b?money(b-sp):'-')+'</td></tr>';}).join('')+(function(){var g=sum(S.expenses.filter(function(x){return !x.projectId;}));return g?'<tr><td>הוצאות כלליות (בלי פרויקט)</td><td class="rd">-</td><td class="rd">'+money(g)+'</td><td class="rd">-</td></tr>':'';})()+'<tr class="rtot"><td>סה״כ</td><td class="rd"></td><td class="rd">'+money(tot)+'</td><td class="rd"></td></tr></tbody></table>';
  var vs=Object.keys(byV).sort(function(a,b){return byV[b]-byV[a];}).slice(0,15);
  if(vs.length)h+='<h2>ספקים מובילים</h2><table class="rt"><tbody>'+vs.map(function(v){return '<tr><td>'+esc(v)+'</td><td class="rd">'+money(byV[v])+'</td></tr>';}).join('')+'</tbody></table>';
  return h;
}
function noteWrap(body){
  var i=noteGet('intro'),o=noteGet('outro');
  var intro='<div class="rnote" data-rnshow="intro"'+(i?'':' style="display:none"')+'>'+esc(i)+'</div>';
  var outro='<h2 data-rnh="outro"'+(o?'':' style="display:none"')+'>סיכום והערות</h2><div class="rnote" data-rnshow="outro"'+(o?'':' style="display:none"')+'>'+esc(o)+'</div>';
  return body.replace('<!--INTRO-->',intro)+outro;
}
function vReport(){
  var p=UI.reportProject?byId('projects',UI.reportProject):null;
  var type=UI.reportType||'open';
  var h=bandHtml('דוחות',p?p.name:'כל הפרויקטים',{back:p?'חזרה לפרויקט':'חזרה'});
  h+='<main class="wrap" style="'+PULL+'"><div class="card noprint"><div class="fld"><span class="flab">שפת הדוח</span><div class="seg" role="group" aria-label="שפת הדוח"><button type="button" data-act="replang" data-v="he" aria-pressed="'+(UI.repLang!=='ar')+'">עברית</button><button type="button" data-act="replang" data-v="ar" aria-pressed="'+(UI.repLang==='ar')+'">العربية · ערבית</button></div></div><div class="fld"><label for="rproj" class="sr">פרויקט</label><select id="rproj" data-sel="reportProject"><option value="">כל הפרויקטים</option>'+sortedProjects().map(function(q){return '<option value="'+esc(q.id)+'"'+(UI.reportProject===q.id?' selected':'')+'>'+esc(q.name)+'</option>';}).join('')+'</select></div><div class="filters" style="padding-top:0">'+
    '<button class="fchip" data-act="rtype" data-v="open" aria-pressed="'+(type==='open')+'">משימות פתוחות</button><button class="fchip" data-act="rtype" data-v="field" aria-pressed="'+(type==='field')+'">מצב באתר</button><button class="fchip" data-act="rtype" data-v="tasks" aria-pressed="'+(type==='tasks')+'">משימות לפי אדם</button><button class="fchip" data-act="rtype" data-v="sched" aria-pressed="'+(type==='sched')+'">לוח זמנים</button><button class="fchip" data-act="rtype" data-v="fin" aria-pressed="'+(type==='fin')+'">דוח קבלות והוצאות</button></div>'+
    (type==='tasks'?'<div class="fld"><label for="rper">אדם</label><select id="rper" data-sel="reportPerson"><option value="">כולם</option>'+S.team_members.map(function(m){return '<option value="'+esc(m.id)+'"'+(UI.reportPerson===m.id?' selected':'')+'>'+esc(m.name)+'</option>';}).join('')+'<option value="none"'+(UI.reportPerson==='none'?' selected':'')+'>ללא אחראי</option></select></div><label class="chk"><input type="checkbox" data-ro="1"'+(UI.repOpen!==false?' checked':'')+'> רק משימות פתוחות</label>':'')+
    (type==='open'?
      '<div class="fld"><span class="flab">לסדר לפי</span><div class="seg" role="group" aria-label="לסדר לפי"><button type="button" data-act="repgroup" data-v="area" aria-pressed="'+((UI.repGroup||'area')==='area')+'">תחום</button><button type="button" data-act="repgroup" data-v="person" aria-pressed="'+(UI.repGroup==='person')+'">אחראי</button><button type="button" data-act="repgroup" data-v="project" aria-pressed="'+(UI.repGroup==='project')+'">פרויקט</button></div></div>'+
      (UI.repLang==='ar'&&repOpenRows(p).some(function(t){return !t.title_ar;})?'<div class="muted" style="margin:4px 0">חלק מהמשימות עוד בלי תרגום לערבית ויופיעו בעברית. <button class="link" data-act="reptr">תרגם עכשיו</button></div>':'')+
      '<label class="chk"><input type="checkbox" data-rp="1"'+(UI.repPhotos!==false?' checked':'')+'> תמונות קטנות ליד המשימות</label>'+      '<button class="btn btn-line" style="width:100%;margin-top:4px" data-act="repcsv">'+ico('report',20)+'הורד לאקסל</button>':'')+
    ((type==='field'&&p)||type==='tasks'?'<label class="chk"><input type="checkbox" data-rp="1"'+(UI.repPhotos!==false?' checked':'')+'> לכלול תמונות מהשטח</label>':'')+
    '<div class="fld" style="margin-top:6px"><label for="rn_intro">הערות כלליות (בראש הדוח)</label><textarea id="rn_intro" data-rn="intro" placeholder="למשל: סיכום תקופה, עדכון ללקוח...">'+esc(noteGet('intro'))+'</textarea></div>'+
    '<div class="fld"><label for="rn_outro">סיכום והמלצות (בסוף הדוח)</label><textarea id="rn_outro" data-rn="outro" placeholder="הצעדים הבאים, הערות...">'+esc(noteGet('outro'))+'</textarea></div>'+
    '<button class="btn btn-accent" style="width:100%;margin-top:6px" data-act="print">שמור כ-PDF / שתף</button>'+
    '<div class="muted" style="margin-top:8px">בחלון שייפתח בחר <b>שמירה כ-PDF</b> (Save as PDF) ואז שמור או שתף ללקוח.</div></div>'+
    '<div class="rep'+(type==='sched'?' sched':'')+'"'+(type==='open'&&UI.repLang==='ar'?' lang="ar"':'')+'>'+noteWrap(type==='open'?repOpen(p):type==='sched'?schedReport(p):type==='tasks'?repPerson(p):type==='fin'?(p?repFin(p):repAllFin()):(p?repField(p):repAllField()))+'</div></main>';
  return h;
}

/* calendar */
function evSort(a,b){return String(a.startTime||'').localeCompare(String(b.startTime||''));}
function evRow(e){
  var t=e.startTime?e.startTime+(e.endTime?'–'+e.endTime:''):'כל היום';
  return '<div class="item"><div class="evtime ltr">'+esc(t)+'</div><button class="main" data-act="edit" data-e="event" data-id="'+esc(e.id)+'"><div class="t">'+esc(e.title)+'</div><div class="muted">'+(e.projectId?esc(pname(e.projectId))+(e.location?' · ':''):'')+esc(e.location||'')+(e.google?' · יומן גוגל':'')+'</div></button></div>';
}
function vCalendar(){
  var now=new Date();
  var m=UI.calMonth||(UI.calMonth=new Date(now.getFullYear(),now.getMonth(),1));
  var sel=UI.calSel||(UI.calSel=todayStr());
  var title=m.toLocaleDateString('he-IL',{month:'long',year:'numeric'});
  var y=m.getFullYear(),mo=m.getMonth(),lead=m.getDay(),days=new Date(y,mo+1,0).getDate(),today=todayStr();
  var evBy={},tkBy={};
  allEvents().forEach(function(e){(evBy[e.date]=evBy[e.date]||[]).push(e);});
  S.tasks.forEach(function(t){if(t.due&&t.status!=='הושלם')(tkBy[t.due]=tkBy[t.due]||[]).push(t);});
  var h=bandHtml('יומן',null,{right:'<button class="btn btn-accent" data-act="add" data-e="event">'+ico('plus',20)+'אירוע</button>'});
  h+='<main class="wrap" style="'+PULL+'">';
  if(G.err)h+='<div class="demo" style="margin:0 0 10px;background:var(--warn-bg);color:var(--warn-ink)"><span>'+esc(G.err)+'</span></div>';
  if(!gReady())h+='<div class="card" style="margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:10px"><span>'+(gWasConnected()?'החיבור ליומן גוגל פג.':'רוצה לראות כאן גם את יומן גוגל?')+'</span><button class="btn btn-navy" style="min-height:42px;font-size:15px" data-act="gconnect">'+(gWasConnected()?'חבר מחדש':'חבר יומן גוגל')+'</button></div>';
  else h+='<div class="muted" style="margin-bottom:8px;display:flex;justify-content:space-between"><span>מחובר ליומן גוגל'+(G.loading?' · טוען…':'')+'</span><button class="link" data-act="gdisc">נתק</button></div>';
  h+='<div class="card">';
  h+='<div class="calhead"><button class="calnav" data-act="cmonth" data-v="-1" aria-label="חודש קודם">'+ico('back',22)+'</button><div class="caltitle">'+esc(title)+'</div><button class="calnav" data-act="cmonth" data-v="1" aria-label="חודש הבא" style="transform:scaleX(-1)">'+ico('back',22)+'</button></div>';
  h+='<div class="cal">'+['א','ב','ג','ד','ה','ו','ש'].map(function(d){return '<div class="cdn">'+d+'</div>';}).join('');
  for(var i=0;i<lead;i++)h+='<div></div>';
  for(var d=1;d<=days;d++){
    var ds=y+'-'+String(mo+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
    var dots=(evBy[ds]?'<i class="d1"></i>':'')+(tkBy[ds]?'<i class="d2"></i>':'');
    h+='<button class="cd'+(ds===today?' today':'')+(ds===sel?' sel':'')+'" data-act="cday" data-v="'+ds+'" aria-label="'+d+'">'+d+'<span class="dots">'+dots+'</span></button>';
  }
  h+='</div><div class="muted" style="margin-top:8px;display:flex;gap:14px"><span><i class="d1 lg"></i> אירוע</span><span><i class="d2 lg"></i> משימה</span><button class="link" style="margin-inline-start:auto" data-act="ctoday">היום</button></div></div>';
  var evs=(evBy[sel]||[]).slice().sort(evSort),tks=tkBy[sel]||[];
  h+='<div class="sec"><h2>'+esc(fdate(sel))+'</h2>'+addBtn('event','אירוע')+'</div>';
  if(evs.length||tks.length){h+='<div class="stack">'+evs.map(evRow).join('')+tks.map(taskRow.bind(null,true,true)).join('')+'</div>';}
  else h+=emptyBox('אין אירועים או משימות ליום הזה.');
  return h+'</main>';
}

/* users (admin) */
var ROLES=[['pending','ממתין לאישור'],['admin','מנהל'],['team','צוות'],['architect','אדריכלית / מעצבת'],['ceo','מנכ״ל (דשבורד + הכול)'],['accountant','רואה חשבון'],['client','לקוח'],['worker','מנהל עבודה (רק הפרויקטים ששויכו אליו)']];
function vUsers(){
  var h=bandHtml('משתמשים והרשאות',null,{back:'חזרה'});
  h+='<main class="wrap" style="'+PULL+'">';
  if(canUsers()&&S.team_members.length){
    var staffU=S.profiles.filter(function(u){return u.role==='admin'||u.role==='team'||u.role==='ceo'||u.role==='worker';});
    h+='<div class="card" style="margin-bottom:12px"><b>צוות העבודה</b><div class="muted" style="margin:4px 0 8px">חבר כל אחד מהצוות למשתמש שלו כדי שיקבל התראות על משימות שמשויכות אליו.</div>'+
      S.team_members.map(function(m){return '<div class="fld" style="margin:8px 0 0"><label for="tm_'+esc(m.id)+'">'+esc(m.name)+(m.title?' · '+esc(m.title):'')+'</label><select id="tm_'+esc(m.id)+'" data-tm="'+esc(m.id)+'"><option value="">לא מחובר</option>'+staffU.map(function(u){return '<option value="'+esc(u.id)+'"'+(m.user_id===u.id?' selected':'')+'>'+esc(u.name||u.email||'')+'</option>';}).join('')+'</select><input class="ltr" type="tel" inputmode="tel" data-tmph="'+esc(m.id)+'" value="'+esc(m.phone||'')+'" placeholder="טלפון לוואטסאפ (05...)" aria-label="טלפון של '+esc(m.name)+'" style="margin-top:6px"><input class="ltr" type="email" data-tmem="'+esc(m.id)+'" value="'+esc(m.email||'')+'" placeholder="ג׳ימייל (להזמנות ביומן גוגל)" aria-label="ג׳ימייל של '+esc(m.name)+'" style="margin-top:6px"></div>';}).join('')+'</div>';
  }
  if(isAdmin())h+='<div class="card" style="margin-bottom:12px"><b>בדיקת הודעות וואטסאפ</b><div class="muted" style="margin:4px 0 8px">שולח עכשיו לכל הצוות את ההודעה, בלי לחכות לשעה הקבועה (7:00 / 17:00).</div><div class="grid2"><button class="btn btn-line" data-act="crontest" data-v="morning">שלח בוקר טוב עכשיו</button><button class="btn btn-line" data-act="crontest" data-v="evening">שלח סיכום יום עכשיו</button><button class="btn btn-line" style="grid-column:1/-1" data-act="crontest" data-v="weekly">שלח דוח שבועי עכשיו</button><button class="btn btn-line" style="grid-column:1/-1" data-act="crontest" data-v="rain">שלח התראת גשם עכשיו (אם צפוי)</button></div></div>';
  if(isAdmin())h+='<div class="card" style="margin-bottom:12px"><b>תרגום לערבית</b><div class="muted" style="margin:4px 0 8px">פרויקטים ומשימות מתורגמים לערבית אוטומטית בכל שמירה. כפתור זה מתרגם את מה שכבר קיים.</div><button class="btn btn-accent" data-act="trall">תרגם הכול לערבית</button></div>';
  h+='<div class="card muted" style="margin-bottom:12px">מי שנרשם ממתין עד שתבחר לו תפקיד. צוות רואה ועורך הכול. רואה חשבון רואה הוצאות בלבד. לקוח רואה רק את האזור האישי של הפרויקטים ששייכת לו. אדריכלית רואה רק את התוכניות, המסמכים והמשימות שלה בפרויקטים ששייכת לה.</div><div class="stack">';
  S.profiles.slice().sort(function(a,b){return (a.role==='pending'?0:1)-(b.role==='pending'?0:1);}).forEach(function(u){
    var me=u.id===AUTH.uid,lockU=u.role==='admin'&&!me;
    h+='<div class="card"><div class="name">'+esc(u.name||u.email||'')+(me?' (אני)':'')+'</div><div class="muted ltr">'+esc(u.email||'')+'</div>'+
     '<div class="fld" style="margin:10px 0 0"><label class="sr" for="r_'+esc(u.id)+'">תפקיד</label><select id="r_'+esc(u.id)+'" data-role="'+esc(u.id)+'"'+(me||lockU?' disabled':'')+'>'+ROLES.filter(function(r){return r[0]!=='admin'||isAdmin()||u.role==='admin';}).map(function(r){return '<option value="'+r[0]+'"'+(u.role===r[0]?' selected':'')+'>'+r[1]+'</option>';}).join('')+'</select></div>'+(lockU?'<div class="muted" style="margin-top:6px">המנהל הראשי. רק הוא יכול לשנות את עצמו.</div>':'')+(me||lockU||!canUsers()?'':'<div style="margin-top:10px"><button class="btn btn-danger" data-act="deluser" data-id="'+esc(u.id)+'">מחק משתמש</button></div>');
    if(isAdmin()&&!me&&(u.role==='team'||u.role==='ceo'))h+='<label class="chk" style="margin-top:10px"><input type="checkbox" data-partner="'+esc(u.id)+'"'+(u.partner?' checked':'')+'> שותף: רואה \u201cנושאים\u201d ומנהל משתמשים</label>';
    if(u.role==='client'||u.role==='architect'){
      h+='<div style="margin-top:10px"><b style="font-size:15px">'+(u.role==='architect'?'פרויקטים של האדריכלית:':'פרויקטים של הלקוח:')+'</b>'+(S.projects.length?S.projects.map(function(p){
        var on=S.client_projects.some(function(c){return c.user_id===u.id&&c.projectId===p.id;});
        return '<label class="chk"><input type="checkbox" data-cp="'+esc(u.id)+'|'+esc(p.id)+'"'+(on?' checked':'')+'> '+esc(p.name)+'</label>';}).join(''):' אין פרויקטים')+'</div>';
    }
    if(u.role==='worker'&&canUsers())h+='<div class="fld" style="margin:10px 0 0"><label for="ul_'+esc(u.id)+'">שפת האפליקציה וההתראות</label><select id="ul_'+esc(u.id)+'" data-ulang="'+esc(u.id)+'"><option value="he"'+(u.lang!=='ar'?' selected':'')+'>עברית</option><option value="ar"'+(u.lang==='ar'?' selected':'')+'>ערבית</option></select></div>';
    if(u.role==='worker'&&canUsers()){
      h+='<div style="margin-top:10px"><b style="font-size:15px">פרויקטים שעובד השטח רואה:</b><div class="muted" style="margin:2px 0 4px">הוא רואה רק משימות שמשויכות אליו, בפרויקטים שסימנת כאן.</div>'+(S.projects.length?S.projects.map(function(p){
        var on=S.worker_access.some(function(c){return c.user_id===u.id&&c.projectId===p.id;});
        return '<label class="chk"><input type="checkbox" data-wa="'+esc(u.id)+'|'+esc(p.id)+'"'+(on?' checked':'')+'> '+esc(p.name)+'</label>';}).join(''):' אין פרויקטים')+'</div>';
    }
    h+='</div>';
  });
  return h+'</div></main>';
}

/* accountant (expenses only) */
function expRowRO(x){
  return '<div class="item">'+(x.photo?'<button class="thumb" data-act="photo" data-id="'+esc(x.photo)+'" aria-label="הצג קבלה">'+(isPdf(x.photo)?'<span class="pdft">PDF</span>':'<img loading="lazy" decoding="async" class="thumb" src="'+purl(x.photo)+'" alt="">')+'</button>':'')+
   '<div class="main"><div class="t">'+esc(x.vendor)+'</div><div class="muted">'+esc(pname(x.projectId))+' · '+fdate(x.date)+(x.pay?' · '+esc(x.pay):'')+(x.note?' · '+esc(x.note):'')+'</div></div><div class="amt">'+money(x.amount)+'</div></div>';
}
var WK={tasks:[],projects:[],stages:[],ok:false,showDone:false,mine:false,proj:'',he:false};
var WK_HE={"اكتب ما اكتمل، ما توقف، وما العمل الأسبوع القادم": "כתוב מה הושלם, מה נתקע, ומה העבודה בשבוע הבא", "يلزم توثيق البنية التحتية قبل الإغلاق": "צריך תיעוד תשתיות לפני סגירה", "فعّل الإشعارات لتصلك المهام الجديدة": "הפעל התראות כדי לקבל משימות חדשות", "المهمة غير موجودة (ربما حُذفت)": "המשימה לא נמצאה (אולי נמחקה)", "تعذّر التحميل، حاول مرة أخرى": "הטעינה נכשלה, נסה שוב", "لم يتم الحفظ. حاول مرة أخرى": "לא נשמר. נסה שוב", "موشي يعتمد التحديث نهائياً": "מוישי מאשר את העדכון", "لم يُرسل. حاول مرة أخرى.": "לא נשלח. נסה שוב.", "لا توجد مهام مفتوحة": "אין משימות פתוחות", "المخططات والمستندات": "תוכניות ומסמכים", "عرض المهام المنجزة": "הצג משימות שבוצעו", "اكتب التحديث أولاً": "כתוב קודם את העדכון", "المهندسة المعمارية": "האדריכלית", "تمت إضافة المهمة": "המשימה נוספה", "تفعيل الإشعارات": "הפעל התראות", "إرسال إلى موشي": "שלח למוישי", "الأسبوع القادم": "השבוע הבא", "أُرسل إلى موشي": "נשלח למוישי", "إخفاء المنجزة": "הסתר משימות שבוצעו", "رسائل المشروع": "הודעות בפרויקט", "لا يوجد مشروع": "אין פרויקט", "تحديث أسبوعي": "עדכון שבועי", "تسجيل الخروج": "התנתקות", "جارٍ التحميل": "טוען", "فيدر للبناء": "פדר בניה", "كل المشاريع": "כל הפרויקטים", "مراحل العمل": "שלבי העבודה", "مهام مفتوحة": "משימות פתוחות", "وافق الزبون": "הלקוח אישר", "تم الإنجاز": "בוצע", "مهمة جديدة": "משימה חדשה", "مدير العمل": "מנהל העבודה", "رفض الزبون": "הלקוח דחה", "الإشعارات": "התראות", "توقف بسبب": "נתקע בגלל", "قيد العمل": "בעבודה", "كل المهام": "כל המשימות", "حتى تاريخ": "עד תאריך", "التغييرات": "שינויים", "لم تبدأ": "לא התחיל", "التوثيق": "תיעוד", "المشروع": "פרויקט", "اجتماع": "פגישה", "اكتملت": "הושלמה", "متأخرة": "באיחור", "المهمة": "המשימה", "الزبون": "הלקוח", "الطاقم": "הצוות", "أهلاً": "שלום", "إرجاع": "החזר", "اكتمل": "הושלם", "مهامي": "המשימות שלי", "إضافة": "הוסף", "رابط": "קישור", "مخطط": "תוכנית", "فتح": "פתח", "رد": "תשובה", "إيصال / مصروف": "קבלה / הוצאה", "يصل إلى المكتب فقط. لا تظهر هنا مصاريف أخرى.": "נשלח למשרד בלבד. הוצאות אחרות לא מוצגות כאן.", "تصوير الإيصال": "צלם קבלה", "من المعرض": "מהגלריה", "المورّد / المحل": "ספק / חנות", "المبلغ (₪)": "סכום (₪)", "ملاحظة": "הערה", "إرسال الإيصال": "שלח קבלה", "صوّر الإيصال أو اكتب المبلغ": "צלם את הקבלה או כתוב סכום", "جارٍ الإرسال…": "שולח…", "تم إرسال الإيصال ✓": "הקבלה נשלחה ✓", "لم يتم الإرسال. حاول مرة أخرى.": "לא נשלח. נסה שוב."};
function wa(ar,he){return WK.he?(he||ar||''):(ar||he||'');}
function wkTr(h){if(!WK.he)return h;var ks=Object.keys(WK_HE).sort(function(a,b){return b.length-a.length;});ks.forEach(function(k){h=h.split(k).join(WK_HE[k]);});return h.replace(/lang="ar"/g,'lang="he"');}

async function loadWorker(){
  var r=await sb.rpc('worker_tasks'),r2=await sb.rpc('worker_projects'),r3=await sb.rpc('worker_stages');
  if(!r.error&&!r2.error){WK.tasks=r.data||[];WK.projects=r2.data||[];WK.stages=r3.error?[]:(r3.data||[]);WK.ok=true;WK.err=false;}else{WK.err=true;}
  render();loadWorkerExtra();
  try{
    var need=[];WK.tasks.forEach(function(t){if(t.photo&&!PHOTO[t.photo]&&need.indexOf(t.photo)<0)need.push(t.photo);});
    if(need.length){var sr=await sb.storage.from('photos').createSignedUrls(need,21600);if(sr.data){sr.data.forEach(function(d){if(d.signedUrl&&d.path)PHOTO[d.path]=d.signedUrl;});render();}}
  }catch(e){}
}
function vWorker(){
  var h='<header class="band"><div class="wrap"><div class="top"><div style="min-width:0"><div class="sub">فيدر للبناء</div><h1>أهلاً'+(AUTH.name?' '+esc(AUTH.name):'')+'</h1></div><img class="logo" src="'+LOGO+'" alt=""></div></div></header><main class="wrap" dir="rtl" lang="ar">';
  if(!WK.ok){return wkTr(h+'<div class="pull">'+emptyBox(WK.err?'تعذّر التحميل، حاول مرة أخرى.':'جارٍ التحميل…')+'</div></main>');}
  var all=WK.tasks.filter(function(t){return (!WK.mine||t.mine)&&(!WK.proj||t.project_id===WK.proj);});
  var open=all.filter(function(t){return t.status!=='הושלם';}),done=all.filter(function(t){return t.status==='הושלם';});
  var today=todayStr();
  function fd(d){return d.split('-').reverse().join('/');}
  function row(t){
    var d=t.status==='הושלם';
    var tm=t.due_time?' · '+esc(t.due_time):'';
    var due=t.due?(!d&&t.due<today?chip('warn','متأخرة · '+fd(t.due)+tm):'<span class="muted">'+fd(t.due)+tm+'</span>'):'';
    var th=t.photo&&PHOTO[t.photo]?'<a class="tthumb" style="float:none;margin:0" href="'+esc(PHOTO[t.photo])+'" target="_blank" rel="noopener">'+mediaTag(t.photo)+'</a>':'';
    return '<div class="item"><button class="tick '+(d?'d':'')+'" data-act="wtoggle" data-id="'+esc(t.id)+'" aria-label="'+(d?'إرجاع':'تم الإنجاز')+'">'+(d?ico('check',20):'')+'</button><div class="main"><div class="t"'+(d?' style="text-decoration:line-through;opacity:.7"':'')+'>'+(t.kind==='פגישה'?ico('cal',16)+' اجتماع: ':'')+esc(wa(t.title_ar,t.title))+'</div>'+(!WK.he&&t.title_ar&&t.title_ar!==t.title?'<div class="he" dir="rtl" lang="he">'+esc(t.title)+'</div>':'')+((wa(t.notes_ar,t.notes))?'<div class="muted">'+esc(wa(t.notes_ar,t.notes))+'</div>':'')+(!WK.he&&t.notes_ar&&t.notes&&t.notes_ar!==t.notes?'<div class="he" dir="rtl" lang="he" style="font-weight:400">'+esc(t.notes)+'</div>':'')+(due?'<div>'+due+'</div>':'')+'</div>'+th+(t.assignee_name?chip('info',t.assignee_name):'')+'</div>';
  }
  h+='<div class="card pull stat"><div class="k">مهام مفتوحة</div><div class="v">'+open.length+'</div></div>';
  var wstages=(WK.stages||[]).filter(function(r){return !WK.proj||r.project_id===WK.proj;});
  if(wstages.length)h+='<div class="sec"><h2>مراحل العمل</h2></div><div class="stack">'+wstages.map(function(r){return '<div class="item"><div class="main"><div class="t">'+esc(wa(r.title_ar,r.title))+'</div><div class="muted">'+esc(wa(r.project_name_ar,r.project_name)||'')+' · '+Math.round(Number(r.pct)||0)+'%'+(r.requires_infrastructure_doc?' · يلزم توثيق البنية التحتية قبل الإغلاق':'')+'</div></div>'+chip(Number(r.pct)>=100?'ok':'neutral',Number(r.pct)>=100?'اكتملت':Number(r.pct)>0?'قيد العمل':'لم تبدأ')+'</div>';}).join('')+'</div>';
  h+='<div class="card" style="margin-top:12px"><b>تحديث أسبوعي</b><div class="muted" style="margin:4px 0 8px">اكتب ما اكتمل، ما توقف، وما العمل الأسبوع القادم. موشي يعتمد التحديث نهائياً.</div><div class="fld" style="margin:0"><label class="sr" for="wweekly">تحديث أسبوعي</label><textarea id="wweekly" rows="3" placeholder="اكتمل... / توقف بسبب... / الأسبوع القادم..."></textarea></div><button class="btn btn-accent" style="width:100%;margin-top:8px" data-act="wweekly">إرسال إلى موشي</button></div>';
  if(!pushOn()&&pushSupported())h+='<div class="card" style="margin-top:12px"><b>الإشعارات</b><div class="muted" style="margin:4px 0 8px">فعّل الإشعارات لتصلك المهام الجديدة.</div><button class="btn btn-accent" data-act="pushon">تفعيل الإشعارات</button><div class="muted" id="pushst" style="margin-top:6px"></div></div>';
  h+=''
  h+='<div class="filters" style="margin-top:8px"><button class="fchip" data-act="wmine" data-v="0" aria-pressed="'+(!WK.mine)+'">كل المهام</button><button class="fchip" data-act="wmine" data-v="1" aria-pressed="'+(!!WK.mine)+'">مهامي</button></div>';
  h+='<div class="filters" style="margin-top:4px"><button class="fchip" data-act="wproj" data-id="" aria-pressed="'+(!WK.proj)+'">كل المشاريع</button>'+WK.projects.map(function(p){return '<button class="fchip" data-act="wproj" data-id="'+esc(p.id)+'" aria-pressed="'+(WK.proj===p.id)+'">'+esc(wa(p.name_ar,p.name))+(!WK.he&&p.name_ar&&p.name&&p.name_ar!==p.name?' · '+esc(p.name):'')+'</button>';}).join('')+'</div>';
  var list=WK.projects.filter(function(p){return !WK.proj||p.id===WK.proj;}),any=false;
  list.forEach(function(p){
    var ts=open.filter(function(t){return t.project_id===p.id;}).sort(function(a,b){return String(a.due||'9999').localeCompare(String(b.due||'9999'));});
    if(!ts.length)return;any=true;
    h+='<div class="sec"><h2>'+esc(wa(p.name_ar,p.name))+(!WK.he&&p.name_ar&&p.name&&p.name_ar!==p.name?' <span class="he" dir="rtl" lang="he" style="font-size:15px">· '+esc(p.name)+'</span>':'')+'</h2></div>'+(p.address?'<div class="muted" style="margin:-6px 0 8px">'+esc(wa(p.address_ar,p.address))+(!WK.he&&p.address_ar&&p.address&&p.address_ar!==p.address?' · <span class="he" dir="rtl" lang="he">'+esc(p.address)+'</span>':'')+'</div>':'')+'<div class="stack">'+ts.map(row).join('')+'</div>';
  });
  if(!any)h+=emptyBox('لا توجد مهام مفتوحة 👍');
  h+=workerExtraHtml();
  if(done.length){
    h+='<div style="text-align:center;margin:18px 0 6px"><button class="link" data-act="wshowdone">'+(WK.showDone?'إخفاء المنجزة':'عرض المهام المنجزة ('+done.length+')')+'</button></div>';
    if(WK.showDone)h+='<div class="stack">'+done.map(row).join('')+'</div>';
  }
  return wkTr(h+'<div style="text-align:center;margin:26px 0 8px"><button class="link" data-act="logout">تسجيل الخروج</button></div><div class="muted" style="text-align:center;font-size:12px">'+(APP_VER?'v'+APP_VER:'')+'</div></main>');
}

/* client (restricted) view */

function vLogin(){
  return '<div class="login"><img class="logo" src="'+LOGO_LIGHT+'" alt="פדר"><h1>פדר בניה</h1><p class="muted" style="margin:0 0 20px">לבנות בראש שקט</p>'+
   (AUTH.ok?'<div class="okmsg">'+esc(AUTH.ok)+'</div>':'')+
   '<form id="lf"><div class="fld"><label for="l_name">שם (להרשמה בלבד)</label><input id="l_name" autocomplete="name"></div>'+
   '<div class="fld"><label for="l_mail">אימייל</label><input id="l_mail" type="email" autocomplete="email" inputmode="email" class="ltr"></div>'+
   '<div class="fld"><label for="l_pass">סיסמה</label><input id="l_pass" type="password" autocomplete="current-password" class="ltr"></div>'+
   '<p class="ferr" role="alert">'+esc(AUTH.msg)+'</p>'+
   '<button class="btn btn-accent" type="submit" data-act="login">כניסה</button>'+
   '<button class="btn btn-line" type="button" data-act="signup">פתיחת משתמש חדש</button></form></div>';
}
function vPending(){
  return '<div class="login"><img class="logo" src="'+LOGO_LIGHT+'" alt="פדר"><h1>כמעט שם</h1><p style="font-size:17px">המשתמש שלך נפתח וממתין לאישור של פדר בניה. אחרי האישור, רענן את הדף.</p>'+
   '<button class="btn btn-accent" data-act="reload">רענן</button><button class="btn btn-line" data-act="logout">התנתקות</button></div>';
}

function navHtml(){
  var cur=(UI.view==='project'||UI.view==='report')?'projects':(UI.view==='toorder'?'home':UI.view);
  var leadBadge=isStaff()?S.leads.filter(leadOverdue).length:0;
  var items=[['home','בית','home'],['projects','פרויקטים','folder'],['tasks','משימות','check'],['leads','מתעניינים','inbox',leadBadge],['calendar','יומן','cal'],['suppliers','ספקים','people',0,1]];
  if(EXP())items.push(['expenses','הוצאות','receipt',0,1]);
  var more=[['suppliers','ספקים','people']];
  if(EXP()){more.push(['expenses','הוצאות','receipt']);more.push(['@reportall','דוחות','report']);}
  if(isAdmin()||isCeo())more.push(['ceo',isCeo()?'הדשבורד שלי':'תצוגת מנכ״ל','gantt']);
  if(isPartner())more.unshift(['topics','נושאים','chat']);
  if(isStaff())more.push(['security','אבטחה ויומן','lock']);
  var pend=canUsers()?S.profiles.filter(function(p){return p.role==='pending';}).length:0;
  if(canUsers())more.push(['users','משתמשים והרשאות'+(pend?' ('+pend+')':''),'user']);
  var moreOn=more.some(function(m){return m[0]===cur;});
  var sheet=UI.more?'<div class="msheet" role="dialog" aria-label="עוד מסכים"><button class="mshade" data-act="more" aria-label="סגור"></button><div class="mbox"><div class="mgrid">'+more.map(function(m){
      return m[0].charAt(0)==='@'?'<button class="mi" data-act="'+m[0].slice(1)+'">'+ico(m[2],26)+'<span>'+esc(m[1])+'</span></button>':'<button class="mi" data-act="nav" data-v="'+m[0]+'"'+(cur===m[0]?' aria-current="page"':'')+'>'+ico(m[2],26)+'<span>'+esc(m[1])+'</span></button>';}).join('')+
      '<button class="mi" data-act="logout">'+ico('out',26)+'<span>התנתקות</span></button></div><div class="muted" style="text-align:center;margin-top:10px">'+verTxt()+'</div></div></div>':'';
  var dsk='';if(isAdmin()||isCeo())dsk+='<button class="xtra" data-act="nav" data-v="ceo"'+(cur==='ceo'?' aria-current="page"':'')+'>'+ico('gantt',24)+'<span>מנכ״ל</span></button>';
  if(isPartner())dsk='<button class="xtra" data-act="nav" data-v="topics"'+(cur==='topics'?' aria-current="page"':'')+'>'+ico('chat',24)+'<span>נושאים</span>'+(topicOpen()?'<span class="navbdg">'+topicOpen()+'</span>':'')+'</button>'+dsk;
  if(isStaff())dsk+='<button class="xtra" data-act="nav" data-v="security"'+(cur==='security'?' aria-current="page"':'')+'>'+ico('lock',24)+'<span>אבטחה</span></button>';
  if(canUsers())dsk+='<button class="xtra" data-act="nav" data-v="users"'+(cur==='users'?' aria-current="page"':'')+'>'+ico('user',24)+'<span>משתמשים</span>'+(pend?'<span class="navbdg">'+pend+'</span>':'')+'</button>';
  dsk+='<button class="xtra" data-act="logout">'+ico('out',24)+'<span>יציאה</span></button>';
  var moreBtn='<button class="mob-more" data-act="more" aria-expanded="'+(!!UI.more)+'"'+(moreOn?' aria-current="page"':'')+'>'+ico('more',24)+'<span>עוד</span>'+(pend?'<span class="navbdg">'+pend+'</span>':'')+'</button>';
  return '<nav class="nav" aria-label="ניווט ראשי"><img class="navlogo" src="'+LOGO+'" alt="פדר"><div class="wrap">'+items.map(function(i){return '<button data-act="nav" data-v="'+i[0]+'"'+(i[4]?' class="xtra"':'')+(cur===i[0]?' aria-current="page"':'')+'>'+ico(i[2],24)+'<span>'+i[1]+'</span>'+(i[3]?'<span class="navbdg" aria-label="'+i[3]+' במעקב באיחור">'+i[3]+'</span>':'')+'</button>';}).join('')+dsk+moreBtn+'</div></nav>'+sheet;
}

var pending=false;
function render(){
  if(pending)return;pending=true;
  requestAnimationFrame(function(){pending=false;draw();});
}
function draw(){
  var app=$('#app');
  if(AUTH.state==='loading'){app.innerHTML='<div class="loading">טוען…</div>';return;}
  if(AUTH.state==='login'){
    // keep typed values while re-rendering
    var keep={n:($('#l_name')||{}).value,m:($('#l_mail')||{}).value};
    app.innerHTML=vLogin();
    if(keep.n)$('#l_name').value=keep.n;if(keep.m)$('#l_mail').value=keep.m;return;
  }
  if(AUTH.state==='pending'){app.innerHTML=vPending();return;}
  if(AUTH.state==='mfa'){app.innerHTML=vMfa();return;}
  if(AUTH.role==='worker'){app.innerHTML=vWorker();return;}
  var ready=TABLES.every(function(c){return loaded[c];});
  if(!ready){app.innerHTML='<div class="loading">טוען…</div>';return;}
  var y=window.scrollY,typed=($('#msgin')||{}).value,ae=document.activeElement,aid=ae&&ae.id&&$('#app').contains(ae)?ae.id:'',sqv=($('#sq')||{}).value;
  if(AUTH.role==='client'){app.innerHTML=vClient();}
  else if(AUTH.role==='accountant'){app.innerHTML=vAccountant();}
  else if(AUTH.role==='architect'){app.innerHTML=vArchitect();}
  else{
    var v=UI.view,h;
    if(!EXP()&&(v==='expenses'||v==='report')){v=UI.view='home';}
    if(v==='ceo'){app.innerHTML=vCeo();h=null;}
    else if(v==='sched'){app.innerHTML=vSched();h=null;}
    else if(v==='toorder')h=vToOrder();else if(v==='projects')h=vProjects();else if(v==='project')h=vProject();else if(v==='tasks')h=vTasks();
    else if(v==='recv')h=vRecv();else if(v==='topics'&&isPartner())h=vTopics();else if(v==='leads')h=vLeads();else if(v==='suppliers')h=vSuppliers();else if(v==='expenses')h=vExpenses();else if(v==='calendar')h=vCalendar();else if(v==='report')h=vReport();else if(v==='users')h=vUsers();else if(v==='security')h=vSecurity();else h=vHome();
    if(h!==null)app.innerHTML=h+navHtml();
  }
  if(isStaff()){gEnsure();gSyncBot();}
  navSync();
  var at=$('.tabs .tab[aria-pressed="true"]')||$('.pgrid .pic[aria-pressed="true"]');if(at&&at.scrollIntoView){try{at.scrollIntoView({block:'nearest',inline:'center'});}catch(e){}}
  if(typed&&$('#msgin'))$('#msgin').value=typed;
  window.scrollTo(0,y);
  if((aid==='msgin'||aid==='sq'||aid==='lq')&&$('#'+aid)){var n=$('#'+aid);n.focus({preventScroll:true});}
  recvAfterRender();
}

function openAddPsup(){
  var pid=UI.projectId,have=projSupIds(pid);
  var list=S.suppliers.filter(function(x){return have.indexOf(x.id)<0;}).sort(function(a,b){return String(a.name).localeCompare(String(b.name),'he');});
  var html='<div class="scrim" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true"><h2>הוסף ספקים לפרויקט</h2>'+
   (list.length?'<div class="fld" style="margin:0 0 10px"><label for="psq" class="sr">חיפוש ספק</label><input id="psq" type="search" placeholder="חיפוש ספק (שם, תחום, טלפון)" autocomplete="off"></div><div class="stack" style="margin-bottom:12px" id="psl">'+list.map(function(x){var hay=((x.name||'')+' '+(x.field||'')+' '+(x.phone||'')+' '+(x.contacts||[]).map(function(c){return (c.name||'')+' '+(c.phone||'');}).join(' ')).toLowerCase();return '<label class="chk item" data-hay="'+esc(hay)+'" style="padding:8px 12px"><input type="checkbox" data-psup="'+esc(x.id)+'"><span style="min-width:0"><b>'+esc(x.name)+'</b>'+(x.field?'<br><span class="muted">'+esc(x.field)+'</span>':'')+'</span></label>';}).join('')+'</div><p class="muted" id="psnone" style="display:none;margin-bottom:12px">לא נמצא ספק.</p>':'<p class="muted" style="margin-bottom:12px">כל הספקים כבר משויכים, או שעוד לא הוספת ספקים בלשונית ספקים.</p>')+
   '<p class="ferr" id="ferr" role="alert"></p><div class="fbtns">'+(list.length?'<button class="btn btn-accent" type="button" data-act="savepsup">הוסף לפרויקט</button>':'')+'<button class="btn btn-line" type="button" data-act="closeSheet">סגור</button></div></div>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
}
async function savePsup(){
  var ids=[].slice.call(document.querySelectorAll('[data-psup]')).filter(function(c){return c.checked;}).map(function(c){return {project_id:UI.projectId,supplier_id:c.getAttribute('data-psup')};});
  if(!ids.length){ferr('סמן לפחות ספק אחד.');return;}
  var r=await sb.from('project_suppliers').upsert(ids,{onConflict:'project_id,supplier_id'});
  if(r.error){ferr('לא הצלחתי לשמור. נסה שוב.');return;}
  await loadTable('project_suppliers');closeSheet();
}

/* ---------- forms ---------- */
function projOptions(sel,emp){
  return '<option value="">'+esc(emp||'בחר פרויקט')+'</option>'+sortedProjects().map(function(p){return '<option value="'+esc(p.id)+'"'+(sel===p.id?' selected':'')+'>'+esc(p.name)+'</option>';}).join('');
}
function stageOptions(sel,pid){
  var rows=S.sched_rows.filter(function(r){return !pid||r.projectId===pid;});
  return '<option value="">ללא שלב</option>'+rows.map(function(r){return '<option value="'+esc(r.id)+'"'+(sel===r.id?' selected':'')+'>'+esc(pname(r.projectId)+' · '+r.title)+'</option>';}).join('');
}
function supOptions(sel){
  return '<option value="">ללא</option>'+S.suppliers.slice().sort(function(a,b){return String(a.name).localeCompare(String(b.name),'he');}).map(function(p){return '<option value="'+esc(p.id)+'"'+(sel===p.id?' selected':'')+'>'+esc(p.name)+(p.field?' · '+esc(p.field):'')+'</option>';}).join('');
}
function crowHtml(c){
  c=c||{};
  return '<div class="crow"><input class="c_n" placeholder="שם איש קשר" value="'+esc(c.name)+'" aria-label="שם איש קשר"><input class="c_p ltr" type="tel" inputmode="tel" placeholder="טלפון" value="'+esc(c.phone)+'" aria-label="טלפון איש קשר"><input class="c_r" placeholder="תפקיד (לא חובה)" value="'+esc(c.role)+'" aria-label="תפקיד"><button type="button" class="link" data-act="rmcontact">הסר</button></div>';
}
function fieldHtml(f,val){
  var id='f_'+f.k,inp='';
  if(f.t==='textarea')inp='<textarea id="'+id+'">'+esc(val)+'</textarea>';
  else if(f.t==='project')inp='<select id="'+id+'">'+projOptions(val,f.empty)+'</select>';
  else if(f.t==='assignee')inp='<select id="'+id+'">'+assigneeOptions(val)+'</select>';
  else if(f.t==='assignees'){var av=Array.isArray(val)?val:(val?[val]:[]);if(!av.length&&form&&form.id){var tt=byId('tasks',form.id);if(tt)av=tAsg(tt);}
    inp='<div class="asgs" id="'+id+'" role="group">'+(S.team_members.length?S.team_members.map(function(m){return '<label class="asg"><input type="checkbox" value="'+esc(m.id)+'"'+(av.indexOf(m.id)>=0?' checked':'')+'><span>'+esc(m.name)+'</span></label>';}).join(''):'<span class="muted">אין עדיין אנשי צוות. מוסיפים במסך משתמשים.</span>')+'</div>';}
  else if(f.t==='bool')inp='<label class="chk" style="margin:0"><input type="checkbox" id="'+id+'"'+(val===true||val==='true'?' checked':'')+'> '+esc(f.cl||'כן')+'</label>';
  else if(f.t==='supplier')inp='<select id="'+id+'">'+supOptions(val)+'</select>';
  else if(f.t==='planref'){var ppid=(form&&form.id?(byId(F[form.e].col,form.id)||{}).projectId:'')||UI.projectId;inp='<select id="'+id+'"><option value="">ללא</option>'+S.plans.filter(function(x){return !ppid||x.projectId===ppid;}).map(function(x){return '<option value="'+esc(x.id)+'"'+(val===x.id?' selected':'')+'>'+esc((x.kind||'תוכנית')+' · '+x.title)+'</option>';}).join('')+'</select>';}
  else if(f.t==='stage')inp='<select id="'+id+'">'+stageOptions(val,form&&form.id?(byId(F[form.e].col,form.id)||{}).projectId:UI.projectId)+'</select>';
  else if(f.t==='select'&&f.seg){var so=(typeof f.o==='function'?f.o():f.o).map(function(o){return Array.isArray(o)?o:[String(o),String(o)];});if(String(val)!==''&&!so.some(function(o){return o[0]===String(val);}))so.push([String(val),String(val)]);
    inp='<div class="seg" role="radiogroup" aria-labelledby="l_'+id+'">'+so.map(function(o){var on=String(val)===o[0];return '<button type="button" role="radio" aria-checked="'+on+'" data-act="seg" data-for="'+id+'" data-v="'+esc(o[0])+'">'+esc(o[1])+'</button>';}).join('')+'</div><select id="'+id+'" hidden>'+so.map(function(o){return '<option value="'+esc(o[0])+'"'+(String(val)===o[0]?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select>';}
  else if(f.t==='select'&&Array.isArray((typeof f.o==='function'?f.o():f.o)[0])){inp='<select id="'+id+'">'+(typeof f.o==='function'?f.o():f.o).map(function(o){return '<option value="'+esc(o[0])+'"'+(String(val)===o[0]?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select>';}
  else if(f.t==='select'){var fo=typeof f.o==='function'?f.o():f.o;inp='<select id="'+id+'">'+(val&&fo.indexOf(val)<0?[val].concat(fo):fo).map(function(o){return '<option'+(val===o?' selected':'')+'>'+esc(o)+'</option>';}).join('')+(f.add?'<option value="__new__">➕ תחום חדש…</option>':'')+'</select>';}
  else if(f.t==='file'){
    var cur=form&&form.id?byId('plans',form.id):null;
    inp='<div class="ph"><span class="btn btn-navy filebtn">'+ico('plus',22)+'בחר קובץ<input type="file" class="filein" accept=".pdf,.dwg,.dxf,.doc,.docx,.xls,.xlsx,image/*" aria-label="בחר קובץ"></span><div class="muted" id="filename">'+(cur?'קובץ נוכחי: '+esc(cur.file_name||''):'לא נבחר קובץ')+'</div></div>';
  }
  else if(f.t==='contacts'){
    var arr=Array.isArray(val)?val:[];
    inp='<div id="contacts">'+arr.map(crowHtml).join('')+'</div><button type="button" class="btn btn-line" data-act="addcontact">'+ico('plus',20)+'הוסף איש קשר</button>';
  }
  else if(f.t==='photos'){
    form.tphotos=tPhotos(form.id?(byId('tasks',form.id)||{}):{});form.tnew=[];
    inp='<div class="ph"><div class="tpgal" id="tpgal">'+tpGalHtml()+'</div>'+
      '<div class="grid2"><span class="btn btn-navy filebtn">'+ico('camera',22)+'צלם תמונה<input type="file" accept="image/*" capture="environment" class="tphin" aria-label="צלם במצלמה"></span>'+
      '<span class="btn btn-line filebtn">'+ico('image',22)+'מהגלריה (כמה)<input type="file" multiple accept="image/*,video/*" class="tphin" aria-label="בחר מהגלריה"></span></div></div>';
  }
  else if(f.t==='photo'){
    var vd=!!f.vid;
    inp='<div class="ph"><div class="phprev'+(form.e==='task'?' phsmall':'')+'" id="phprev">'+(val?(form.e==='task'?'<button type="button" class="phzoom" data-act="photo" data-id="'+esc(val)+'" aria-label="הגדלת התמונה">'+mediaTag(val)+'<span>לחץ להגדלה</span></button>':mediaTag(val,true)):ico('camera',40))+'</div>'+
      '<div class="grid2"><span class="btn btn-navy filebtn">'+ico('camera',22)+'צלם תמונה<input type="file" accept="image/*" capture="environment" class="photoin" aria-label="צלם במצלמה"></span>'+
      '<span class="btn btn-line filebtn">'+ico('image',22)+(f.pdf?'מהגלריה או קובץ PDF':vd?'תמונה/וידאו מהגלריה':'מהגלריה')+'<input type="file"'+(vd&&!form.id?' multiple':'')+' accept="'+(f.pdf?'image/*,application/pdf':vd?'image/*,video/*':'image/*')+'" class="photoin" aria-label="בחר מהגלריה"></span></div>'+
      (vd?'<div class="grid2" style="margin-top:8px"><span class="btn btn-navy filebtn" style="grid-column:1/-1">'+ico('play',22)+'צלם וידאו (עד 50MB)<input type="file" accept="video/*" capture="environment" class="photoin" aria-label="צלם וידאו"></span></div>':'')+
      (val?'<button type="button" class="btn btn-line" data-act="rmphoto">הסר</button>':'')+'</div>';
  }
  else inp='<input id="'+id+'" type="'+(f.t==='number'?'text':f.t)+'"'+(f.t==='number'?' inputmode="decimal"':'')+(f.list?' list="dl_'+f.list+'"':'')+' value="'+esc(val)+'" autocomplete="off">';
  var lab=(f.t==='photo'||f.t==='photos'||f.t==='contacts'||f.t==='file'||f.t==='assignees'||f.t==='bool'||f.seg)?'<span class="flab" id="l_'+id+'" style="font-size:15px;font-weight:700">'+esc(f.l)+'</span>':'<label for="'+id+'">'+esc(f.l)+(f.req?' *':'')+'</label>';
  return '<div class="fld">'+lab+inp+'</div>';
}
function openForm(e,id,defs){
  var cfg=F[e],doc=id?byId(cfg.col,id):null;defs=defs||{};
  form={e:e,id:id||null,file:null,file2:null,removed:false,busy:false,confirmDel:false,photo:doc&&doc.photo||'',orderId:doc?doc.orderId:(defs.orderId||null)};
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet" id="frm" role="dialog" aria-modal="true" aria-labelledby="sh_t" novalidate><h2 id="sh_t" tabindex="-1">'+(doc?'עריכת ':'חדש: ')+esc(cfg.title)+'</h2>';
  if(e==='task'&&doc&&tPhotos(doc).length)html+='<div class="ttop"><div class="ttrow">'+tPhotos(doc).map(function(ph,i){return '<button type="button" class="phzoom" data-act="photo" data-id="'+esc(ph)+'" aria-label="הגדלת תמונה '+(i+1)+'">'+mediaTag(ph)+'</button>';}).join('')+'</div><span class="muted">'+(tPhotos(doc).length>1?tPhotos(doc).length+' תמונות · ':'')+'לחץ על תמונה להגדלה</span></div>';
  fieldsOf(cfg).forEach(function(f){
    var v=doc?doc[f.k]:(defs[f.k]!=null?defs[f.k]:(f.d==='today'?todayStr():(f.d||'')));
    if(e==='resp'&&f.k==='audience'&&doc)v=doc.published?respAud(doc):'';
    if(f.k==='weight'&&v!=null&&v!=='')v=String(Number(v)>1?3:1);
    if(!doc&&f.t==='project'&&f.req&&!v&&S.projects.length===1)v=S.projects[0].id;
    if(v==null)v='';
    if(f.k==='pct')v=String(v);
    html+=fieldHtml(f,v);
  });
  html+='<datalist id="dl_suppliers">'+S.suppliers.map(function(s){return '<option value="'+esc(s.name)+'">';}).join('')+'</datalist>';
  html+='<datalist id="dl_fields">'+supplierFields().map(function(s){return '<option value="'+esc(s)+'">';}).join('')+'</datalist>';
  html+='<datalist id="dl_dstage">'+docStages().map(function(s){return '<option value="'+esc(s)+'">';}).join('')+'</datalist><datalist id="dl_dsub">'+docSubs().map(function(s){return '<option value="'+esc(s)+'">';}).join('')+'</datalist>';
  html+='<datalist id="dl_stages">'+STAGES.map(function(s){return '<option value="'+esc(s)+'">';}).join('')+'</datalist>';
  html+='<p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-accent" type="submit" id="fsave">שמור</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div>';
  if(doc)html+='<div class="fdelrow"><button class="btn btn-danger" type="button" id="fdel" data-act="delete">מחק</button></div>';
  html+='</form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
  var h=$('#sh_t');if(h)h.focus();
  var pvs=doc?tPhotos(doc).filter(function(x){return !PHOTO[x];}):[];if(pvs.length){sb.storage.from('photos').createSignedUrls(pvs,21600).then(function(r){if(r.data){r.data.forEach(function(q){if(q.signedUrl&&q.path)PHOTO[q.path]=q.signedUrl;});
    document.querySelectorAll('#layer [data-id]').forEach(function(b){var ph=b.getAttribute('data-id'),m=b.querySelector('img,video');if(m&&PHOTO[ph])m.src=PHOTO[ph];});
    if(!(form&&(form.file||form.files))){var pp=doc&&doc.photo,m2=document.querySelector('#phprev img,#phprev video');if(m2&&pp&&PHOTO[pp])m2.src=PHOTO[pp];}}});}
}
function closeSheet(fromPop){form=null;$('#layer').innerHTML='';if(fromPop!==true&&history.state&&history.state.sheet)history.back();}
function navSnap(){return {view:UI.view,projectId:UI.projectId,tab:UI.view==='project'?UI.tab:'',sup:(UI.view==='project'&&UI.tab==='suppliers'&&UI.projSupFor===UI.projectId)?(UI.projSup||''):''};}
var navKey=null;
function navSync(){
  if(AUTH.state!=='app')return;
  var st=navSnap(),k=JSON.stringify(st);
  if(navKey===null){history.replaceState(st,'');navKey=k;return;}
  if(k!==navKey){navKey=k;history.pushState(st,'');}
}
function pushOverlay(kind){if(AUTH.state!=='app')return;var st=navSnap();st[kind]=1;history.pushState(st,'');}
window.addEventListener('popstate',function(e){
  var st=e.state,lb=$('.lightbox');if(lb)lb.remove();
  if(!st||AUTH.state!=='app')return;
  if(!st.sheet&&($('#layer .sheet')||form))closeSheet(true);
  if(st.view){UI.view=st.view;UI.projectId=st.projectId;if(st.tab)UI.tab=st.tab;UI.projSup=st.sup||'';UI.projSupFor=st.projectId;navKey=JSON.stringify(navSnap());render();}
});
function ferr(m){var el=$('#ferr');if(el)el.textContent=m||'';}

function shrink(file,maxSide){
  return new Promise(function(res){
    if(!/^image\//.test(file.type)||/svg/.test(file.type)){res(file);return;}
    function fromImg(img,w,h){
      var m=maxSide||1600,r=Math.min(1,m/Math.max(w,h)),cw=Math.round(w*r),ch=Math.round(h*r);
      var c=document.createElement('canvas');c.width=cw;c.height=ch;c.getContext('2d').drawImage(img,0,0,cw,ch);
      c.toBlob(function(b){res(b||file);},'image/jpeg',0.82);
    }
    if(window.createImageBitmap){
      createImageBitmap(file,{imageOrientation:'from-image'}).then(function(b){fromImg(b,b.width,b.height);},function(){res(file);});
    }else{
      var u=URL.createObjectURL(file),im=new Image();
      im.onload=function(){fromImg(im,im.naturalWidth,im.naturalHeight);URL.revokeObjectURL(u);};
      im.onerror=function(){res(file);};im.src=u;
    }
  });
}

/* save tolerant to columns that don't exist yet (SQL not run) */
async function saveRow(col,row,id){
  for(var i=0;i<6;i++){
    var r=id?await sb.from(col).update(row).eq('id',id):await sb.from(col).insert(row);
    var m=r.error&&String(r.error.message||'').match(/Could not find the '([^']+)' column/);
    if(!m)return r;delete row[m[1]];
  }
  return r;
}
async function submitForm(ev){
  ev.preventDefault();
  if(!form||form.busy)return;
  var cfg=F[form.e],data={};
  var cfF=fieldsOf(cfg);
  for(var i=0;i<cfF.length;i++){
    var f=cfF[i];if(f.t==='photo'||f.t==='file')continue;
    if(f.t==='contacts'){
      var arr=[].slice.call(document.querySelectorAll('#contacts .crow')).map(function(row){return {name:row.querySelector('.c_n').value.trim(),phone:row.querySelector('.c_p').value.trim(),role:row.querySelector('.c_r').value.trim()};}).filter(function(c){return c.name||c.phone;});
      var ex=form.id?byId(cfg.col,form.id):null;
      if(arr.length||(ex&&ex.contacts&&ex.contacts.length))data.contacts=arr;
      continue;
    }
    if(f.t==='assignees'){var ids=[].slice.call(document.querySelectorAll('#f_'+f.k+' input:checked')).map(function(x){return x.value;});data[f.k]=ids;data.assigneeId=ids[0]||null;continue;}
    if(f.t==='bool'){var cb=$('#f_'+f.k);data[f.k]=!!(cb&&cb.checked);continue;}
    var el=$('#f_'+f.k);var v=el?el.value.trim():'';
    if(f.req&&!v){ferr('חסר: '+f.l);if(el)el.focus();return;}
    if(f.t==='number'){
      if(v===''){v=null;}else{var n=parseFloat(v.replace(/,/g,'.').replace(/[₪\s]/g,''));if(isNaN(n)){ferr('הסכום צריך להיות מספר.');if(el)el.focus();return;}v=n;}
    }
    if(f.t==='url'){v=v?(/^https?:\/\//i.test(v)?v:'https://'+v):null;}
    data[f.k]=v;
  }
  if(form.e==='expense'&&data.pay==='לא צוין')data.pay=null;
  if(form.e==='gantt'){if(data.end_date<data.start_date){ferr('תאריך הסיום לפני ההתחלה.');return;}data.pct=parseInt(data.pct,10)||0;if(data.color&&data.color.indexOf('אוטומטי')===0)data.color=null;}
  var taskRemind=null,taskId=null,evId=null,trId=null,trTable=null;
  if(form.e==='task'){
    taskRemind=data.remind;delete data.remind;
    var taskId=form.id||(window.crypto&&crypto.randomUUID?crypto.randomUUID():String(Date.now()));if(!form.id)data.id=taskId;
    var exT=form.id?byId('tasks',form.id):null;
    if(data.kind==='פגישה'&&(!data.due||!data.due_time)){ferr('פגישה צריכה תאריך ושעה.');return;}
    var arManual=data.title_ar&&(!exT||data.title_ar!==(exT.title_ar||''));
    if(!arManual&&(!exT||exT.title!==data.title||(exT.notes||'')!==(data.notes||'')||!exT.title_ar)){trId=taskId;trTable='tasks';}
    if(data.status==='הושלם'){if(!(exT&&exT.done_at))data.done_at=new Date().toISOString();}
    else if(exT&&exT.done_at)data.done_at=null;
  }
  if(form.e==='doc'){data.title=(data.title||'').trim()||data.stage||'תיעוד';if(!form.id)data.uploaded_by=AUTH.uid;if(form.infra){data.infra_item_id=form.infra.id;data.infra_system=form.infra.system;data.room=form.infra.room;data.stage_id=form.infra.stage_id||null;data.title=form.infra.system+' · '+form.infra.room;data.client_visible=false;data.infra=true;}if(!data.infra)data.infra_note=null;}
  if(form.e==='resp'){var exR=form.id?byId('resp_items',form.id):null;data.week=data.week?Math.round(data.week):null;data.done_at=data.done?((exR&&exR.done_at)||new Date().toISOString()):null;}
  if(form.e==='resp'){
    data.published=!!data.audience;data.audience=data.audience||null;
    if(data.published&&data.plan_id){
      var rp=byId('plans',data.plan_id),upd={},arch=data.audience!=='client',cli=data.audience!=='architect';
      if(rp&&arch&&['תוכנית','היתר'].indexOf(rp.kind||'תוכנית')<0){ferr('לאדריכלית אפשר לצרף רק תוכנית או היתר.');return;}
      if(rp&&cli&&!rp.client_visible)upd.client_visible=true;if(rp&&arch&&!rp.architect_visible)upd.architect_visible=true;
      if(rp&&Object.keys(upd).length){var ur=await sb.from('plans').update(upd).eq('id',rp.id);if(ur.error){ferr('הקובץ לא פורסם. נסה שוב.');return;}loadTable('plans');}
    }
  }
  if(form.e==='task'){
    data.weight=Math.max(0.1,Number(data.weight)||1);
    var stg=data.stage_id?byId('sched_rows',data.stage_id):null;if(stg&&stg.projectId!==data.projectId)data.stage_id=null;
    var exT2=form.id?byId('tasks',form.id):null;
    if(data.status==='הושלם'){data.completed_at=(exT2&&exT2.completed_at)||new Date().toISOString();data.completed_by=(exT2&&exT2.completed_by)||AUTH.uid;}
    else{data.completed_at=null;data.completed_by=null;data.approved_at=null;data.approved_by=null;}
  }
  if(form.e==='payment'){
    if(!FIN()){ferr('אין לך הרשאת כספים.');return;}
    var exPay=form.id?byId('payments',form.id):null;
    data.amount_paid=Math.max(0,Number(data.amount_paid)||0);
    if(data.status==='paid'&&data.amount)data.amount_paid=data.amount;
    data.paid=data.status==='paid'||!!(data.amount&&data.amount_paid>=data.amount);
    if(data.paid)data.status='paid';else if(data.amount_paid>0)data.status='partially_paid';
    data.paid_at=data.paid?((exPay&&exPay.paid_at)||todayStr()):null;
    if(data.status==='sent_to_client'&&!(exPay&&exPay.requested_at)){data.requested_at=new Date().toISOString();data.requested_by=AUTH.uid;data.client_visible=true;}
    data.updated_at=new Date().toISOString();
  }
  if(form.e==='plan'&&!form.id)data.uploaded_by=AUTH.uid;
  if(form.e==='plan'&&AUTH.role==='architect'){data.kind=(data.kind==='היתר'?'היתר':'תוכנית');data.client_visible=false;data.architect_visible=true;}
  if(form.e==='project'){
    var exP=form.id?byId('projects',form.id):null;
    if(!form.id){data.id=(window.crypto&&crypto.randomUUID?crypto.randomUUID():String(Date.now()));}
    if(!exP||exP.name!==data.name||(exP.address||'')!==(data.address||'')||!exP.name_ar){trId=form.id||data.id;trTable='projects';}
  }
  if(form.e==='plan'){
    if(!form.id&&!form.file2){ferr('בחר קובץ.');return;}
    if(!data.title)data.title=form.file2?form.file2.name.replace(/\.[^.]+$/,''):'תוכנית';
  }
  if(form.e==='event'){
    var evRaw=data;var st=data.startTime,en=data.endTime;
    var sdt=new Date(data.date+'T'+(st||'00:00')),edt=en?new Date(data.date+'T'+en):null;
    if(edt&&edt<sdt){ferr('שעת הסיום לפני ההתחלה.');return;}
    data={title:data.title,notes:data.notes,location:data.location,projectId:data.projectId,all_day:!st,start_at:sdt.toISOString(),end_at:edt?edt.toISOString():null};
    evId=form.id||(window.crypto&&crypto.randomUUID?crypto.randomUUID():String(Date.now()));if(!form.id)data.id=evId;
  }
  form.busy=true;var btn=$('#fsave');if(btn){btn.disabled=true;btn.textContent='שומר…';}
  try{
    if(form.e==='event'&&((form.id&&String(form.id).indexOf('g:')===0)||(!form.id&&gReady()))){
      if(!gReady())throw {code:'auth'};
      var gb=gBody(evRaw);
      var gres;
      if(form.id)gres=await gApi('PATCH','/'+encodeURIComponent(String(form.id).slice(2)),gb);else gres=await gApi('POST','',gb);
      var gid=form.id?String(form.id):(gres&&gres.id?'g:'+gres.id:'g:'+Date.now());
      await setReminder('ev:'+gid,evRaw.title,(evRaw.startTime?'בשעה '+evRaw.startTime:'כל היום')+(evRaw.location?' · '+evRaw.location:''),remindWhen(evRaw.date,evRaw.startTime,evRaw.remind));
      G.range='';closeSheet();await gLoad();return;
    }
    if(form.e==='plan'&&form.file2){
      btn.textContent='מעלה קובץ…';
      var ext=((form.file2.name.match(/\.([A-Za-z0-9]{1,6})$/)||[])[1]||'bin').toLowerCase();
      var ppath='plans/'+AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
      var pu=await sb.storage.from('photos').upload(ppath,form.file2,{contentType:form.file2.type||'application/octet-stream'});
      if(pu.error)throw pu.error;
      data.file_path=ppath;data.file_name=form.file2.name;data.file_type=ext;
    }
    if(form.e==='supdoc'&&form.orderId)data.orderId=form.orderId;
    var hasPhoto=cfg.fields.some(function(f){return f.t==='photo';});
    if(hasPhoto){
      if(form.file){
        btn.textContent='מעלה תמונה…';
        var ispdf=/pdf/i.test(form.file.type)||/\.pdf$/i.test(form.file.name||'');
        var isv=/^video\//.test(form.file.type),vext=((form.file.name||'').match(/\.([A-Za-z0-9]{2,4})$/)||[])[1]||'mp4';
        if(isv)btn.textContent='מעלה וידאו… (עשוי לקחת רגע)';
        var blob=(isv||ispdf)?form.file:await shrink(form.file);
        var path=AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+(ispdf?'.pdf':isv?'.'+vext.toLowerCase():'.jpg');
        var up=await sb.storage.from('photos').upload(path,blob,{contentType:ispdf?'application/pdf':isv?(form.file.type||'video/mp4'):'image/jpeg'});
        if(up.error)throw up.error;
        data.photo=path;
      }else if(form.removed){data.photo=null;}
    }
    if(form.e==='task'&&form.tphotos){
      var tp=form.tphotos.slice();
      for(var ti=0;ti<(form.tnew||[]).length;ti++){
        var tf=form.tnew[ti],tv=/^video\//.test(tf.type),tx=((tf.name||'').match(/\.([A-Za-z0-9]{2,4})$/)||[])[1]||'mp4';
        btn.textContent='מעלה תמונה '+(ti+1)+' מתוך '+form.tnew.length+'…';
        var tb=tv?tf:await shrink(tf),tpth=AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+(tv?'.'+tx.toLowerCase():'.jpg');
        var tu=await sb.storage.from('photos').upload(tpth,tb,{contentType:tv?(tf.type||'video/mp4'):'image/jpeg'});
        if(tu.error)throw new Error('העלאת תמונה '+(ti+1)+' נכשלה: '+(tu.error.message||''));
        tp.push(tpth);
      }
      data.photos=tp;data.photo=tp[0]||null;
    }
    var r;
    if(form.e==='doc'&&!form.id&&form.files&&form.files.length){
      for(var mi=0;mi<form.files.length;mi++){
        var mf=form.files[mi],mv=/^video\//.test(mf.type),mext=((mf.name||'').match(/\.([A-Za-z0-9]{2,4})$/)||[])[1]||'mp4';
        btn.textContent='מעלה '+(mi+1)+' מתוך '+form.files.length+'…';
        var mb=mv?mf:await shrink(mf),mp=AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+(mv?'.'+mext.toLowerCase():'.jpg');
        var mu=await sb.storage.from('photos').upload(mp,mb,{contentType:mv?(mf.type||'video/mp4'):'image/jpeg'});
        if(mu.error)throw new Error('העלאה '+(mi+1)+' נכשלה: '+(mu.error.message||''));
        r=await saveRow('docs',toRow(Object.assign({},data,{photo:mp})));if(r.error)throw r.error;
      }
    }else{r=await saveRow(cfg.col,toRow(data),form.id);if(r.error)throw r.error;}
    if(trId)translateRow(trTable,trId);
    if(form.e==='task'){
      var tw=null;
      if(data.due&&data.status!=='הושלם'&&taskRemind&&taskRemind!=='ללא'){
        var morning=taskRemind.indexOf('בבוקר')===0;
        var dd=pd(data.due);if(!morning)dd=new Date(dd.getFullYear(),dd.getMonth(),dd.getDate()-1);
        tw=new Date(ymd(dd)+'T'+(morning?'08:00':'18:00'));
      }
      var asgs=(data.assignee_ids||[]).map(function(i){return byId('team_members',i);}).filter(Boolean);
      var asg=asgs[0]||null;
      var timedBody=null;
      if(!tw&&data.due&&data.due_time&&data.status!=='הושלם'){tw=new Date(new Date(data.due+'T'+data.due_time).getTime()-30*60000);timedBody='בשעה '+data.due_time;}
      try{await sb.from('reminders').delete().like('ref','task:'+taskId+':%');}catch(e6){}
      var rUsers=asgs.map(function(m){return m.user_id;}).filter(Boolean);if(!rUsers.length)rUsers=[null];
      for(var ri=0;ri<rUsers.length;ri++){await setReminder('task:'+taskId+(ri?':u'+ri:''),'משימה: '+data.title,timedBody||(tw&&morning?'להיום':'למחר'),tw,rUsers[ri]);}
      // meeting <-> calendar event link
      try{
        var wantEv=data.kind==='פגישה'&&data.due&&data.due_time&&data.status!=='הושלם';
        var evid2=exT?exT.event_id:null;
        if(wantEv){
          var s2=new Date(data.due+'T'+data.due_time);
          var er={title:data.title,start_at:s2.toISOString(),end_at:new Date(s2.getTime()+3600000).toISOString(),all_day:false,project_id:data.projectId||null};
          if(evid2){
            await sb.from('events').update(er).eq('id',evid2);
            var oe=byId('events',evid2);
            if(oe&&oe.google_id&&gReady()){try{var gbr=gBodyRow(er),att2=evAttendees(evid2);if(att2.length)gbr.attendees=att2;await gApi('PATCH','/'+encodeURIComponent(oe.google_id)+(att2.length?'?sendUpdates=all':''),gbr);}catch(e7){}}
          }else{
            evid2=(window.crypto&&crypto.randomUUID?crypto.randomUUID():null);
            if(evid2){await sb.from('events').insert(Object.assign({id:evid2},er));await sb.from('tasks').update({event_id:evid2}).eq('id',taskId);}
          }
          await loadTable('events');
        }else if(evid2){
          var oe2=byId('events',evid2);
          if(oe2&&oe2.google_id&&gReady()){try{await gApi('DELETE','/'+encodeURIComponent(oe2.google_id));}catch(e8){}}
          await sb.from('events').delete().eq('id',evid2);
          await sb.from('tasks').update({event_id:null}).eq('id',taskId);
          await loadTable('events');
        }
      }catch(e9){}
      var before=exT?tAsg(exT):[],noUser=[];
      for(var ai=0;ai<asgs.length;ai++){var am=asgs[ai];if(before.indexOf(am.id)>=0)continue;
        if(am.user_id){
          if(am.user_id!==AUTH.uid){
            var wprof=S.profiles.filter(function(u){return u.id===am.user_id;})[0],isW=wprof&&wprof.role==='worker';
            try{await sb.from('reminders').insert({user_id:am.user_id,ref:'assign:'+taskId+':'+Date.now()+ai,title:isW?'مهمة جديدة لك':'משימה חדשה בשבילך',body:(isW&&data.title_ar?data.title_ar:data.title)+(data.projectId?' · '+pname(data.projectId):''),remind_at:new Date().toISOString()});}catch(e3){}
          }
        }else noUser.push(am.name);}
      if(noUser.length)setTimeout(function(){toast(noUser.join(', ')+' עוד לא מחוברים למשתמש, לא תישלח התראה.');},400);
    }
    if((form.e==='supdoc'||form.e==='order')&&data.projectId&&data.supplierId){
      try{await sb.from('project_suppliers').upsert({project_id:data.projectId,supplier_id:data.supplierId},{onConflict:'project_id,supplier_id'});await loadTable('project_suppliers');}catch(e4){}
    }
    if(form.e==='event'&&!(form.id&&String(form.id).indexOf('g:')===0)){
      await setReminder('ev:'+(evId||''),evRaw.title,(evRaw.startTime?'בשעה '+evRaw.startTime:'כל היום'),remindWhen(evRaw.date,evRaw.startTime,evRaw.remind));
    }
    await loadTable(cfg.col);
    var askCli=form.e==='project'&&data.clientPhone&&(!exP||!exP.clientPhone||String(exP.clientPhone).replace(/\D/g,'')!==String(data.clientPhone).replace(/\D/g,''));
    var askPid=form.id||data.id;
    closeSheet();
    if(askCli)setTimeout(function(){form={e:'_cli',pid:askPid};$('#layer').innerHTML='<div class="scrim" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="ca_h"><h2 id="ca_h">לשלוח ללקוח בקשת ספקים?</h2><p class="muted">תישלח ללקוח בוואטסאפ בקשה לשתף את אנשי הקשר של הספקים שלו. מה שישלח יישמר אצלך בספקי הפרויקט.</p><div class="fbtns"><button class="btn btn-accent" data-act="cliask">כן, שלח</button><button class="btn btn-line" data-act="closeSheet">לא עכשיו</button></div></div>';pushOverlay('sheet');},350);
  }catch(err){
    form.busy=false;if(btn){btn.disabled=false;btn.textContent='שמור';}
    ferr(err&&err.code==='auth'?'החיבור לגוגל פג. חזור ליומן ולחץ חבר מחדש.':'השמירה לא הצליחה. נסה שוב.');
  }
}
async function doDelete(){
  if(!form||!form.id)return;
  var btn=$('#fdel');
  if(!form.confirmDel){form.confirmDel=true;btn.textContent=form.e==='project'?'לחץ שוב: ימחק גם את כל המשימות, ההוצאות והתיעוד':'לחץ שוב למחיקה';return;}
  btn.disabled=true;var cfg=F[form.e],id=form.id,e=form.e;
  try{
    if(e==='event'&&String(id).indexOf('g:')===0){if(!gReady())throw {code:'auth'};await gApi('DELETE','/'+encodeURIComponent(String(id).slice(2)));G.range='';closeSheet();await gLoad();return;}
    var old=e==='plan'?byId('plans',id):null;
    var oldT=e==='task'?byId('tasks',id):null;
    var r=await sb.from(cfg.col).delete().eq('id',id);if(r.error)throw r.error;
    if(old&&old.file_path)sb.storage.from('photos').remove([old.file_path]);
    if(oldT&&oldT.event_id){try{var oe3=byId('events',oldT.event_id);if(oe3&&oe3.google_id&&gReady()){try{await gApi('DELETE','/'+encodeURIComponent(oe3.google_id));}catch(e10){}}await sb.from('events').delete().eq('id',oldT.event_id);await loadTable('events');}catch(e11){}}
    if(e==='project'){if(UI.view==='project')UI.view='projects';await loadAll();}else await loadTable(cfg.col);
    closeSheet();
  }catch(err){btn.disabled=false;ferr('המחיקה לא הצליחה. נסה שוב.');}
}

/* ---------- contacts import ---------- */
var IMP=[];
async function startImport(){
  if(!('contacts' in navigator&&'ContactsManager' in window)){alert('הדפדפן הזה לא תומך בבחירת אנשי קשר. פתח את האפליקציה ב-Chrome באנדרואיד.');return;}
  var picked;
  try{picked=await navigator.contacts.select(['name','tel'],{multiple:true});}catch(e){return;}
  if(!picked||!picked.length)return;
  var have={};S.suppliers.forEach(function(x){[x.phone].concat((x.contacts||[]).map(function(c){return c.phone;})).forEach(function(p){if(p)have[String(p).replace(/\D/g,'').slice(-9)]=1;});});
  IMP=picked.map(function(c){var ph=(c.tel&&c.tel[0]||'').replace(/[\s-]/g,'');return {name:(c.name&&c.name[0]||'').trim()||ph,phone:ph,dup:!!(ph&&have[ph.replace(/\D/g,'').slice(-9)])};});
  var cats=supplierFields();
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet" id="impf" role="dialog" aria-modal="true"><h2>ייבוא אנשי קשר ('+IMP.length+')</h2>'+
   '<div class="fld"><label for="imp_cat">קטגוריה לכל הנבחרים</label><input id="imp_cat" list="dl_imp" placeholder="למשל: חשמל, אינסטלציה, ריצוף" autocomplete="off"><datalist id="dl_imp">'+cats.map(function(c){return '<option value="'+esc(c)+'">';}).join('')+'</datalist></div>'+
   '<div class="muted" style="margin-bottom:6px">בטל סימון למי שלא לצרף. מי שכבר קיים אצלך מסומן "כבר קיים" ולא יסומן.</div>'+
   '<div class="stack" style="margin-bottom:12px">'+IMP.map(function(c,i){return '<label class="chk item" style="padding:8px 12px"><input type="checkbox" data-imp="'+i+'"'+(c.dup?'':' checked')+'><span style="min-width:0"><b>'+esc(c.name)+'</b>'+(c.dup?' '+chip('neutral','כבר קיים'):'')+'<br><span class="muted ltr">'+esc(c.phone)+'</span></span></label>';}).join('')+'</div>'+
   '<p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-accent" type="submit" id="impsave">ייבא</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div></form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
}
async function doImport(){
  var cat=($('#imp_cat').value||'').trim();
  var rows=[].slice.call(document.querySelectorAll('[data-imp]')).filter(function(c){return c.checked;}).map(function(c){var x=IMP[+c.getAttribute('data-imp')];return {name:x.name,phone:x.phone||null,field:cat||null};});
  if(!rows.length){ferr('לא נבחר אף איש קשר.');return;}
  var b=$('#impsave');b.disabled=true;b.textContent='מייבא…';
  var r=await sb.from('suppliers').insert(rows);
  if(r.error){b.disabled=false;b.textContent='ייבא';ferr('הייבוא לא הצליח. נסה שוב.');return;}
  await loadTable('suppliers');closeSheet();
}

/* ---------- rain alert (Open-Meteo, free, no key) ---------- */
var WX={list:[],at:0,busy:false};
function wxPlace(p){var a=String(p.address||'').trim();if(!a)return '';var parts=a.split(/[,،]/).map(function(x){return x.trim();}).filter(Boolean);return parts[parts.length-1]||a;}
async function wxGeo(q){
  var key='feder_geo_'+q,c=lsGet(key);if(c){try{return JSON.parse(c);}catch(e){}}
  var tries=[q].concat(q.split(/\s+/).length>1?[q.split(/\s+/).slice(-1)[0],q.split(/\s+/).slice(-2).join(' ')]:[]);
  for(var i=0;i<tries.length;i++){
    try{var r=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=he&countryCode=IL&name='+encodeURIComponent(tries[i]));var j=await r.json();
      if(j&&j.results&&j.results[0]){var g={lat:j.results[0].latitude,lon:j.results[0].longitude,name:j.results[0].name};lsSet(key,JSON.stringify(g));return g;}}catch(e){}
  }
  var dflt={lat:32.0807,lon:34.8338,name:'בני ברק'};lsSet(key,JSON.stringify(dflt));return dflt;
}
function wxIcon(code,size){
  size=size||40;code=+code;
  var sun='<circle cx="24" cy="24" r="9" fill="#F7B733"/><g stroke="#F7B733" stroke-width="3" stroke-linecap="round"><path d="M24 5v5M24 38v5M5 24h5M38 24h5M10.5 10.5l3.5 3.5M34 34l3.5 3.5M10.5 37.5l3.5-3.5M34 14l3.5-3.5"/></g>';
  var cloud=function(x,y,c){return '<path transform="translate('+x+' '+y+')" d="M12 30h20a8 8 0 0 0 0-16 11 11 0 0 0-21 3A7 7 0 0 0 12 30z" fill="'+(c||'#C9D3DF')+'" stroke="#8D9AAB" stroke-width="1.5"/>';};
  var drops='<g stroke="#3B82C4" stroke-width="3" stroke-linecap="round"><path d="M17 38l-2 5M25 38l-2 5M33 38l-2 5"/></g>';
  var bolt='<path d="M25 34l-5 8h5l-3 6 8-10h-5l3-4z" fill="#F7941D"/>';
  var g;
  if(code===0)g=sun;
  else if(code<=2)g='<g transform="translate(-6 -6) scale(.85)">'+sun+'</g>'+cloud(2,8);
  else if(code===3)g=cloud(-2,2,'#B7C2CF')+cloud(4,8);
  else if(code===45||code===48)g=cloud(2,0)+'<g stroke="#8D9AAB" stroke-width="3" stroke-linecap="round"><path d="M8 38h32M12 44h24"/></g>';
  else if(code>=95)g=cloud(2,0,'#9AA6B4')+bolt;
  else if((code>=51&&code<=67)||(code>=80&&code<=82))g=cloud(2,0,'#B7C2CF')+drops;
  else if(code>=71&&code<=86)g=cloud(2,0)+'<g fill="#9DC3E6"><circle cx="17" cy="40" r="2.5"/><circle cx="25" cy="43" r="2.5"/><circle cx="33" cy="40" r="2.5"/></g>';
  else g=cloud(2,6);
  return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 48 48" aria-hidden="true">'+g+'</svg>';
}
function wxText(code){code=+code;if(code===0)return 'בהיר';if(code<=2)return 'מעונן חלקית';if(code===3)return 'מעונן';if(code===45||code===48)return 'ערפל';if(code>=95)return 'סופת רעמים';if(code>=80&&code<=82)return 'ממטרים';if(code>=51&&code<=67)return 'גשם';if(code>=71&&code<=86)return 'שלג';return 'מעונן חלקית';}
async function wxCheck(force){
  if(WX.busy||(!force&&Date.now()-WX.at<30*60*1000))return;
  if(AUTH.state!=='app'||AUTH.role==='worker'||AUTH.role==='client'||AUTH.role==='accountant')return;
  WX.busy=true;
  try{
    var ps=S.projects.filter(function(p){return p.status!=='הסתיים'&&p.status!=='סיום';});
    var byLoc={};
    for(var i=0;i<ps.length;i++){var g=await wxGeo(wxPlace(ps[i])||'בני ברק');var k=g.lat.toFixed(2)+','+g.lon.toFixed(2);(byLoc[k]=byLoc[k]||{g:g,ps:[]}).ps.push(ps[i].name);}
    if(!Object.keys(byLoc).length){var g0=await wxGeo('בני ברק');byLoc['d']={g:g0,ps:[]};}
    var out=[],locs=[];
    for(var kk in byLoc){var L=byLoc[kk];
      var r=await fetch('https://api.open-meteo.com/v1/forecast?latitude='+L.g.lat+'&longitude='+L.g.lon+'&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum&timezone=Asia%2FJerusalem&forecast_days=4');
      var j=await r.json();if(!j||!j.daily)continue;
      locs.push({name:L.g.name,ps:L.ps,cur:j.current||{},daily:j.daily});
      for(var d=0;d<3;d++){var pr=j.daily.precipitation_probability_max[d],mm=j.daily.precipitation_sum[d];
        if(pr>=50){out.push({day:d,date:j.daily.time[d],pct:pr,mm:mm,place:L.g.name,ps:L.ps});}}
    }
    locs.sort(function(a,b){return b.ps.length-a.ps.length;});
    out.sort(function(a,b){return a.day-b.day||b.pct-a.pct;});
    WX.list=out;WX.locs=locs;WX.at=Date.now();
    if(WX.sel==null||WX.sel>=locs.length)WX.sel=0;
    // a phone alert once a day when rain is likely tomorrow or the day after
    var soon=out.filter(function(x){return (x.day===1||x.day===2)&&x.pct>=60;})[0],key='feder_wxpush_'+todayStr();
    if(soon&&!lsGet(key)){lsSet(key,'1');
      var when=soon.day===1?'מחר':'עוד יומיים';
      try{await sb.from('reminders').insert({user_id:AUTH.uid,ref:'wx:'+todayStr(),title:'🌧️ '+when+' גשם ('+soon.pct+'%)',body:(soon.ps.join(', ')||soon.place)+' · כדאי לתכנן עבודות חוץ, יציקות, איטום וצבע',remind_at:new Date().toISOString()});}catch(e){}
    }
    render();
  }catch(e){}
  WX.busy=false;
}
/* always-visible weather card */
function wxWidget(){
  var locs=WX.locs||[];if(!locs.length)return '';
  var L=locs[WX.sel||0]||locs[0],c=L.cur||{},d=L.daily,dn=['היום','מחר'];
  var days='';
  for(var i=0;i<Math.min(4,d.time.length);i++){var dt=new Date(d.time[i]+'T12:00:00');
    var lab=i<2?dn[i]:dt.toLocaleDateString('he-IL',{weekday:'short'});
    var pr=d.precipitation_probability_max[i];
    days+='<div class="wxd'+(pr>=50?' rain':'')+'"><span>'+esc(lab)+'</span>'+wxIcon(d.weather_code[i],30)+'<b>'+Math.round(d.temperature_2m_max[i])+'°</b><small>'+Math.round(d.temperature_2m_min[i])+'°</small>'+(pr>=30?'<em>'+pr+'%</em>':'')+'</div>';}
  var now=c.temperature_2m!=null?Math.round(c.temperature_2m):Math.round(d.temperature_2m_max[0]);
  var code=c.weather_code!=null?c.weather_code:d.weather_code[0];
  var h='<section class="wxw" aria-label="מזג אוויר"><div class="wxnow">'+wxIcon(code,58)+'<div class="wxt"><b>'+now+'°</b><span>'+esc(wxText(code))+'</span></div>'+
    '<div class="wxloc">'+(locs.length>1?'<button class="wxswap" data-act="wxswap" aria-label="החלף מיקום">'+esc(L.name)+' ▾</button>':'<span>'+esc(L.name)+'</span>')+(L.ps.length?'<small>'+esc(L.ps.slice(0,2).join(', ')+(L.ps.length>2?'…':''))+'</small>':'')+'</div></div>'+
    '<div class="wxdays">'+days+'</div></section>';
  return h;
}
function wxBanner(){
  if(!WX.list.length)return '';
  var dn=['היום','מחר','עוד יומיים'],seen={},rows=[];
  WX.list.forEach(function(x){var k=x.day+'|'+x.ps.join();if(seen[k])return;seen[k]=1;rows.push('<div><b>'+dn[x.day]+'</b> · '+x.pct+'% גשם'+(x.mm?' ('+Math.round(x.mm)+' מ״מ)':'')+' · '+esc(x.ps.join(', '))+'</div>');});
  return '<div class="wxb" role="status"><span class="wxi" aria-hidden="true">🌧️</span><div><b>צפוי גשם</b>'+rows.slice(0,4).join('')+'<div class="muted">כדאי לבדוק עבודות חוץ, יציקות, איטום וצבע.</div></div></div>';
}
/* ---------- client personal area ---------- */
function projSwitch(ps,p){return ps.length>1?'<div class="filters noprint" style="margin-top:8px">'+ps.map(function(q){return '<button class="fchip" data-act="cproj" data-id="'+esc(q.id)+'" aria-pressed="'+(q.id===p.id)+'">'+esc(q.name)+'</button>';}).join('')+'</div>':'';}
function clientProjects(){return sortedProjects().filter(function(p){return S.client_projects.some(function(c){return c.user_id===AUTH.uid&&c.projectId===p.id;})||AUTH.role==='client'||AUTH.role==='architect';});}
function cSec(id,title,body){return '<section class="csec" id="c_'+id+'"><h2>'+title+'</h2>'+body+'</section>';}
function clientStagesHtml(p,sm){
  var rows=sRows(p).filter(function(r){return r.client_visible;});
  var stageRows=rows.filter(function(r){return r.section!=='client';});
  var h='<div class="stack">';
  h+='<div class="card"><b>השבוע</b><div class="muted" style="margin-top:4px">'+(sm.now.length?esc(sm.now.slice(0,5).join(', ')):'עדכון השבוע יופיע כאן.')+'</div></div>';
  h+='<div class="card"><b>שבוע הבא</b><div class="muted" style="margin-top:4px">'+(sm.next.length?esc(sm.next.slice(0,5).join(', ')):'עדיין לא פורסם.')+'</div></div>';
  if(stageRows.length)h+=stageRows.map(function(r){
    var done=r.done||(+r.actual||0)>=100;
    return '<div class="item"><div class="main"><div class="t">'+esc(r.title)+'</div><div class="muted">'+(done?'הושלם':(+r.actual||0)>0?'בביצוע':'בהמשך')+'</div></div>'+chip(done?'ok':(+r.actual||0)>0?'warn':'neutral',done?'הושלם':(+r.actual||0)>0?'בביצוע':'בהמשך')+'</div>';
  }).join('');
  return h+'</div>';
}
function vClient(){
  var ps=clientProjects();
  var p=byId('projects',UI.clientProject)||ps[0];
  var first=myFirstName();
  var h=bandHtml('שלום'+(first?', '+first:''),'פדר בניה · לבנות בראש שקט',{right:'<img class="logo" src="'+LOGO+'" alt="פדר">'});
  h+='<main class="wrap cwrap">';
  if(!p){return h+'<div class="pull">'+emptyBox('עדיין לא שויך אליך פרויקט. פדר בניה יעדכן בקרוב.')+'</div><div style="text-align:center;margin:26px 0"><button class="link" data-act="logout">התנתקות</button></div></main>';}
  if(p.access==='handover'){
    h+='<div class="card pull"><div class="name">'+esc(p.name)+'</div><div class="muted">הפרויקט נמסר. כאן נשאר תיק התשתיות של הבית.</div></div>'+projSwitch(ps,p)+infraClientHtml(p);
    return h+'<div class="noprint" style="text-align:center;margin:26px 0 90px"><button class="link" data-act="logout">התנתקות</button></div></main>';
  }
  var sm=hasSched(p)?sSummary(p):null;
  var tasks=S.tasks.filter(function(t){return t.projectId===p.id;});
  var done=tasks.filter(function(t){return t.status==='הושלם';});
  var pct=tasks.length?Math.round(done.length/tasks.length*100):0;
  h+='<div class="card pull"><div class="row1"><div class="name">'+esc(p.name)+'</div>'+chip(PROJ_CHIP[p.status]||'neutral',pstl(p.status))+'</div>'+(p.address?'<div class="muted">'+esc(p.address)+'</div>':'')+
    (sm?'<div style="margin-top:10px"><b>שבוע '+sm.cw+' מתוך '+sm.weeks+'</b>'+(p.sched_goal?' · '+esc(p.sched_goal):'')+'</div>'+sLineHtml(sm)+(sm.now.length?'<div style="margin-top:6px">עובדים עכשיו על: '+esc(sm.now.slice(0,4).join(', '))+'</div>':'')
      :'<div class="bar" role="img" aria-label="התקדמות '+pct+' אחוז"><i style="width:'+pct+'%"></i></div><div class="meta"><span>'+done.length+' בוצעו</span><span>'+(tasks.length-done.length)+' נותרו</span></div>')+'</div>';
  if(ps.length>1)h+='<div class="filters" style="margin-top:8px">'+ps.map(function(q){return '<button class="fchip" data-act="cproj" data-id="'+esc(q.id)+'" aria-pressed="'+(q.id===p.id)+'">'+esc(q.name)+'</button>';}).join('')+'</div>';
  var need=S.resp_items.filter(function(it){return it.projectId===p.id&&!it.done&&respFor(it,'client');}).sort(function(a,b){return (b.urgent?1:0)-(a.urgent?1:0)||((a.week||99)-(b.week||99));});
  var photos=S.docs.filter(function(d){return d.projectId===p.id&&d.photo&&!d.infra_item_id;}).sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''));});
  var files=S.plans.filter(function(x){return x.projectId===p.id;});
  var pays=S.payments.filter(function(x){return x.projectId===p.id&&x.client_visible!==false&&x.status!=='cancelled';}).sort(function(a,b){return String(a.due||'9').localeCompare(String(b.due||'9'));});
  var td=todayStr(),meets=tasks.filter(function(t){return t.kind==='פגישה'&&t.client_visible&&t.due&&t.due>=td&&t.status!=='הושלם';}).sort(function(a,b){return (a.due+(a.due_time||'')).localeCompare(b.due+(b.due_time||''));});
  var sids=S.project_suppliers.filter(function(x){return x.projectId===p.id&&x.client_added;}).map(function(x){return x.supplierId;});
  var sups=S.suppliers.filter(function(x){return sids.indexOf(x.id)>=0;});
  var chg=S.change_requests.filter(function(x){return x.projectId===p.id;}).sort(function(a,b){return b.createdAt-a.createdAt;});
  var menu=[['need','כדי שנוכל להתקדם',need.length+chg.filter(function(c){return c.status==='הצעת מחיר'&&c.client_ok==null;}).length+pays.filter(payWaits).length],['stages','שלבים ולו״ז',0],].concat(infraItems(p).length?[['infra','תיק תשתיות',0]]:[]).concat([['photos','תמונות',photos.length],['files','מסמכים',files.length],['pay','תשלומים',pays.filter(function(x){return !x.paid&&x.due&&x.due<td;}).length],['meet','פגישות',meets.length],['sup','הספקים שלי',sups.length],['msg','הודעות',0],['chg','שינויים ותוספות',chg.filter(function(c){return c.status==='הצעת מחיר'&&c.client_ok==null;}).length]]);
  h+='<nav class="cmenu" aria-label="אזור אישי">'+menu.map(function(m){return '<a href="#c_'+m[0]+'">'+m[1]+(m[2]?' <b>'+m[2]+'</b>':'')+'</a>';}).join('')+'</nav>';
  // 1 needs you
  h+=cSec('need','כדי שנוכל להתקדם',openItemsHtml(p,need,chg,pays));
  // 2 stages
  h+=cSec('stages','שלבים והשבוע הקרוב',sm?clientStagesHtml(p,sm):
    '<div class="stack">'+sortTasks(tasks.filter(function(t){return t.status!=='הושלם'&&t.kind!=='פגישה'&&t.client_visible;})).slice(0,8).map(taskRow.bind(null,false,false)).join('')+'</div>');
  if(infraItems(p).length)h+=infraClientHtml(p);
  // 3 photos
  h+=cSec('photos','תמונות מהאתר',photos.length?'<div class="docs">'+photos.slice(0,24).map(function(d){return '<button class="doc" data-act="photo" data-id="'+esc(d.photo)+'"><div class="im">'+mediaTag(d.photo)+'</div><div class="tx"><div class="t" style="font-weight:700">'+esc(d.title||d.stage||'')+'</div><div class="muted">'+fdate(d.date)+'</div></div></button>';}).join('')+'</div>':emptyBox('עוד לא עלו תמונות.'));
  // 4 documents
  h+=cSec('files','מסמכים ותוכניות',files.length?'<div class="stack">'+files.map(function(pl){return '<div class="item"><div class="ftype">'+esc(String(pl.file_type||'').toUpperCase()||'קובץ')+'</div><div class="main"><div class="t">'+esc(pl.title)+'</div><div class="muted">'+esc(pl.kind||'')+(pl.created_at?' · '+fdate(String(pl.created_at).slice(0,10)):'')+(pl.notes?' · '+esc(pl.notes):'')+'</div></div><button class="btn btn-navy" style="min-height:42px;font-size:15px" data-act="openplan" data-id="'+esc(pl.id)+'">פתח</button></div>';}).join('')+'</div>':emptyBox('עוד אין מסמכים.'));
  // 5 payments
  var paid=sum(pays.map(function(x){return {amount:x.paid?x.amount:(x.amount_paid||0)};})),tot=sum(pays.map(function(x){return {amount:x.amount};}));
  h+=cSec('pay','תשלומים',pays.length?'<div class="card" style="margin-bottom:8px"><div class="row1"><span>שולם</span><b>'+money(paid)+' מתוך '+money(tot)+'</b></div><div class="bar"><i style="width:'+(tot?Math.round(paid/tot*100):0)+'%"></i></div></div><div class="stack">'+pays.map(function(x){
    var late=!x.paid&&x.due&&x.due<td;return '<div class="item"><div class="main"><div class="t">'+esc(x.title)+'</div><div class="muted">'+esc([x.due?'מועד: '+fdate(x.due):'',!x.paid&&x.amount_paid?'נשאר '+money(Math.max(0,(+x.amount||0)-(+x.amount_paid||0))):'',x.note].filter(Boolean).join(' · '))+'</div></div><b>'+money(x.amount)+'</b>'+(x.paid?chip('ok','שולם'):late||x.status==='sent_to_client'||x.status==='ready_to_request'?chip('warn','לתשלום'):chip('neutral','הבא'))+'</div>';}).join('')+'</div>':emptyBox('לוח התשלומים יופיע כאן.'));
  // 6 meetings
  h+=cSec('meet','פגישות קרובות',meets.length?'<div class="stack">'+meets.map(function(t){return '<div class="item"><span class="ftype">'+ico('cal',22)+'</span><div class="main"><div class="t">'+esc(t.title)+'</div><div class="muted">'+fdate(t.due)+(t.due_time?' · '+esc(t.due_time):'')+'</div></div></div>';}).join('')+'</div>':emptyBox('אין פגישות קרובות.'));
  // 7 my suppliers
  h+=cSec('sup','הספקים שלי','<p class="muted" style="margin:0 4px 8px">כאן מוסיפים את הספקים שלך (מטבח, אלומיניום, אינסטלטור...), והם נשמרים בפרויקט.</p>'+
    (sups.length?'<div class="stack">'+sups.map(function(x){return '<div class="item"><div class="main"><div class="t">'+esc(x.name)+'</div><div class="muted">'+esc(x.field||'')+'</div></div>'+(x.phone?callBtns(x.phone,x.name):'')+'</div>';}).join('')+'</div>':'')+
    '<form class="card csupf" id="csupf" style="margin-top:10px" onsubmit="return false"><div class="grid2"><div class="fld"><label for="cs_n">שם הספק</label><input id="cs_n" autocomplete="off"></div><div class="fld"><label for="cs_f">תחום</label><input id="cs_f" list="dl_cf" autocomplete="off" placeholder="מטבח, אלומיניום…"></div></div>'+
    '<div class="fld"><label for="cs_p">טלפון</label><input id="cs_p" class="ltr" type="tel" inputmode="tel"></div><datalist id="dl_cf">'+['מטבח','אלומיניום','אינסטלציה','חשמל','מיזוג אוויר','דלתות','ריצוף','שיש','סניטריים','תאורה','נגרות','זכוכית'].map(function(x){return '<option value="'+x+'">';}).join('')+'</datalist>'+
    '<button class="btn btn-accent" type="button" data-act="csupadd" style="width:100%">הוסף ספק</button></form>');
  // 8 messages
  h+=cSec('msg','הודעות',msgsHtml(p.id));
  // 9 change requests
  h+=cSec('chg','שינויים ותוספות','<p class="muted" style="margin:0 4px 8px">רוצה לשנות או להוסיף משהו? כתוב כאן. נחזור אליך עם מחיר, ונבצע רק אחרי שתאשר.</p>'+
    (chg.length?'<div class="stack">'+chg.map(function(c){
      var ask=c.status==='הצעת מחיר'&&c.client_ok==null;
      return '<div class="card"><div class="row1"><b>'+esc(c.body)+'</b>'+chip(c.status==='אושר'||c.status==='בוצע'?'ok':c.status==='נדחה'?'neutral':'warn',c.status||'חדש')+'</div>'+(c.price!=null?'<div style="margin-top:4px">מחיר: <b>'+money(c.price)+'</b>'+(c.vat_included?' כולל מע״מ':' לפני מע״מ')+(c.client_approved_at?' · אושר '+esc(new Date(c.client_approved_at).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})):'')+'</div>':'')+(c.reply?'<div class="muted" style="margin-top:4px">'+esc(c.reply)+'</div>':'')+
        (ask?'<div class="grid2" style="margin-top:10px"><button class="btn btn-accent" data-act="cchg" data-id="'+esc(c.id)+'" data-ok="1">מאשר/ת</button><button class="btn btn-line" data-act="cchg" data-id="'+esc(c.id)+'" data-ok="0">לא עכשיו</button></div>':'')+'</div>';}).join('')+'</div>':'')+
    '<div class="card" style="margin-top:10px"><div class="fld"><label for="cc_b">בקשה חדשה</label><textarea id="cc_b" rows="3" placeholder="למשל: להוסיף נקודת חשמל במרפסת"></textarea></div><button class="btn btn-navy" style="width:100%" data-act="cchgnew" data-p="'+esc(p.id)+'">שלח בקשה</button></div>');
  h+='<div style="text-align:center;margin:26px 0 90px"><button class="link" data-act="logout">התנתקות</button></div>';
  return h+'</main>';
}
function cNoteOpen(id){
  var it=byId('resp_items',id);if(!it)return;form={e:'_cnote',id:id};
  $('#layer').innerHTML='<div class="scrim" data-act="closeSheet"></div><form class="sheet" role="dialog" aria-modal="true" aria-labelledby="cn_h" onsubmit="return false"><h2 id="cn_h">'+esc(it.item)+'</h2><div class="fld"><label for="cn_t">מה תרצה לכתוב לנו?</label><textarea id="cn_t" rows="4">'+esc(it.reply||'')+'</textarea></div>'+
    '<label class="chk"><input type="checkbox" id="cn_d"> זה כבר בוצע</label><p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-accent" type="button" data-act="cnotesave">שלח</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div></form>';
  pushOverlay('sheet');
}
async function cResp(id,done,txt){
  var r=await sb.rpc('client_set_resp',{rid:id,is_done:!!done,txt:txt||''});
  if(r.error){toast('לא נשמר. נסה שוב.');return false;}
  await loadTable('resp_items');toast(done?'תודה! סימנו שבוצע ✓':'נשלח ✓');return true;
}
async function cSupAdd(){
  var p=byId('projects',UI.clientProject)||clientProjects()[0];if(!p)return;
  var n=$('#cs_n').value.trim(),f=$('#cs_f').value.trim(),ph=$('#cs_p').value.trim();
  if(!n){toast('כתוב את שם הספק.');return;}
  var r=await sb.rpc('client_add_supplier',{pid:p.id,sname:n,sfield:f,sphone:ph});
  if(r.error){toast('לא נשמר. נסה שוב.');return;}
  await Promise.all([loadTable('project_suppliers'),loadTable('suppliers')]);toast('הספק נשמר ✓');
}
async function cChgNew(pid){
  var b=$('#cc_b').value.trim();if(!b){toast('כתוב את הבקשה.');return;}
  var r=await sb.from('change_requests').insert({project_id:pid,body:b});
  if(r.error){toast('לא נשלח. נסה שוב.');return;}
  await loadTable('change_requests');toast('הבקשה נשלחה ✓');
}
async function cChgOk(id,ok){var c=byId('change_requests',id);if(ok&&!confirm('לאשר את המחיר'+(c&&c.price!=null?' '+money(c.price):'')+(c&&c.price!=null?(c.vat_included?' כולל מע״מ':' לפני מע״מ'):'')+'? האישור מחייב כמו חתימה, והתשלום ייכנס ללוח התשלומים.'))return;var r=await sb.rpc('client_change_ok',{cid:id,ok:ok});if(r.error){toast('לא נשמר.');return;}await Promise.all([loadTable('change_requests'),loadTable('payments')]);toast(ok?'אושר ונרשם בלוח התשלומים ✓':'נשמר');}
/* ---------- "כדי שנוכל להתקדם": what waits for the client / the architect ---------- */
function payWaits(x){return !x.paid&&(x.status==='sent_to_client'||x.status==='ready_to_request'||(x.due&&x.due<todayStr()));}
function openStored(path){sb.storage.from('photos').createSignedUrl(path,3600).then(function(rr){if(rr.data&&rr.data.signedUrl){var w=window.open(rr.data.signedUrl,'_blank');if(!w)location.href=rr.data.signedUrl;}else alert('לא הצלחנו לפתוח את הקובץ.');});}
function dueTxt(it){return it.due?(it.due<todayStr()?'היה עד ':'עד ')+fdate(it.due):it.week?'עד שבוע '+it.week:'';}
function openItemsHtml(p,items,chg,pays){
  var asks=chg.filter(function(c){return c.status==='הצעת מחיר'&&c.client_ok==null;}),toPay=pays.filter(payWaits);
  var open=items.filter(function(it){return !it.done;}),done=items.filter(function(it){return it.done;}).slice(0,3);
  var h='<p class="muted" style="margin:0 4px 10px">נושאים פתוחים לטיפולך</p>';
  if(!open.length&&!asks.length&&!toPay.length&&!done.length)return h+emptyBox('אין נושאים פתוחים. כשיהיה משהו לטיפולך, הוא יופיע כאן.');
  h+='<div class="stack">'+open.map(function(it){
    var late=respLate(p,it),pl=it.plan_id?byId('plans',it.plan_id):null,ap=it.kind==='approve';
    return '<div class="cneed'+(late?' late':'')+'"><div><b>'+esc(it.item)+'</b>'+(it.urgent?' <em class="urg">מיידי</em>':'')+'<div class="muted">'+esc([ap?'לאישור':'לביצוע',dueTxt(it),it.note].filter(Boolean).join(' · '))+'</div>'+(it.reply?'<div class="muted">כתבת: '+esc(it.reply)+'</div>':'')+(it.reply_file?'<div class="muted">הקובץ שלך התקבל ✓</div>':'')+
      (pl?'<button class="link" data-act="openplan" data-id="'+esc(pl.id)+'">'+ico('plan',18)+' '+esc(pl.title)+'</button>':'')+'</div>'+
      '<div class="cnb"><button class="btn btn-accent" data-act="'+(ap?'capprove':'cdone')+'" data-id="'+esc(it.id)+'">'+(ap?'מאשר/ת':'בוצע ✓')+'</button><button class="btn btn-line" data-act="cnote" data-id="'+esc(it.id)+'">לכתוב</button>'+
      '<label class="btn btn-line" style="cursor:pointer" aria-label="העלאת קובץ">'+ico('camera',20)+'<input type="file" class="sr" data-creply="'+esc(it.id)+'" accept="image/*,application/pdf"></label></div></div>';}).join('')+
    asks.map(function(c){return '<div class="cneed"><div><b>אישור שינוי ומחיר</b><div class="muted">'+esc(c.body)+' · '+money(c.price)+(c.vat_included?' כולל מע״מ':' לפני מע״מ')+'</div></div><div class="cnb"><button class="btn btn-accent" data-act="cchg" data-id="'+esc(c.id)+'" data-ok="1">מאשר/ת</button><button class="btn btn-line" data-act="cchg" data-id="'+esc(c.id)+'" data-ok="0">לא עכשיו</button></div></div>';}).join('')+
    toPay.map(function(x){var l=x.due&&x.due<todayStr();return '<div class="cneed'+(l?' late':'')+'"><div><b>תשלום: '+esc(x.title)+'</b><div class="muted">'+esc([money((+x.amount||0)-(+x.amount_paid||0)),dueTxt(x)].filter(Boolean).join(' · '))+'</div></div><div class="cnb"><a class="btn btn-line" href="#c_pay">לפרטים</a></div></div>';}).join('')+
    done.map(function(it){return '<div class="cneed done"><div><b>'+esc(it.item)+'</b></div>'+chip('ok',it.kind==='approve'?'אושר':'בוצע')+'</div>';}).join('')+'</div>';
  return h;
}
async function cApprove(id){
  var it=byId('resp_items',id);if(!it)return;
  if(!confirm('לאשר את "'+it.item+'"? האישור יירשם על שמך עם תאריך ושעה.'))return;
  await cResp(id,true,'');
}
async function cReplyFile(id,f){
  if(!f)return;if(f.size>25*1024*1024){toast('הקובץ גדול מדי (עד 25MB).');return;}
  toast('מעלה קובץ…');
  var ext=((f.name.match(/\.([A-Za-z0-9]{1,6})$/)||[])[1]||'bin').toLowerCase(),path='replies/'+AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
  var u=await sb.storage.from('photos').upload(path,f,{contentType:f.type||'application/octet-stream'});
  var r=u.error?u:await sb.rpc('client_resp_file',{rid:id,path:path,fname:f.name});
  if(r.error){toast('הקובץ לא עלה. נסה שוב.');return;}
  await loadTable('resp_items');toast('הקובץ נשלח ✓');
}
/* staff: what is stuck, and with whom */
function respAud(it){return it.audience||(it.grp==='architect'?'architect':(it.grp==='client'||it.grp==='client_supply')?'client':'');}
function respFor(it,role){var a=respAud(it);return a==='both'||a===role;}
function respOut(it){return !!respAud(it);}
var AUD_NAME={client:'ללקוח',architect:'לאדריכלית',both:'ללקוח ולאדריכלית'};
function stuckHtml(p){
  var items=sResp(p).filter(function(it){return respOut(it)&&!it.done;});
  var h='<div class="sec"><h2>משימות פתוחות ללקוח ולאדריכלית</h2>'+addBtn('resp','נושא',p.id)+'</div>';
  h+='<div class="pvbtns"><button class="btn btn-line" data-act="preview" data-v="client" data-id="'+esc(p.id)+'">'+ico('people',20)+'תצוגת לקוח</button><button class="btn btn-line" data-act="preview" data-v="architect" data-id="'+esc(p.id)+'">'+ico('plan',20)+'תצוגת אדריכלית</button></div>';
  if(!items.length)return h+emptyBox('אין נושאים פתוחים. כשיהיה נושא ללקוח או לאדריכלית, הוא יופיע כאן.');
  [['ללקוח',function(it){return respAud(it)==='client';}],['לאדריכלית',function(it){return respAud(it)==='architect';}],['לשניהם',function(it){return respAud(it)==='both';}]].forEach(function(g){
    var l=items.filter(g[1]);if(!l.length)return;
    h+='<div class="muted" style="margin:8px 4px 4px;font-weight:700">'+g[0]+' ('+l.length+')</div><div class="stack">'+l.map(function(it){
      return '<div class="item"><button class="main" data-act="edit" data-e="resp" data-id="'+esc(it.id)+'"><div class="t">'+esc(it.item)+'</div><div class="muted">'+esc([it.kind==='approve'?'לאישור':'לביצוע',dueTxt(it),it.stage?'מעכב: '+it.stage:'',it.reply?'ענו: '+it.reply:''].filter(Boolean).join(' · '))+'</div></button>'+
        (it.reply_file?'<button class="link" data-act="openreply" data-id="'+esc(it.id)+'">קובץ</button>':'')+(it.published?chip(respLate(p,it)?'warn':'neutral',respLate(p,it)?'באיחור':'מוצג'):'<button class="btn btn-line" style="min-height:44px;font-size:15px" data-act="respub" data-id="'+esc(it.id)+'">להציג</button>')+'</div>';}).join('')+'</div>';
  });
  return h;
}
function stuckHomeHtml(){
  if(!isStaff())return '';
  var by={};S.resp_items.forEach(function(it){if(!respOut(it)||!it.published||it.done)return;var p=byId('projects',it.projectId);if(p&&respLate(p,it))(by[p.id]=by[p.id]||{p:p,n:0}).n++;});
  return Object.keys(by).map(function(k){var x=by[k];return '<button class="card" style="margin-top:12px;width:100%;text-align:start;display:flex;justify-content:space-between;align-items:center;cursor:pointer" data-act="pclient" data-id="'+esc(k)+'"><span><b>'+esc(x.p.name)+'</b>: '+(x.n===1?'נושא אחד מחכה':x.n+' נושאים מחכים')+' ללקוח או לאדריכלית באיחור</span><span class="link">הצג</span></button>';}).join('');
}
async function respPublish(id){
  var it=byId('resp_items',id);if(!it)return;var pl=it.plan_id?byId('plans',it.plan_id):null,aud=respAud(it);
  if(!aud){openForm('resp',id);return;}
  var arch=aud!=='client',cli=aud!=='architect';
  if(!confirm('להציג '+AUD_NAME[aud]+': "'+it.item+'"'+(pl?' יחד עם הקובץ "'+pl.title+'"':'')+'?'))return;
  if(pl){
    if(arch&&['תוכנית','היתר'].indexOf(pl.kind||'תוכנית')<0){toast('לאדריכלית אפשר לפרסם רק תוכנית או היתר.');return;}
    var u={};if(arch)u.architect_visible=true;if(cli)u.client_visible=true;var pr=await sb.from('plans').update(u).eq('id',pl.id);if(pr.error){toast('לא פורסם. נסה שוב.');return;}loadTable('plans');
  }
  var r=await sb.from('resp_items').update({published:true,audience:aud}).eq('id',id);
  if(r.error){toast('לא פורסם. נסה שוב.');return;}await loadTable('resp_items');toast('פורסם ✓');
}
/* access life cycle: active -> handover (infrastructure file only) -> closed */
var ACCESS=[['active','פעיל'],['handover','נמסר: רק תיק תשתיות'],['revoked','סגור']];
function accessHtml(p,users){
  if(!users.length)return '';
  return '<div class="card" style="margin-top:10px"><b>גישה לאזור האישי</b><div class="muted" style="margin:4px 0 8px">בסיום או בעצירת פרויקט אפשר להשאיר רק תיק תשתיות, או לסגור לגמרי. הסגירה נאכפת בשרת.</div>'+users.map(function(u){
    var c=S.client_projects.filter(function(x){return x.user_id===u.id&&x.projectId===p.id;})[0]||{},k=esc(u.id)+'|'+esc(p.id)+'|',arch=u.role==='architect';
    return '<div class="grid2" style="margin-top:8px"><div class="fld" style="margin:0"><label for="ac_'+esc(u.id)+'">'+esc(u.name||'')+(arch?' (אדריכלית)':' (לקוח)')+'</label><select id="ac_'+esc(u.id)+'" data-cacc="'+k+'access">'+ACCESS.filter(function(a){return !arch||a[0]!=='handover';}).map(function(a){return '<option value="'+a[0]+'"'+((c.access||'active')===a[0]?' selected':'')+'>'+a[1]+'</option>';}).join('')+'</select></div>'+
      '<div class="fld" style="margin:0"><label for="au_'+esc(u.id)+'">עד תאריך (לא חובה)</label><input id="au_'+esc(u.id)+'" type="date" data-cacc="'+k+'access_until" value="'+esc(c.access_until||'')+'"></div></div>';}).join('')+'</div>';
}
/* ---------- infrastructure file ---------- */
var INFRA_WET=/מקלחת|אמבט|שירות|מטבח|מרפסת|כביסה/;
var INFRA_SYS=[['אינסטלציה',INFRA_WET],['חשמל',null],['מיזוג אוויר',/סלון|חדר|מטבח/],['איטום',/מקלחת|אמבט|מרפסת|כביסה/],['תקשורת',/סלון|חדר/]];
var INFRA_ROOMS=['סלון','מטבח','חדר הורים','מקלחת הורים','חדר ילדים','מקלחת ילדים','שירותי אורחים','חדר כביסה','מרפסת'];
function infraItems(p){return S.infra_items.filter(function(x){return x.projectId===p.id;}).sort(function(a,b){return String(a.system).localeCompare(String(b.system),'he')||((+a.sort||0)-(+b.sort||0));});}
function infraDocs(x){return S.docs.filter(function(d){return d.infra_item_id===x.id&&(d.photo||d.link);});}
function infraMissing(x){return !x.not_relevant&&!infraDocs(x).length;}
function infraStageOk(r){
  var its=S.infra_items.filter(function(x){return x.stage_id===r.id;});
  if(its.length)return !its.some(infraMissing);
  return S.docs.some(function(d){return d.stage_id===r.id&&d.photo;});
}
function infraBySys(list){var o=[];list.forEach(function(x){var g=o.filter(function(q){return q[0]===x.system;})[0];if(!g){g=[x.system,[]];o.push(g);}g[1].push(x);});return o;}
function infraStaffHtml(p){
  var its=infraItems(p),miss=its.filter(infraMissing).length;
  var h='<div class="sec" style="margin-top:12px"><h2>תיק תשתיות</h2><button class="btn btn-accent" data-act="infratpl">'+ico('plus',20)+(its.length?'הוספה':'בניית רשימה')+'</button></div>';
  if(!its.length)return h+emptyBox('עוד אין רשימה. בוחרים חדרים ומערכות, והאפליקציה בונה את רשימת הצילומים שצריך לפני סגירת קירות.');
  var rel=its.filter(function(x){return !x.not_relevant;}).length,pub=its.filter(function(x){return x.published;}).length;
  h+='<div class="card"><div class="row1"><b>'+(rel-miss)+' מתוך '+rel+' צולמו</b>'+chip(miss?'warn':'ok',miss?'חסרים '+miss:'הכול מתועד')+'</div><div class="bar"><i style="width:'+(rel?Math.round((rel-miss)/rel*100):100)+'%"></i></div><div class="muted">'+pub+' פריטים פורסמו ללקוח</div><button class="btn btn-line" style="width:100%;margin-top:10px" data-act="infrapuball">לפרסם ללקוח את כל מה שצולם</button></div>';
  return h+infraBySys(its).map(function(g){return '<div class="sec"><h2>'+esc(g[0])+'</h2></div><div class="stack">'+g[1].map(function(x){
    var ds=infraDocs(x),st=x.stage_id?byId('sched_rows',x.stage_id):null,m=infraMissing(x);
    return '<div class="card" style="padding:12px 14px'+(x.not_relevant?';opacity:.6':'')+'"><div class="row1"><b>'+esc(x.room)+'</b>'+chip(x.not_relevant?'neutral':m?'warn':'ok',x.not_relevant?'לא רלוונטי':m?'חסר צילום':'צולם')+'</div><div class="muted">'+esc([st?'לפני: '+st.title:'',x.published?'גלוי ללקוח':''].filter(Boolean).join(' · '))+'</div>'+
      (ds.length?'<div class="docs" style="margin-top:8px">'+ds.map(infraThumb).join('')+'</div>':'')+
      '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px"><button class="btn btn-line" style="min-height:42px;font-size:15px" data-act="infraedit" data-id="'+esc(x.id)+'">עריכה</button>'+(x.not_relevant?'':'<button class="btn '+(m?'btn-accent':'btn-line')+'" style="min-height:42px;font-size:15px" data-act="infraadd" data-id="'+esc(x.id)+'">'+ico('camera',20)+' צילום</button>')+(ds.length?'<button class="btn btn-line" style="min-height:42px;font-size:15px" data-act="infrapub" data-id="'+esc(x.id)+'">'+(x.published?'להסתיר מהלקוח':'לפרסם ללקוח')+'</button>':'')+(ds.length?'':'<button class="link" data-act="infrana" data-id="'+esc(x.id)+'">'+(x.not_relevant?'כן רלוונטי':'לא רלוונטי')+'</button>')+'</div></div>';}).join('')+'</div>';}).join('');
}
function infraThumb(d){return infraThumb0(d)+(isStaff()?'<button class="link" style="font-size:13px" data-act="edit" data-e="doc" data-id="'+esc(d.id)+'">עריכה</button>':'');}
function infraThumb0(d){return d.photo?'<button class="doc" data-act="photo" data-id="'+esc(d.photo)+'"><div class="im">'+mediaTag(d.photo)+'</div><div class="tx"><div class="muted">'+fdate(d.date)+(d.note?' · '+esc(d.note):'')+'</div></div></button>':'<a class="btn btn-line" href="'+esc(/^https?:/i.test(d.link||'')?d.link:'#')+'" target="_blank" rel="noopener">קישור</a>';}
function infraClientHtml(p){
  var its=infraItems(p).filter(function(x){return infraDocs(x).length;}),sys=infraBySys(its).map(function(g){return g[0];});
  return cSec('infra','תיק תשתיות','<p class="muted" style="margin:0 4px 10px">מה עובר בקירות וברצפה, לפי חדר ומערכת. כדאי לבדוק כאן לפני שקודחים.</p>'+(its.length?
    '<div class="noprint"><div class="fld" style="margin:0 0 8px"><label class="sr" for="iq">חיפוש</label><input id="iq" type="search" placeholder="חיפוש: מקלחת, חשמל…" value="'+esc(UI.infraQ||'')+'"></div><div class="filters"><button class="fchip" data-act="infrasys" data-v="" aria-pressed="'+(!UI.infraSys)+'">הכול</button>'+sys.map(function(s){return '<button class="fchip" data-act="infrasys" data-v="'+esc(s)+'" aria-pressed="'+(UI.infraSys===s)+'">'+esc(s)+'</button>';}).join('')+'</div></div><div id="infralist">'+infraListHtml(p)+'</div><button class="btn btn-navy noprint" style="width:100%;margin-top:12px" data-act="infraprint">הורדה כ-PDF</button>':emptyBox('התיק יתמלא במהלך העבודה.')));
}
function infraListHtml(p){
  if(!p)return '';
  var q=String(UI.infraQ||'').trim(),its=infraItems(p).filter(function(x){return infraDocs(x).length&&(!UI.infraSys||x.system===UI.infraSys)&&(!q||(x.system+' '+x.room+' '+(x.note||'')).indexOf(q)>=0);});
  if(!its.length)return '<p class="muted" style="margin:10px 4px">לא נמצא. נסה חדר או מערכת אחרת.</p>';
  return infraBySys(its).map(function(g){return '<h3 style="margin:16px 4px 8px;font-size:17px">'+esc(g[0])+'</h3>'+g[1].map(function(x){return '<div class="card" style="margin-bottom:8px"><b>'+esc(x.room)+'</b><div class="docs" style="margin-top:8px">'+infraDocs(x).map(infraThumb).join('')+'</div></div>';}).join('');}).join('');
}
function infraEditOpen(id){var x=byId('infra_items',id);if(!x)return;form={e:'_infra',id:id};
  $('#layer').innerHTML='<div class="scrim" data-act="closeSheet"></div><form class="sheet" role="dialog" aria-modal="true" aria-labelledby="ie_h" onsubmit="return false"><h2 id="ie_h" tabindex="-1">עריכת פריט תשתית</h2>'+
  '<div class="fld"><label for="ie_s">מערכת</label><input id="ie_s" value="'+esc(x.system||'')+'"></div><div class="fld"><label for="ie_r">חדר / מקום</label><input id="ie_r" value="'+esc(x.room||'')+'"></div>'+
  '<div class="fld"><label for="ie_n">הערה</label><input id="ie_n" value="'+esc(x.note||'')+'"></div><label class="chk"><input type="checkbox" id="ie_p"'+(x.published?' checked':'')+'> לפרסם ללקוח</label>'+
  '<p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-accent" type="button" data-act="infraesave">שמור</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div></form>';pushOverlay('sheet');}
async function infraEditSave(){if(!form||form.e!=='_infra')return;var sy=$('#ie_s').value.trim(),rm=$('#ie_r').value.trim();if(!sy||!rm){ferr('חסר מערכת או חדר.');return;}
  await infraUpd(form.id,{system:sy,room:rm,note:$('#ie_n').value.trim()||null,published:$('#ie_p').checked});closeSheet();}
async function infraUpd(id,u){var r=await sb.from('infra_items').update(u).eq('id',id);if(r.error){toast('לא נשמר. נסה שוב.');return;}await loadTable('infra_items');}
async function infraPubAll(){
  var p=byId('projects',UI.projectId);if(!p)return;var ids=infraItems(p).filter(function(x){return !x.published&&infraDocs(x).length;}).map(function(x){return x.id;});
  if(!ids.length){toast('אין צילומים חדשים לפרסום.');return;}
  if(!confirm('לפרסם ללקוח '+ids.length+' פריטים עם הצילומים שלהם?'))return;
  var r=await sb.from('infra_items').update({published:true}).in('id',ids);toast(r.error?'לא פורסם. נסה שוב.':'פורסם ✓');await loadTable('infra_items');
}
function infraTplOpen(){
  var p=byId('projects',UI.projectId);if(!p)return;form={e:'_infra',pid:p.id};
  var rows=sRows(p).filter(function(r){return r.section!=='client';});
  $('#layer').innerHTML='<div class="scrim" data-act="closeSheet"></div><form class="sheet" role="dialog" aria-modal="true" aria-labelledby="it_h" onsubmit="return false"><h2 id="it_h">רשימת צילומי תשתית</h2>'+
    '<div class="fld"><label for="it_r">חדרים (שורה לכל חדר)</label><textarea id="it_r" rows="9">'+esc(INFRA_ROOMS.join('\n'))+'</textarea></div><div class="fld"><b style="font-size:15px">מערכות</b>'+INFRA_SYS.map(function(s){return '<label class="chk"><input type="checkbox" data-isys="'+esc(s[0])+'" checked> '+esc(s[0])+'</label>';}).join('')+'</div>'+
    '<div class="fld"><label for="it_s">לצלם לפני סגירת השלב</label><select id="it_s"><option value="">בלי שלב</option>'+rows.map(function(r){return '<option value="'+esc(r.id)+'">'+esc(r.title)+'</option>';}).join('')+'</select></div>'+
    '<p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-accent" type="button" data-act="infratplsave">בנה רשימה</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div></form>';
  pushOverlay('sheet');
}
async function infraTplSave(){
  if(!form||form.e!=='_infra'||form.busy)return;
  var pid=form.pid,rooms=$('#it_r').value.split('\n').map(function(x){return x.trim();}).filter(Boolean),st=$('#it_s').value||null,rows=[];
  var on=[].slice.call(document.querySelectorAll('[data-isys]:checked')).map(function(x){return x.getAttribute('data-isys');}),have=S.infra_items.filter(function(x){return x.projectId===pid;});
  INFRA_SYS.forEach(function(s){if(on.indexOf(s[0])<0)return;rooms.forEach(function(r,i){if((!s[1]||s[1].test(r))&&!have.some(function(x){return x.system===s[0]&&x.room===r;}))rows.push({project_id:pid,system:s[0],room:r,stage_id:st,sort:i});});});
  if(!rows.length){ferr('אין מה להוסיף: הכול כבר ברשימה.');return;}
  form.busy=true;var r=await sb.from('infra_items').insert(rows);if(r.error){form.busy=false;ferr('לא נשמר. נסה שוב.');return;}
  await loadTable('infra_items');closeSheet();toast('נוספו '+rows.length+' פריטים ✓');
}
/* ---------- staff: see the client area / architect area exactly as they do ----------
   The data is filtered here by the same rules the server uses. Nothing can be clicked inside. */
function previewData(role,pid){
  var p=byId('projects',pid),D={};Object.keys(S).forEach(function(k){D[k]=[];});
  var inP=function(x){return x.projectId===pid;};
  D.projects=[Object.assign({},p,{budget:null,clientPhone:null,architect_phone:null})];
  D.client_projects=[{user_id:AUTH.uid,projectId:pid,project_id:pid,access:'active'}];
  var who=S.client_projects.filter(function(c){var u=byId('profiles',c.user_id);return c.projectId===pid&&u&&u.role===role;}).map(function(c){return byId('profiles',c.user_id);})[0];
  var nm=(who&&who.name)||(role==='architect'?p.architect_name:p.client_name)||(role==='architect'?'אדריכלית':'לקוח');
  D.profiles=S.profiles.map(function(x){return x.id===AUTH.uid?Object.assign({},x,{name:nm,role:role}):x;});D.team_members=S.team_members;
  D.sched_rows=S.sched_rows.filter(function(r){return inP(r)&&r.client_visible;});
  D.resp_items=S.resp_items.filter(function(it){return inP(it)&&it.published&&respFor(it,role);});
  D.messages=S.messages.filter(function(m){return inP(m)&&(m.audience==='shared'||m.audience===role);});
  if(role==='architect'){
    D.plans=S.plans.filter(function(x){return inP(x)&&['תוכנית','היתר'].indexOf(x.kind||'תוכנית')>=0&&x.architect_visible;});
    D.docs=S.docs.filter(function(d){return inP(d)&&d.client_visible&&!d.infra_item_id;});
  }else{
    D.plans=S.plans.filter(function(x){return inP(x)&&x.client_visible;});
    D.tasks=S.tasks.filter(function(t){return inP(t)&&t.client_visible;});
    D.payments=S.payments.filter(function(x){return inP(x)&&x.client_visible;});
    D.change_requests=S.change_requests.filter(inP);
    D.infra_items=S.infra_items.filter(function(x){return inP(x)&&x.published;});
    D.docs=S.docs.filter(function(d){if(!inP(d))return false;if(d.infra_item_id){var i=byId('infra_items',d.infra_item_id);return !!(i&&i.published);}return !!d.client_visible;});
  }
  return D;
}
function previewOpen(role,pid){
  if(!isStaff()||!byId('projects',pid))return;
  var keepS=S,keepR=AUTH.role,keepN=AUTH.name,keepCP=UI.clientProject,keepQ=UI.infraQ,keepSys=UI.infraSys,html='';
  try{S=previewData(role,pid);AUTH.role=role;AUTH.name=(byId('profiles',AUTH.uid)||{}).name||'';UI.clientProject=pid;UI.infraQ='';UI.infraSys='';html=role==='architect'?vArchitect():vClient();}
  finally{S=keepS;AUTH.role=keepR;AUTH.name=keepN;UI.clientProject=keepCP;UI.infraQ=keepQ;UI.infraSys=keepSys;}
  var arch=role==='architect';
  $('#layer').innerHTML='<div class="pview" role="dialog" aria-modal="true" aria-labelledby="pv_h"><div class="pvbar"><div><b id="pv_h">'+(arch?'תצוגת אדריכלית':'תצוגת לקוח')+'</b><span>'+(arch?'כך האדריכלית רואה את הפרויקט, בלי כסף':'כך הלקוח רואה את הפרויקט')+(FIN()||arch?'':'. תשלומים לא מוצגים כאן, כי אין לך הרשאת כספים')+'</span></div><button class="btn btn-navy" data-act="closeSheet">סגירה</button></div><div class="pvbody" inert>'+html+'</div></div>';
  pushOverlay('sheet');
}
/* staff: client area tab in the project */
function clientTabHtml(p){
  var users=S.profiles.filter(function(u){return (u.role==='client'||u.role==='architect')&&S.client_projects.some(function(c){return c.user_id===u.id&&c.projectId===p.id;});});
  var pays=S.payments.filter(function(x){return x.projectId===p.id;}).sort(function(a,b){return String(a.due||'9').localeCompare(String(b.due||'9'));});
  var chg=S.change_requests.filter(function(x){return x.projectId===p.id;}).sort(function(a,b){return b.createdAt-a.createdAt;});
  var visD=S.docs.filter(function(d){return d.projectId===p.id&&d.client_visible;}).length,visP=S.plans.filter(function(d){return d.projectId===p.id&&d.client_visible;}).length;
  var openResp=S.resp_items.filter(function(it){return it.projectId===p.id&&!it.done&&respFor(it,'client');}).length;
  var h='<div class="sec" style="margin-top:12px"><h2>אזור הלקוח</h2></div>';
  h+='<div class="card"><b>מי מחובר</b><div class="muted" style="margin:4px 0">'+(users.length?users.map(function(u){return esc(u.name||'')+' ('+(u.role==='architect'?'אדריכלית':'לקוח')+')';}).join(', '):'עוד אף אחד. הלקוח נרשם באפליקציה, ואתה משייך אותו לפרויקט במסך משתמשים.')+'</div>'+
    '<div class="muted">הלקוח רואה: '+visD+' תמונות, '+visP+' מסמכים (מסמנים "להציג ללקוח" בתיעוד ובמסמכים), '+openResp+' פריטים שמחכים לו, תשלומים, פגישות שסומנו, והודעות.</div></div>';
  h+=accessHtml(p,users)+stuckHtml(p);
  h+='<div class="card" style="margin-top:10px"><b>שליחה בוואטסאפ</b><div class="muted" style="margin:4px 0 10px">'+(p.clientPhone?'לקוח: <span class="ltr">'+esc(p.clientPhone)+'</span>':'אין טלפון לקוח')+' · '+(p.architect_phone?'אדריכלית: '+esc(p.architect_name||'')+' <span class="ltr">'+esc(p.architect_phone)+'</span>':'אין טלפון אדריכלית')+' (בעריכת הפרויקט)</div>'+
    '<div class="grid2"><button class="btn btn-line" data-act="sendext" data-k="suppliers"'+(p.clientPhone?'':' disabled')+'>בקשת ספקים ללקוח</button><button class="btn btn-line" data-act="sendext" data-k="open_client"'+(p.clientPhone?'':' disabled')+'>מה פתוח – ללקוח</button>'+
    '<button class="btn btn-line" data-act="sendext" data-k="plans"'+(p.architect_phone?'':' disabled')+'>בקשת תוכניות לאדריכלית</button><button class="btn btn-line" data-act="sendext" data-k="open_architect"'+(p.architect_phone?'':' disabled')+'>מה פתוח – לאדריכלית</button></div></div>';
  if(FIN()){
    h+='<div class="sec"><h2>לוח תשלומים</h2>'+addBtn('payment','תשלום',p.id)+'</div>'+paymentScheduleHtml(p,pays);
  }else{
    h+='<div class="sec"><h2>אבני דרך לתשלום</h2></div>'+paymentMilestonesHtml(p);
  }
  h+='<div class="sec"><h2>בקשות שינוי מהלקוח</h2></div>';
  h+=chg.length?'<div class="stack">'+chg.map(function(c){return '<div class="item"><button class="main" data-act="edit" data-e="change" data-id="'+esc(c.id)+'"><div class="t">'+esc(c.body)+'</div><div class="muted">'+(FIN()&&c.price!=null?money(c.price)+' · ':'')+(c.client_ok===true?'הלקוח אישר':c.client_ok===false?'הלקוח דחה':'')+'</div></button>'+chip(c.status==='חדש'?'warn':c.status==='אושר'||c.status==='בוצע'?'ok':'neutral',c.status||'חדש')+'</div>';}).join('')+'</div>':emptyBox('אין בקשות. כשהלקוח יבקש שינוי, תקבל התראה ותקבע כאן מחיר – והוא יאשר באזור שלו.');
  return h;
}
/* ---------- architect area ---------- */
function vArchitect(){
  var ps=clientProjects(),p=byId('projects',UI.clientProject)||ps[0];
  var first=myFirstName();
  var h=bandHtml('שלום'+(first?', '+first:''),'פדר בניה · אזור אדריכלית',{right:'<img class="logo" src="'+LOGO+'" alt="פדר">'});
  h+='<main class="wrap cwrap">';
  if(!p)return h+'<div class="pull">'+emptyBox('עדיין לא שויך אלייך פרויקט. פדר בניה יעדכנו בקרוב.')+'</div><div style="text-align:center;margin:26px 0"><button class="link" data-act="logout">התנתקות</button></div></main>';
  if(ps.length>1)h+='<div class="filters pull" style="margin-bottom:8px">'+ps.map(function(q){return '<button class="fchip" data-act="cproj" data-id="'+esc(q.id)+'" aria-pressed="'+(q.id===p.id)+'">'+esc(q.name)+'</button>';}).join('')+'</div>';
  var sm=hasSched(p)?sSummary(p):null;
  h+='<div class="card'+(ps.length>1?'':' pull')+'"><div class="name">'+esc(p.name)+'</div>'+(p.address?'<div class="muted">'+esc(p.address)+'</div>':'')+(sm?'<div style="margin-top:8px"><b>שבוע '+sm.cw+' מתוך '+sm.weeks+'</b></div>'+sLineHtml(sm):'')+'</div>';
  var mine=S.resp_items.filter(function(it){return it.projectId===p.id&&respFor(it,'architect');}).sort(function(a,b){return (a.done?1:0)-(b.done?1:0)||((a.week||99)-(b.week||99));});
  h+=cSec('need','כדי שנוכל להתקדם',openItemsHtml(p,mine,[],[]));
  var files=S.plans.filter(function(x){return x.projectId===p.id&&((x.kind||'תוכנית')==='תוכנית'||x.kind==='היתר');}).sort(function(a,b){return b.createdAt-a.createdAt;});
  h+=cSec('files','תוכניות עבודה','<button class="btn btn-accent" style="width:100%;margin-bottom:10px" data-act="add" data-e="plan" data-project="'+esc(p.id)+'">'+ico('plus',22)+'העלאת תוכנית / מסמך</button>'+
    (files.length?'<div class="stack">'+files.map(function(pl){return '<div class="item"><div class="ftype">'+esc(String(pl.file_type||'').toUpperCase()||'קובץ')+'</div><div class="main"><div class="t">'+esc(pl.title)+'</div><div class="muted">'+esc(pl.kind||'')+' · '+esc(fdate(String(pl.created_at||'').slice(0,10)))+'</div></div><button class="btn btn-navy" style="min-height:42px;font-size:15px" data-act="openplan" data-id="'+esc(pl.id)+'">פתח</button></div>';}).join('')+'</div>':emptyBox('עוד אין תוכניות בפרויקט.')));
  if(sm)h+=cSec('stages','שלבים והשבוע הקרוב',clientStagesHtml(p,sm));
  h+=cSec('msg','הודעות',msgsHtml(p.id));
  h+='<div style="text-align:center;margin:26px 0 90px"><button class="link" data-act="logout">התנתקות</button></div>';
  return h+'</main>';
}
/* ---------- accountant: month filter + export ---------- */
function accMonths(){var m={};S.expenses.forEach(function(x){if(x.date)m[String(x.date).slice(0,7)]=1;});return Object.keys(m).sort().reverse();}
function accList(){return S.expenses.filter(expFilt).filter(function(x){return !UI.accMonth||String(x.date||'').slice(0,7)===UI.accMonth;});}
function vAccountant(){
  var list=accList();
  var h=bandHtml('הוצאות','פדר בניה · רואה חשבון',{right:'<img class="logo" src="'+LOGO+'" alt="פדר">'});
  var ms=accMonths();
  h+='<main class="wrap"><div class="card pull stat"><div class="k">סה״כ הוצאות'+(UI.expProject?' בפרויקט':'')+(UI.accMonth?' · '+esc(UI.accMonth.split('-').reverse().join('/')):'')+'</div><div class="v">'+money(sum(list))+'</div><div class="muted">'+list.length+' קבלות</div></div>'+
    '<div class="grid2" style="margin-top:14px;align-items:end"><div>'+projSelect('eproj','expProject')+'</div><div class="fld"><label for="accm">חודש</label><select id="accm" data-sel="accMonth"><option value="">כל החודשים</option>'+ms.map(function(m){return '<option value="'+m+'"'+(UI.accMonth===m?' selected':'')+'>'+m.split('-').reverse().join('/')+'</option>';}).join('')+'</select></div></div>'+
    '<button class="btn btn-navy" style="width:100%;margin-bottom:12px" data-act="accexport">'+ico('report',20)+' ייצוא לאקסל</button>';
  h+=list.length?'<div class="stack">'+sortExp(list).map(expRowRO).join('')+'</div>':emptyBox('אין הוצאות להצגה.');
  return h+'<div style="text-align:center;margin:26px 0 8px"><button class="link" data-act="logout">התנתקות</button></div></main>';
}
function accExport(){
  try{sb.rpc('log_event',{kind:'export'});}catch(e){}
  var list=sortExp(accList());
  var rows=[['תאריך','ספק / על מה','סכום','אמצעי תשלום','פרויקט','הערה','קישור לקבלה']];
  list.forEach(function(x){rows.push([x.date||'',x.vendor||'',x.amount==null?'':x.amount,x.pay||'',pname(x.projectId),x.note||'',x.photo&&PHOTO[x.photo]?PHOTO[x.photo]:'']);});
  rows.push(['','סה״כ',sum(list),'','','','']);
  var csv='﻿'+rows.map(function(r){return r.map(function(c){c=String(c==null?'':c);return /[",\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;}).join(',');}).join('\r\n');
  var blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='הוצאות פדר בניה'+(UI.accMonth?' '+UI.accMonth:'')+'.csv';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);
}

/* ---------- Amit-style gantt: weekly targets + responsibilities ---------- */
var RESP_GRP=[['client','באחריות הלקוח'],['client_supply','אספקות באחריות הלקוח'],['architect','באחריות האדריכלית'],['office','באחריות מוישי']];
function respGrpName(g){for(var i=0;i<RESP_GRP.length;i++)if(RESP_GRP[i][0]===g)return RESP_GRP[i][1];return g||'';}
function sRows(p){return S.sched_rows.filter(function(r){return r.projectId===p.id;}).sort(function(a,b){return (a.section===b.section?0:(a.section==='client'?1:-1))||((+a.sort||0)-(+b.sort||0))||(a.createdAt-b.createdAt);});}
function sResp(p){return S.resp_items.filter(function(r){return r.projectId===p.id;}).sort(function(a,b){return ((+a.sort||0)-(+b.sort||0))||(a.createdAt-b.createdAt);});}
function hasSched(p){return !!p.sched_start||S.sched_rows.some(function(r){return r.projectId===p.id;});}
function sunday(d){return new Date(d.getFullYear(),d.getMonth(),d.getDate()-d.getDay());}
function sWeeks(p){var m=+p.sched_weeks||0;S.sched_rows.forEach(function(r){if(r.projectId===p.id)sWeeksOf(r).forEach(function(w){if(w>m)m=w;});});return Math.max(1,Math.min(80,m||5));}
function sStart(p){return pd(p.sched_start)||pd(todayStr());}
function sWeekStart(p,w){var s=sunday(sStart(p));return new Date(s.getFullYear(),s.getMonth(),s.getDate()+(w-1)*7);}
function sWeekLabel(p,w){var a=sWeekStart(p,w),st=sStart(p);if(w===1&&st>a)a=st;var e=sWeekStart(p,w);e=new Date(e.getFullYear(),e.getMonth(),e.getDate()+5);return a.getDate()+'/'+(a.getMonth()+1)+'–'+e.getDate()+'/'+(e.getMonth()+1);}
function bd(x){return '<bdi dir="ltr">'+esc(x)+'</bdi>';}
function sCurWeek(p){var t=pd(todayStr()),s=sunday(sStart(p));return Math.floor((t-s)/(7*864e5))+1;}
function sDayFrac(){var d=new Date().getDay();return Math.min(1,(d+1)/6);}
function sTargets(r){var o=r.targets&&typeof r.targets==='object'?r.targets:{};return o;}
function sWeeksOf(r){return Object.keys(sTargets(r)).map(Number).filter(function(x){return x>0;}).sort(function(a,b){return a-b;});}
function sTargetAt(r,w){var t=sTargets(r),best=0;Object.keys(t).forEach(function(k){if(+k<=w&&t[k]!=null&&+t[k]>best)best=+t[k];});return best;}
function sHasPct(r){var t=sTargets(r);return Object.keys(t).some(function(k){return t[k]!=null&&t[k]!=='';});}
function sRowState(p,r){
  var cw=sCurWeek(p),ws=sWeeksOf(r);
  if(r.section==='client'){
    var first=ws[0]||0,done=!!r.done;
    return {late:!done&&first&&first<cw,done:done,due:!done&&first===cw};
  }
  var act=stagePct(r);
  if(!sHasPct(r)){var last=ws[ws.length-1]||0;return {late:act<100&&last&&last<cw,done:act>=100,act:act,exp:last&&last<cw?100:0};}
  var expPrev=sTargetAt(r,cw-1),expCur=sTargetAt(r,cw),exp=Math.round(expPrev+(expCur-expPrev)*sDayFrac());
  return {late:act<expPrev||(expCur>expPrev&&act<exp-20),done:act>=100,act:act,exp:exp,expCur:expCur};
}
function respLate(p,it){var cw=sCurWeek(p);return !it.done&&((it.due&&it.due<todayStr())||(it.week&&it.week<cw)||(it.urgent&&(!it.week||it.week<=cw)&&cw>1));}

/* ---------- living gantt: calculated progress, dependencies, forecast ---------- */
function stageTasks(r){return S.tasks.filter(function(t){return t.stage_id===r.id;});}
function taskProgress(t){
  if(t.status==='הושלם')return t.evidence_required&&!t.approved_at?0.8:1;
  if(t.status==='בתהליך')return 0.5;
  return 0;
}
function stageCalc(r){
  var ts=stageTasks(r);
  if(!ts.length)return null;
  var w=0,sum=0;
  ts.forEach(function(t){var tw=Math.max(0.1,Number(t.weight)||1);w+=tw;sum+=tw*taskProgress(t);});
  return {pct:w?Math.round(sum/w*100):0,tasks:ts.length,waiting:ts.filter(function(t){return t.status==='הושלם'&&t.evidence_required&&!t.approved_at;}).length};
}
function stagePct(r){
  if(r.progress_mode==='manual'&&r.manual_pct!=null)return Math.max(0,Math.min(100,Number(r.manual_pct)||0));
  var c=stageCalc(r);
  if(c)return r.status==='done'?100:Math.min(99,c.pct);
  if(r.done||r.status==='done')return 100;
  var cp=checkPct(r);if(cp!=null)return cp;
  return Math.max(0,Math.min(100,Number(r.actual)||0));
}
function checkList(r){return r&&Array.isArray(r.checklist)?r.checklist:[];}
function checkPct(r){var c=checkList(r);if(!c.length)return null;var s=0;c.forEach(function(x){s+=(+x.s||0)*50;});return Math.round(s/c.length);}
var CK_LAB=['לא התחיל','חצי','בוצע'];
function checkHtml(list,pre){return '<div class="ckl" id="'+pre+'ckl">'+list.map(function(x,i){var st=+x.s||0;return '<div class="ckr"><span>'+esc(x.t)+'</span><button type="button" class="ckb ck'+st+'" data-act="ckcyc" data-v="'+i+'" aria-label="'+esc(x.t)+': '+CK_LAB[st]+'">'+CK_LAB[st]+'</button><button type="button" class="ckx" data-act="ckdel" data-v="'+i+'" aria-label="מחק '+esc(x.t)+'">✕</button></div>';}).join('')+
  '<div class="ckadd"><label class="sr" for="'+pre+'ckn">פריט חדש</label><input id="'+pre+'ckn" placeholder="פריט ביצוע חדש, למשל: צנרת מים" autocomplete="off"><button type="button" class="btn btn-line" data-act="ckadd">הוסף</button></div></div>';}
function ckRefresh(){var b=$('#srckwrap');if(!b||!form)return;b.innerHTML=checkHtml(form.ck,'sr');var cp=form.ck.length?Math.round(form.ck.reduce(function(a,x){return a+(+x.s||0)*50;},0)/form.ck.length):null;
  var rg=$('#sr_act'),o=$('#sr_av');if(cp!=null&&rg){rg.value=cp;rg.disabled=true;if(o)o.textContent=cp+'%';}else if(rg)rg.disabled=false;}
function stageConfidence(p,r){
  var c=stageCalc(r);
  if(r.progress_mode==='manual')return 'נמוך';
  if(!c)return 'נמוך';
  var upd=weeklyUpdate(p);
  if(c.waiting)return 'בינוני';
  return upd&&upd.status==='approved'?'גבוה':'בינוני';
}
function stageDeps(r){return (S.stage_dependencies||[]).filter(function(d){return d.stage_id===r.id;});}
function stageBlockedByDep(r){
  return stageDeps(r).some(function(d){
    var dep=byId('sched_rows',d.depends_on_stage_id);
    if(!dep)return false;
    if(d.kind==='start_after_pct')return stagePct(dep)<(Number(d.after_pct)||100);
    return stagePct(dep)<100;
  });
}
function weekStartDate(p,w){return sWeekStart(p,Math.max(1,w));}
function forecastHtml(p,sm){
  if(!sm)return '';
  var plannedEnd=weekStartDate(p,sm.weeks);plannedEnd.setDate(plannedEnd.getDate()+5);
  var delayWeeks=sm.lateStages&&sm.lateStages.length?Math.max.apply(null,sm.lateStages.map(function(r){return Math.max(0,sm.cw-(sWeeksOf(r).slice(-1)[0]||sm.cw));})):0;
  var from=new Date(plannedEnd);from.setDate(from.getDate()+delayWeeks*7);
  var to=new Date(from);to.setDate(to.getDate()+7);
  var fmt=function(d){return d.toLocaleDateString('he-IL',{day:'numeric',month:'long'});};
  var contract=p.contract_target_date?fdate(p.contract_target_date):(p.sched_goal||'');
  return '<div class="muted" style="margin-top:6px">תחזית סיום: <b>'+fmt(from)+'–'+fmt(to)+'</b>'+(contract?' · יעד חוזה: '+esc(contract):'')+(sm.block.length?' · סיבה: '+esc(sm.block.slice(0,2).join(', ')):'')+'</div>';
}
function currentWeekStartStr(){var d=sunday(new Date());return ymd(d);}
function weeklyUpdate(p){
  var ws=currentWeekStartStr();
  return (S.weekly_updates||[]).filter(function(u){return u.projectId===p.id&&String(u.week_start).slice(0,10)===ws;})[0]||null;
}
function weeklyDue(){
  var d=new Date();
  return d.getDay()===4&&d.getHours()>=15||d.getDay()===5||d.getDay()===6;
}
function weeklyUpdateHtml(p){
  var u=weeklyUpdate(p),sm=sSummary(p);
  var done=S.tasks.filter(function(t){return t.projectId===p.id&&t.status==='הושלם'&&(t.completed_at||t.done_at)&&Date.parse(t.completed_at||t.done_at)>=+sunday(new Date());});
  var blocked=S.tasks.filter(function(t){return t.projectId===p.id&&t.blocked_reason&&t.status!=='הושלם';});
  var exceptions=sm?sm.block:[];
  var h='<div class="card" style="margin-top:10px"><div class="row1"><b>עדכון שבועי</b>'+(u?chip(u.status==='approved'?'ok':'warn',u.status==='approved'?'אושר על ידי מוישי':'טיוטה'):chip(weeklyDue()?'warn':'neutral',weeklyDue()?'מחכה למוישי · חמישי אחר הצהריים':'יתעדכן בחמישי אחר הצהריים'))+'</div>';
  h+='<div class="muted" style="margin-top:6px">הושלם השבוע: '+done.length+' משימות · נתקע: '+blocked.length+' · טיפול אמתי: '+exceptions.length+'</div>';
  if(exceptions.length)h+='<div class="blk">טיפול אמתי: '+esc(exceptions.slice(0,4).join(', '))+'</div>';
  h+='<button class="btn btn-navy" style="width:100%;margin-top:10px" data-act="weeklyopen">פתח עדכון שבועי</button></div>';
  return h;
}
function paymentStatusName(x){
  var m={future:'עתידי',ready_to_request:'מוכן לבקשה',sent_to_client:'נשלח ללקוח',approved:'אושר',partially_paid:'שולם חלקית',paid:'שולם',overdue:'באיחור',cancelled:'בוטל'};
  if(x.paid)return 'שולם';
  if(!x.paid&&x.due&&x.due<todayStr()&&x.status!=='cancelled')return (x.amount_paid?'שולם חלקית · ':'')+'באיחור';
  return m[x.status]||'פתוח';
}
function paymentScheduleHtml(p,pays){
  pays=pays||S.payments.filter(function(x){return x.projectId===p.id;});
  if(!pays.length)return emptyBox('עוד אין לוח תשלומים. הלקוח יראה כאן מה שולם ומה הבא.');
  var tot=sum(pays.filter(function(x){return x.status!=='cancelled';}).map(function(x){return {amount:x.amount};}));
  var paid=sum(pays.map(function(x){return {amount:x.paid?x.amount:(x.amount_paid||0)};}));
  var ready=pays.filter(function(x){return x.status==='ready_to_request';}).length;
  var late=pays.filter(function(x){return !x.paid&&x.due&&x.due<todayStr();}).length;
  var h='<div class="card" style="margin-bottom:8px"><div class="row1"><span>שולם '+money(paid)+' מתוך '+money(tot)+'</span><b>נשאר '+money(Math.max(0,tot-paid))+'</b></div><div class="muted">מוכן לבקשה: '+ready+' · באיחור: '+late+'</div></div>';
  h+='<div class="stack">'+pays.map(function(x){
    var stage=x.stage_id?byId('sched_rows',x.stage_id):null;
    return '<div class="item"><button class="main" data-act="edit" data-e="payment" data-id="'+esc(x.id)+'"><div class="t">'+esc(x.title)+'</div><div class="muted">'+esc([stage?stage.title:'',x.due?fdate(x.due):'',x.external_ref?'אסמכתא '+x.external_ref:'',x.sync_status==='conflict'?'סתירה מול מערכת הכספים':''].filter(Boolean).join(' · '))+'</div></button><b>'+money(x.amount)+'</b>'+chip(x.paid?'ok':x.status==='ready_to_request'||x.due<todayStr()?'warn':'neutral',paymentStatusName(x))+'</div>';
  }).join('')+'</div>';
  return h;
}
function paymentMilestonesHtml(p){
  var rows=sRows(p).filter(function(r){return r.milestone||r.payment_trigger;});
  if(!rows.length)return emptyBox('אין אבני דרך לתשלום בפרויקט. סכומים וסטטוס תשלום זמינים רק לאמתי ולאבי.');
  return '<div class="stack">'+rows.map(function(r){
    var pct=stagePct(r);
    return '<div class="item"><div class="main"><div class="t">'+esc(r.title)+'</div><div class="muted">'+(pct>=100?'אבן הדרך הושלמה · ממתין לטיפול אמתי/אבי':'אבן דרך · '+pct+'%')+'</div></div>'+chip(pct>=100?'ok':'neutral',pct>=100?'הושלם':'בתהליך')+'</div>';
  }).join('')+'</div><div class="muted" style="margin-top:6px">בלי סכום, יתרה או סטטוס תשלום.</div>';
}

/* summary for overview / CEO dashboard */
function sSummary(p){
  var rows=sRows(p),con=rows.filter(function(r){return r.section!=='client';}),cw=sCurWeek(p);
  if(!con.length)return null;
  var act=0,exp=0,wsum=0;con.forEach(function(r){var st=sRowState(p,r),w=Math.max(0.1,Number(r.weight)||1);wsum+=w;act+=w*(st.act||0);exp+=w*Math.min(100,st.exp||0);});
  act=wsum?Math.round(act/wsum):0;exp=wsum?Math.round(exp/wsum):0;
  var now=con.filter(function(r){var t=sTargets(r);return t[cw]!==undefined&&stagePct(r)<100&&!stageBlockedByDep(r);}).map(function(r){return r.title;});
  var lateStages=con.filter(function(r){return sRowState(p,r).late;});
  var confidence=con.some(function(r){return stageConfidence(p,r)==='נמוך';})?'נמוך':(con.some(function(r){return stageConfidence(p,r)==='בינוני';})?'בינוני':'גבוה');
  var block=[],seen={};function addB(x,k){k=k||x;if(seen[k])return;seen[k]=1;block.push(x);}
  con.forEach(function(r){if(sRowState(p,r).late)addB(r.title);if(r.blocker&&stagePct(r)<100)addB(r.title+' (חסום: '+r.blocker+')',r.title);});
  sResp(p).forEach(function(it){if(respLate(p,it))addB(it.item+' ('+respGrpName(it.grp).replace('באחריות ','').replace('אספקות באחריות הלקוח','אספקה של הלקוח')+')',it.item);});
  rows.filter(function(r){return r.section==='client';}).forEach(function(r){if(sRowState(p,r).late)addB(r.title);});
  var next=con.filter(function(r){return sTargets(r)[cw+1]!==undefined&&stagePct(r)<100;}).map(function(r){return r.title;});
  return {act:act,exp:exp,late:block.length>0,now:now,block:block,next:next,cw:cw,weeks:sWeeks(p),lateStages:lateStages,confidence:confidence};
}
function sLineHtml(sm){
  if(!isStaff())return '<div class="sline" role="img" aria-label="ביצוע '+sm.act+' אחוז"><i style="width:'+Math.max(2,sm.act)+'%"></i></div><div class="muted" style="margin-top:6px">'+sm.act+'% בוצע</div>';
  return '<div class="sline" role="img" aria-label="ביצוע '+sm.act+' אחוז, מתוכנן להיום '+sm.exp+' אחוז"><i class="'+(sm.act<sm.exp?'late':'')+'" style="width:'+Math.max(2,sm.act)+'%"></i><b style="inset-inline-start:'+Math.min(99,sm.exp)+'%"></b></div>'+
    '<div class="slegend"><span>הפס = ביצוע בפועל</span><span>הקו = איפה צריך להיות היום</span></div>';
}
/* the grid (Amit's layout) */
function sGrid(p,opts){
  opts=opts||{};var W=sWeeks(p),cw=sCurWeek(p),rows=sRows(p);
  var cols='grid-template-columns:minmax('+(opts.compact?'130px':'240px')+',1.6fr) repeat('+W+',minmax('+(opts.compact?'58px':'96px')+',1fr))';
  var h='<div class="sgrid'+(opts.compact?' compact':'')+'" style="--w:'+W+'"><div class="sgr sgh" style="'+cols+'"><div>משימה</div>';
  for(var w=1;w<=W;w++)h+='<div class="'+(w===cw?'cur':'')+'"><b>'+(opts.compact?'ש׳'+w:'שבוע '+w)+(w===cw?(opts.compact?' היום':' · היום'):'')+'</b><span>'+bd(opts.compact?sWeekLabel(p,w).split('–')[0]:sWeekLabel(p,w))+'</span></div>';
  h+='</div>';
  [['contractor','עבודות קבלן'],['client','באחריות הלקוח, האדריכלית ומפקח הבנייה – לתיאום מול ספקים חיצוניים']].forEach(function(sec){
    var list=rows.filter(function(r){return (r.section==='client'?'client':'contractor')===sec[0];});
    if(!list.length&&opts.compact)return;
    h+='<div class="sgsec">'+esc(sec[1])+'</div>';
    list.forEach(function(r){
      var st=sRowState(p,r),t=sTargets(r);
      h+='<'+(opts.edit?'button type="button" data-act="sedit" data-id="'+esc(r.id)+'"':'div')+' class="sgr" style="'+cols+'"><div class="sgt"><span>'+esc(r.title)+'</span>'+''+(r.section==='client'?'':'<small>'+stagePct(r)+'%'+''+(stageBlockedByDep(r)&&stagePct(r)<100?' · '+(opts.compact?'ממתין':'מחכה לשלב קודם'):'')+'</small>')+(r.blocker&&stagePct(r)<100&&(isStaff()||!opts.compact)?'<em class="sblkm">חסום: '+esc(r.blocker)+(r.blocker_owner?' · '+esc(r.blocker_owner):'')+(r.blocker_due?' · עד '+esc(fdate(r.blocker_due)):'')+'</em>':'')+'</div>';
      for(var w=1;w<=W;w++){
        var has=Object.prototype.hasOwnProperty.call(t,String(w)),cell='';
        if(has){
          if(r.milestone)cell='<span class="sstar" aria-label="אבן דרך">★</span>';
          else if(r.section==='client')cell='<span class="sout'+(st.done?' ok':st.late?' late':'')+'">'+(st.done?'בוצע ✓':st.late?'באיחור':(r.urgent?'מיידי':''))+'</span>';
          else{
            var tv=t[w],lab=tv==null||tv===''?'':tv+'%';
            if(w<=cw&&tv!=null&&tv!=='')lab=stagePct(r)>=100?'✓ 100%':st.act+'%';
            var lateCell=st.late&&w<=cw;
            cell='<span class="sbar2'+(lateCell?' late':'')+(w>cw?' fut':'')+'" dir="ltr">'+esc(lab)+'</span>';
          }
        }
        h+='<div class="'+(w===cw?'cur':'')+'">'+(w===cw?'<i class="stl" aria-hidden="true" style="inset-inline-start:'+Math.round(sDayFrac()*100)+'%"></i>':'')+cell+'</div>';
      }
      h+='</'+(opts.edit?'button':'div')+'>';
    });
  });
  if(!opts.compact)h+='<div class="sglegend"><span><i class="lg1"></i>עבודות קבלן (המספר = מה שתוכנן לסוף השבוע)</span><span><i class="lg2"></i>מפגר מול התכנון</span><span><i class="lg3"></i>לקוח / אדריכלית / מפקח</span><span><i class="lg4"></i>היום</span><span><i class="lg5"></i>אבן דרך</span></div>';
  return h+'</div>';
}
function sWeeklyHtml(p){
  var W=sWeeks(p),rows=sRows(p),resp=sResp(p),cw=sCurWeek(p);
  var h='<div class="swk"><div class="swr swh"><div>שבוע</div><div>תאריכים</div><div>עבודות קבלן ותכנון</div><div>באחריות הלקוח, האדריכלית ומפקח הבנייה</div><div>נדרש לקראת השבוע הבא</div></div>';
  for(var w=1;w<=W;w++){
    var con=rows.filter(function(r){return r.section!=='client'&&Object.prototype.hasOwnProperty.call(sTargets(r),String(w));}).map(function(r){var v=sTargets(r)[w];return esc(r.title)+(v!=null&&v!==''?' '+v+'%':'');});
    var cli=rows.filter(function(r){return r.section==='client'&&Object.prototype.hasOwnProperty.call(sTargets(r),String(w));}).map(function(r){return esc(r.title)+(r.urgent?' – מיידי':'')+(r.done?' ✓':'');});
    var cliT=rows.filter(function(r){return r.section==='client'&&Object.prototype.hasOwnProperty.call(sTargets(r),String(w));}).map(function(r){return r.title;});
    resp.filter(function(it){return it.week===w&&(it.grp==='client'||it.grp==='architect')&&cliT.indexOf(it.item)<0;}).forEach(function(it){cli.push(esc(it.item)+(it.done?' ✓':''));});
    var nxt=resp.filter(function(it){return it.week===w+1&&!it.done;}).map(function(it){return esc(it.item)+(it.note?' ('+esc(it.note)+')':'');});
    h+='<div class="swr'+(w===cw?' cur':'')+'"><div data-label="שבוע"><b>שבוע '+w+'</b>'+(w===cw?'<br><span class="chip c-warn">השבוע</span>':'')+'</div><div data-label="תאריכים" class="ltr">'+bd(sWeekLabel(p,w))+'</div><div data-label="עבודות קבלן ותכנון">'+(con.join('<br>')||'—')+'</div><div data-label="באחריות הלקוח, האדריכלית ומפקח הבנייה">'+(cli.join('<br>')||'—')+'</div><div data-label="נדרש לקראת השבוע הבא">'+(nxt.join('<br>')||'—')+'</div></div>';
  }
  return h+'</div>';
}
function sRespHtml(p,edit){
  var items=sResp(p),h='';
  RESP_GRP.forEach(function(g){
    var list=items.filter(function(it){return it.grp===g[0];});
    if(!list.length&&!edit)return;
    var open=list.filter(function(it){return !it.done;}).length;
    h+='<section class="rsec"><div class="rsech"><h3>'+esc(g[1])+'</h3>'+(edit&&open&&(g[0]==='client'||g[0]==='client_supply'||g[0]==='architect')?'<button class="btn btn-line rsend" data-act="respsend" data-g="'+g[0]+'">'+ico('send',18)+' שלח בוואטסאפ מה פתוח ('+open+')</button>':'')+'</div>';
    h+='<div class="rtw"><div class="rrow rhd"><div>פריט</div><div>הערה</div><div>שלב וזמן בגאנט</div><div>מצב</div><div>בוצע</div></div>';
    h+=list.map(function(it){
      var late=respLate(p,it),stg=[it.stage,it.week?'שבוע '+it.week:''].filter(Boolean).join(' · ');
      return '<div class="rrow">'+(edit?'<button class="rmain" data-act="edit" data-e="resp" data-id="'+esc(it.id)+'">':'<div class="rmain">')+'<b>'+esc(it.item)+'</b>'+(it.urgent?'<em class="urg">מיידי</em>':'')+(it.reply?'<span class="muted rrep">תשובה: '+esc(it.reply)+'</span>':'')+(edit?'</button>':'</div>')+
        '<div class="muted">'+esc(it.note||'')+'</div><div>'+esc(stg)+'</div><div>'+(it.done?chip('ok','בוצע'):late?chip('warn','באיחור'):chip('neutral','פתוח'))+'</div>'+
        '<div>'+(edit?'<label class="chk" style="margin:0"><input type="checkbox" data-respdone="'+esc(it.id)+'"'+(it.done?' checked':'')+'> בוצע</label>':(it.done?'✓':''))+'</div></div>';
    }).join('');
    if(edit)h+='<button class="link rsadd" data-act="add" data-e="resp" data-grp="'+g[0]+'" data-project="'+esc(p.id)+'">+ פריט חדש</button>';
    h+='</div></section>';
  });
  return h||emptyBox('עוד אין פריטי אחריות.');
}
/* project tab */
function schedTabHtml(p){
  var h='';
  if(!hasSched(p)){
    h+='<div class="sec" style="margin-top:12px"><h2>גאנט</h2></div>';
    h+='<div class="card gintro"><b>גאנט שבועי</b><p class="muted" style="margin:6px 0 12px">עמודה לכל שבוע, כמה אחוז מתוכנן לסוף כל שבוע, חלק ללקוח ולאדריכלית, ורשימת אחריות, אספקות והזמנות.</p>'+
      '<div class="grid2"><button class="btn btn-accent" data-act="snew" data-tpl="0">גאנט חדש</button><button class="btn btn-navy" data-act="snew" data-tpl="1">מתבנית (שמריהו נורדאו)</button></div></div>';
    if(gItems(p).length)h+='<div class="card" style="margin-top:14px"><b>יש לוח זמנים ישן</b><div class="muted" style="margin:6px 0 10px">אפשר להמיר אותו למבנה גאנט אחד, בלי למחוק את הישן.</div><button class="btn btn-navy" data-act="sconvert">המר לגאנט</button></div><div style="margin-top:18px">'+ganttHtml(p)+'</div>';
    return h;
  }
  var sm=sSummary(p);
  h+='<div class="sec" style="margin-top:12px"><h2>גאנט</h2><button class="btn btn-accent" data-act="sopen">'+ico('gantt',20)+'מסך מלא</button></div>';
  if(isStaff())h+='<div class="gedit"><button class="btn btn-line" data-act="sedit">'+ico('plus',20)+'שלב חדש</button><button class="btn btn-line" data-act="sweek">'+ico('plus',20)+'שבוע</button><button class="btn btn-line" data-act="sset">שבועות ותאריכים</button></div>';
  if(sm)h+='<div class="card" style="margin-bottom:10px"><div class="row1"><b>שבוע '+sm.cw+' מתוך '+sm.weeks+'</b>'+(sm.late?chip('warn','מפגר'):chip('ok','בזמן'))+'</div>'+sLineHtml(sm)+
    (sm.now.length?'<div style="margin-top:6px">עכשיו: '+esc(sm.now.slice(0,4).join(', '))+'</div>':'')+(sm.block.length?'<div class="blk">מעכב ('+sm.block.length+'): '+esc(sm.block.slice(0,4).join(', '))+'</div>':'')+'<div class="muted" style="margin-top:6px">התקדמות '+sm.act+'%</div>'+forecastHtml(p,sm)+'</div>'+weeklyUpdateHtml(p);
  h+='<div class="sgwrap">'+sGrid(p,{compact:true,edit:true})+'</div>';
  var openResp=sResp(p).filter(function(it){return !it.done;}).length;
  h+='<button class="card" style="margin-top:10px;width:100%;text-align:start;display:flex;justify-content:space-between;align-items:center;cursor:pointer" data-act="sopen" data-st="resp"><span><b>אחריות, אספקות והזמנות</b><br><span class="muted">'+openResp+' פריטים פתוחים</span></span><span class="link">פתח</span></button>';
  if(gItems(p).length)h+='<details style="margin-top:14px"><summary class="link">לוח הזמנים הישן</summary>'+ganttHtml(p)+'</details>';
  return h;
}
/* full screen */
function vSched(){
  var p=byId('projects',UI.projectId);if(!p){UI.view='projects';return vProjects();}
  var tab=UI.schedTab||'time',sm=sSummary(p);
  var h='<div class="sfull"><header class="shead noprint"><div class="shead-in"><button class="backlink" data-act="sback">'+ico('back',20)+'חזרה לפרויקט</button>'+
    '<div class="stitle"><span class="muted2">פרויקט</span><b>'+esc(p.name)+'</b></div>'+
    '<nav class="stabs" aria-label="תצוגות גאנט">'+[['time','לוח זמנים'],['week','פירוט שבועי'],['resp','אחריות ואספקות']].map(function(t){return '<button data-act="stab" data-v="'+t[0]+'" aria-pressed="'+(tab===t[0])+'">'+t[1]+'</button>';}).join('')+'</nav>'+
    '<div class="sbtns">'+(tab==='resp'?'<button class="btn btn-line" data-act="add" data-e="resp" data-project="'+esc(p.id)+'">+ פריט</button>':'<button class="btn btn-line" data-act="sedit">+ שלב</button><button class="btn btn-line" data-act="sweek">+ שבוע</button>'+(S.payments.some(function(x){return x.projectId===p.id;})?'<button class="btn btn-line" data-act="sfrompay">שלבים מלוח התשלומים</button>':''))+'<button class="btn btn-line" data-act="sset">הגדרות</button><button class="btn btn-accent" data-act="sprint">הדפס / PDF</button></div></div></header>';
  h+='<main class="swrap noprint"><div class="sinfo"><div><h1>לוח זמנים – '+esc(p.name)+'</h1><div class="muted">'+sWeeks(p)+' שבועות · שבוע 1: '+bd(sWeekLabel(p,1))+(p.sched_goal?' · סיום מתוכנן: '+esc(p.sched_goal):'')+'</div></div>'+
    (sm?'<div class="schips">'+chip('neutral','היום: שבוע '+sm.cw+' מתוך '+sm.weeks)+(sm.block.length?chip('warn',sm.block.length+' מעכבים'):chip('ok','הכול בזמן'))+'</div>':'')+'</div>';
  if(tab==='time')h+='<div class="sgwrap big">'+sGrid(p,{edit:true})+'</div>';
  else if(tab==='week')h+='<div class="sgwrap big">'+sWeeklyHtml(p)+'</div>';
  else h+=sRespHtml(p,true);
  h+='</main>';
  h+='<div class="sprint">'+sPrintHtml(p)+'</div></div>';
  return h;
}
function sPrintHtml(p){
  var head=function(t,sub){return '<div class="sph"><div><div class="spt">'+esc(t)+'</div><div class="sps">'+esc(sub)+'</div></div><img src="icons/logo-blue.svg" alt=""></div>';};
  var sub=sWeeks(p)+' שבועות · שבוע 1: \u2066'+sWeekLabel(p,1)+'\u2069'+(p.sched_goal?' · סיום מתוכנן: '+p.sched_goal:'');
  return '<section class="spage land">'+head('לוח זמנים – '+p.name,sub)+sGrid(p,{})+'</section>'+
    '<section class="spage land">'+head('פירוט שבועי ותיאומים',p.name+' · מתוכנן לסוף כל שבוע (% מצטבר)')+sWeeklyHtml(p)+'</section>'+
    (sResp(p).length?'<section class="spage">'+head('נספח – אחריות, אספקות והזמנות',p.name+' · בהתאמה ללוח הזמנים')+sRespHtml(p,false)+'</section>':'');
}
/* settings sheet: start date, weeks, goal (also used to create from template) */
function sSetOpen(tpl){
  var p=byId('projects',UI.projectId);if(!p)return;
  form={e:'_sset',id:p.id,tpl:tpl};
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet" id="ssf" role="dialog" aria-modal="true" aria-labelledby="ss_h" novalidate onsubmit="return false"><h2 id="ss_h" tabindex="-1">'+(tpl===1?'גאנט מתבנית':tpl===0?'גאנט חדש':'הגדרות הגאנט')+'</h2>'+
    '<div class="fld"><label for="ss_s">תאריך התחלה (שבוע 1)</label><input id="ss_s" type="date" value="'+esc(p.sched_start||todayStr())+'"></div>'+
    '<div class="fld"><label for="ss_w">מספר שבועות</label><input id="ss_w" type="number" inputmode="numeric" min="1" max="80" value="'+esc(p.sched_weeks||5)+'"></div>'+
    '<div class="fld"><label for="ss_g">סיום מתוכנן (למשל: מסירת מפתח בתום שבוע 5)</label><input id="ss_g" type="text" value="'+esc(p.sched_goal||'מסירת מפתח בתום שבוע '+(p.sched_weeks||5))+'"></div>'+
    (tpl===1?'<p class="muted">ייווצרו כל השורות, הפריטים באחריות הלקוח והאדריכלית והאספקות – כמו בגאנט של שמריהו נורדאו. אחר כך אפשר לערוך הכול.</p>':'')+
    '<p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-accent" type="button" data-act="ssave">שמור</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div></form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
}
async function sSetSave(){
  if(!form||form.e!=='_sset'||form.busy)return;
  var st=$('#ss_s').value,wk=parseInt($('#ss_w').value,10)||5,goal=$('#ss_g').value.trim();
  if(!st){ferr('בחר תאריך התחלה.');return;}
  form.busy=true;var tpl=form.tpl,pid=form.id;
  var row={sched_start:st,sched_weeks:Math.max(1,Math.min(80,wk)),sched_goal:goal||null},r;
  for(var i=0;i<4;i++){r=await sb.from('projects').update(row).eq('id',pid).select('id');var m=r.error&&String(r.error.message||'').match(/Could not find the '([^']+)' column/);if(!m)break;delete row[m[1]];}
  if(r.error){form.busy=false;ferr('הגאנט לא נשמר: '+(r.error.message||'שגיאה')+'. נסה שוב.');return;}
  if(!r.data||!r.data.length){form.busy=false;ferr('הגאנט לא נשמר: אין לך הרשאה לערוך את הפרויקט הזה. פנה למוישי.');return;}
  if(tpl===1){try{await sTemplate(pid);}catch(e){}}
  await Promise.all([loadTable('projects'),loadTable('sched_rows'),loadTable('resp_items')]);
  closeSheet();toast('הגאנט נשמר ✓');if(tpl===0||tpl===1){setTimeout(function(){UI.projectId=pid;UI.view='sched';UI.schedTab='time';window.scrollTo(0,0);render();},150);}
}
var STPL={rows:[
 ['contractor','גבס',{1:70,2:100}],['contractor','ריצוף חדרים רטובים',{1:100}],['contractor','חיפוי קירות חדרים רטובים',{2:100}],['contractor','ריצוף מדרגות',{2:100}],
 ['contractor','שפכטל קומה שנייה',{2:100}],['contractor','שפכטל קומה ראשונה',{3:100}],['contractor','שיופים + צבע יד ראשונה קומה 2',{3:100}],['contractor','שיופים + צבע יד ראשונה קומה 1',{4:100}],
 ['contractor','הרכבת לוחות חשמל',{3:100}],['contractor','התקנת כלים סניטריים, חשמל לבן (שקעים ומפסקים) ורובה',{3:100}],['contractor','התקנת גופי תאורה קומה 2',{3:100}],['contractor','התקנת גופי תאורה קומה 1',{4:100}],
 ['contractor','תיקוני שפכטל + צבע שכבה אחרונה',{5:null}],['contractor','גמרים ומסירת מפתח',{5:null},{milestone:true}],
 ['client','התקנת יחידות מזגנים ומפוחים (לגבס)',{1:null},{urgent:true}],['client','תוכנית פרט גבס בסלון + סגירת תוכנית תאורה',{1:null},{urgent:true}],['client','פריסות ריצוף וחיפוי חדרים רטובים',{1:null},{urgent:true}],
 ['client','בחירת צבע',{2:null}],['client','בחירת רובה',{3:null}],['client','מדידות מטבחים',{1:null},{urgent:true}],['client','מדידות אלומיניום',{1:null},{urgent:true}],
 ['client','התקנת דלתות פנים וחוץ',{4:null}],['client','התקנת מזגנים עיליים – אחרי סיום שיוף וצבע',{4:null}],['client','התקנת אלומיניום',{4:null}]],
 resp:[
 ['client','מדידת מטבחים','','',1,1],['client','מדידות אלומיניום','','',1,1],['client','התקנת יחידות מזגנים','','גבס',1,1],['client','אלומיניום','לפני סיום צבע','התקנה',4,0],
 ['client','סורגים','','',0,0],['client','מחמם גז','','',0,0],['client','דוד שמש','במידה וצריך','',0,0],['client','תקשורת ורשת','','',0,0],['client','דלתות פנים','','התקנה',4,0],['client','דלתות חוץ','','התקנה',4,0],
 ['client','התקנת מזגנים עיליים','אחרי סיום שיוף וצבע','',0,0],['client','הספקת תעלות ניקוז','במידת הצורך','ריצוף חדרים רטובים',1,0],
 ['client_supply','שיש מדרגות','','ריצוף מדרגות',2,1],['client_supply','הספקת אביק אוטומטי','','ריצוף חדרים רטובים',1,0],['client_supply','פרופילי תאורה','','גבס',1,1],['client_supply','פרופילי ריכוך','','גבס',1,1],
 ['client_supply','פרופילי ניתוק STR','','גבס',1,1],['client_supply','סניטריים','לוודא שיש הכול','התקנת כלים סניטריים',3,0],['client_supply','גופי תאורה','','התקנת גופי תאורה',3,0],
 ['architect','בחירת רובה','','',3,0],['architect','בחירת צבע','','שפכטל וצבע',2,0],['architect','תוכנית פרט לקיר גבס בסלון','','גבס',1,1],['architect','פריסות ריצוף וחיפוי חדרים רטובים','','ריצוף חדרים רטובים',1,1],
 ['architect','סגירת תוכנית תאורה','תוכנית סופית','גבס',1,1],['architect','פריסות ריצוף מרפסות','','',0,1],
 ['office','הזמנת ואספקת מפוחים','','גבס',1,1],['office','הזמנת ואספקת פתחי שירות','כמות, מידות ומיקומים לבירור','גבס',1,0]]};
async function sTemplate(pid){
  var rows=STPL.rows.map(function(r,i){var o={project_id:pid,section:r[0],title:r[1],targets:r[2],sort:i};if(r[3])Object.assign(o,r[3]);return o;});
  var resp=STPL.resp.map(function(r,i){return {project_id:pid,grp:r[0],item:r[1],note:r[2]||null,stage:r[3]||null,week:r[4]||null,urgent:!!r[5],sort:i};});
  await sb.from('sched_rows').insert(rows);await sb.from('resp_items').insert(resp);
}
/* row editor */
function sEditPct(r){if(!r)return 0;var c=stageCalc(r);return r.progress_mode==='manual'||!c?stagePct(r):c.pct;}
function sEditTasks(r){
  var ts=r?stageTasks(r):[];if(!ts.length)return '<p class="muted" style="margin:0 0 12px">אין משימות מקושרות לשלב, ולכן האחוז ידני. מקשרים משימה לשלב בעריכת המשימה.</p>';
  return '<div class="fld"><b style="font-size:15px">משימות בשלב (האחוז מחושב מהן)</b><div class="stack" style="margin-top:6px">'+ts.map(function(t){
    var wait=t.status==='הושלם'&&t.evidence_required&&!t.approved_at;
    return '<div class="item"><div class="main"><div class="t">'+esc(t.title)+'</div><div class="muted">השפעה: '+(Number(t.weight)>1?'גדולה':'רגילה')+(t.blocked_reason?' · תקוע':'')+'</div></div>'+(wait?'<button class="btn btn-accent" type="button" style="min-height:40px;font-size:15px" data-act="tapprove" data-id="'+esc(t.id)+'">לאשר ביצוע</button>':chip(t.status==='הושלם'?'ok':'neutral',t.status))+'</div>';}).join('')+'</div></div>';
}
function sEditOpen(id){
  var p=byId('projects',UI.projectId);if(!p)return;
  var r=id?byId('sched_rows',id):null,W=sWeeks(p),t=r?sTargets(r):{};
  form={e:'_srow',id:id||null,pid:p.id,confirmDel:false,ck:JSON.parse(JSON.stringify(checkList(r)))};
  var wk='';for(var w=1;w<=W;w++){var has=Object.prototype.hasOwnProperty.call(t,String(w));wk+='<label class="swin"><span>ש׳'+w+'</span><input data-sw="'+w+'" inputmode="numeric" placeholder="—" value="'+(has?(t[w]==null?'•':esc(t[w])):'')+'" aria-label="יעד שבוע '+w+'"></label>';}
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet" id="srf" role="dialog" aria-modal="true" aria-labelledby="sr_h" novalidate onsubmit="return false"><h2 id="sr_h" tabindex="-1">'+(r?'עריכת שורה':'שורה חדשה')+'</h2>'+
    '<div class="fld"><label for="sr_t">שם *</label><input id="sr_t" value="'+esc(r?r.title:'')+'" autocomplete="off"></div>'+
    '<div class="sact"><div class="row1"><b>ביצוע בפועל</b><b id="sr_av">'+sEditPct(r)+'%</b></div><input id="sr_act" type="range" min="0" max="100" step="1" value="'+sEditPct(r)+'" aria-label="ביצוע בפועל"></div>'+
    '<div class="fld"><b style="display:block;margin-bottom:6px">רשימת ביצוע (האחוז יחושב ממנה)</b><div id="srckwrap">'+checkHtml(form.ck,'sr')+'</div></div>'+
    '<div class="sblk"><div class="fld"><label for="sr_bl">מה חוסם? (ריק אם כלום)</label><input id="sr_bl" value="'+esc(r&&r.blocker||'')+'" autocomplete="off"></div><div class="grid2"><div class="fld"><label for="sr_blo">מי מטפל</label><input id="sr_blo" value="'+esc(r&&r.blocker_owner||'')+'"></div><div class="fld"><label for="sr_bld">עד מתי</label><input id="sr_bld" type="date" value="'+esc(r&&r.blocker_due||'')+'"></div></div></div>'+
    '<div class="sopts"><label class="chk"><input type="checkbox" id="sr_cv"'+(r&&r.client_visible?' checked':'')+'> לפרסם שלב ללקוח ולאדריכלית</label>'+(r&&r.section==='client'?'<label class="chk"><input type="checkbox" id="sr_d"'+(r.done?' checked':'')+'> בוצע</label>':'<input type="checkbox" id="sr_d" hidden'+(r&&r.done?' checked':'')+'>')+'<label class="chk"><input type="checkbox" id="sr_pay"'+(r&&r.payment_trigger?' checked':'')+'> סיום השלב מפעיל תשלום</label></div>'+
    '<div class="fld"><label for="sr_n">הערה</label><input id="sr_n" value="'+esc(r&&r.note||'')+'"></div>'+
    '<details class="smore"><summary>עוד אפשרויות</summary>'+
    '<div class="grid2"><div class="fld"><label for="sr_s">חלק</label><select id="sr_s"><option value="contractor"'+(!r||r.section!=='client'?' selected':'')+'>עבודות קבלן</option><option value="client"'+(r&&r.section==='client'?' selected':'')+'>לקוח / אדריכלית / מפקח</option></select></div>'+
    '<div class="fld"><label for="sr_a">אחראי</label><select id="sr_a">'+assigneeOptions(r?r.assignee_id:'')+'</select></div></div>'+
    '<fieldset class="fld" style="border:0;padding:0;margin:0 0 12px"><legend style="font-weight:700;font-size:15px;margin-bottom:6px">מתוכנן לסוף כל שבוע (%). השאר ריק לשבוע בלי פס, • לפס בלי אחוז</legend><div class="swins">'+wk+'</div></fieldset>'+
    sEditTasks(r)+
    '<div class="grid2"><div class="fld"><label for="sr_w">השפעה על התקדמות הפרויקט</label><input id="sr_w" type="number" inputmode="decimal" min="0.1" step="0.5" value="'+esc(r&&r.weight||1)+'"></div>'+
    '<div class="fld"><label for="sr_dep">מחכה לסיום של</label><select id="sr_dep"><option value="">לא מחכה</option>'+sRows(p).filter(function(x){return !r||x.id!==r.id;}).map(function(x){var on=!!r&&stageDeps(r).some(function(d){return d.depends_on_stage_id===x.id;});return '<option value="'+esc(x.id)+'"'+(on?' selected':'')+'>'+esc(x.title)+'</option>';}).join('')+'</select></div></div>'+
    '<div class="sopts"><label class="chk"><input type="checkbox" id="sr_u"'+(r&&r.urgent?' checked':'')+'> מיידי</label><label class="chk"><input type="checkbox" id="sr_m"'+(r&&r.milestone?' checked':'')+'> אבן דרך ★</label><label class="chk"><input type="checkbox" id="sr_infra"'+(r&&r.requires_infrastructure_doc?' checked':'')+'> חובה תיעוד תשתית לפני סגירה</label><label class="chk"><input type="checkbox" id="sr_close"'+(r&&stagePct(r)>=100?' checked':'')+'> לסגור את השלב סופית</label></div>'+
    '<div class="fld"><label for="sr_manual_reason">סיבה לשינוי ידני של האחוז (חובה כשהאחוז מחושב ממשימות)</label><input id="sr_manual_reason" value="'+esc(r&&r.manual_reason||'')+'"></div>'+
    '<div class="fld"><label for="sr_infra_ex">סגירה בלי תיעוד תשתית: הסיבה</label><input id="sr_infra_ex" value="'+esc(r&&r.infrastructure_exception_reason||'')+'" placeholder="רק בחריגה"></div>'+
    '</details>'+
    '<p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-accent" type="button" data-act="ssrow">שמור</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div>'+
    (r?'<div class="fdelrow"><button class="btn btn-danger" type="button" id="fdel" data-act="sdelrow">מחק שורה</button></div>':'')+'</form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
  var rg=$('#sr_act');if(rg)rg.addEventListener('input',function(){var o=$('#sr_av');if(o)o.textContent=rg.value+'%';});
  ckRefresh();
}
async function sRowSave(){
  if(!form||form.e!=='_srow'||form.busy)return;
  var title=$('#sr_t').value.trim();if(!title){ferr('חסר שם.');return;}
  var targets={};[].slice.call(document.querySelectorAll('[data-sw]')).forEach(function(i){var v=i.value.trim();if(!v)return;var n=parseInt(v,10);targets[i.getAttribute('data-sw')]=isNaN(n)?null:Math.max(0,Math.min(100,n));});
  var ckn=$('#srckn');if(ckn&&ckn.value.trim()){form.ck.push({t:ckn.value.trim().slice(0,80),s:0});}
  var pctIn=form.ck.length?Math.round(form.ck.reduce(function(a,x){return a+(+x.s||0)*50;},0)/form.ck.length):(parseInt($('#sr_act').value,10)||0),oldRow=form.id?byId('sched_rows',form.id):null,calc=oldRow?stageCalc(oldRow):null;
  var closing=$('#sr_close').checked||(!calc&&pctIn>=100);
  var pct=closing?100:Math.min(calc?99:100,pctIn),base=calc?calc.pct:null;
  var isManual=!!calc&&(closing?base<100:pct!==Math.min(99,base)),why=$('#sr_manual_reason').value.trim();
  if(isManual&&!why){ferr(closing?'לא כל המשימות בשלב הושלמו ואושרו. כתוב סיבה לסגירה.':'האחוז מחושב מהמשימות. לשינוי ידני כתוב סיבה.');return;}
  var ex=$('#sr_infra_ex').value.trim(),now=new Date().toISOString();
  if(closing&&$('#sr_infra').checked&&!ex&&!(oldRow&&infraStageOk(oldRow))){ferr('חסר תיעוד תשתית לשלב הזה. צלם בתיק התשתיות, או כתוב סיבה לסגירה בלי תיעוד.');return;}
  var row={project_id:form.pid,title:title,section:$('#sr_s').value,assignee_id:$('#sr_a').value||null,targets:targets,actual:pct,
    weight:Math.max(0.1,Number($('#sr_w').value)||1),payment_trigger:$('#sr_pay').checked,requires_infrastructure_doc:$('#sr_infra').checked,client_visible:$('#sr_cv').checked,
    progress_mode:isManual?'manual':'calculated',manual_pct:isManual?pct:null,manual_reason:isManual?why:null,manual_by:isManual?AUTH.uid:null,manual_at:isManual?now:null,
    infrastructure_exception_reason:ex||null,infrastructure_exception_by:ex?(oldRow&&oldRow.infrastructure_exception_by||AUTH.uid):null,infrastructure_exception_at:ex?(oldRow&&oldRow.infrastructure_exception_at||now):null,
    status:closing?'done':pct>0?'in_progress':'not_started',actual_end:closing?(oldRow&&oldRow.actual_end||todayStr()):null,
    done:$('#sr_d').checked,urgent:$('#sr_u').checked,milestone:$('#sr_m').checked,note:$('#sr_n').value.trim()||null,updated_at:now,
    checklist:form.ck,blocker:$('#sr_bl').value.trim()||null,blocker_owner:$('#sr_bl').value.trim()?($('#sr_blo').value.trim()||null):null,blocker_due:$('#sr_bl').value.trim()?($('#sr_bld').value||null):null};
  if(!form.id&&window.crypto&&crypto.randomUUID)row.id=crypto.randomUUID();
  if(!form.id)row.sort=S.sched_rows.filter(function(x){return x.projectId===form.pid;}).length;
  form.busy=true;var r=await saveRow('sched_rows',row,form.id);
  if(r.error){form.busy=false;ferr(/תיעוד תשתית/.test(r.error.message||'')?'חסר תיעוד תשתית לשלב הזה.':'לא נשמר. נסה שוב.');return;}
  var sid=form.id||row.id,dep=$('#sr_dep').value,had=sid?stageDeps({id:sid}).map(function(d){return d.depends_on_stage_id;}):[];
  if(sid&&(had[0]||'')!==dep){
    if(had.length)await sb.from('stage_dependencies').delete().eq('stage_id',sid);
    if(dep){var dr=await sb.from('stage_dependencies').insert({project_id:form.pid,stage_id:sid,depends_on_stage_id:dep,kind:'finish_to_start',created_by:AUTH.uid});if(dr.error)toast('השלב נשמר, אבל לא ניתן לחבר אותו לשלב הזה.');}
    await loadTable('stage_dependencies');
  }
  await loadTable('sched_rows');closeSheet();
}
async function sRowDel(){
  if(!form||!form.id)return;var b=$('#fdel');
  if(!form.confirmDel){form.confirmDel=true;if(b)b.textContent='לחץ שוב למחיקה';return;}
  await sb.from('sched_rows').delete().eq('id',form.id);await loadTable('sched_rows');closeSheet();
}
async function respToggle(id,on){
  var r=await sb.from('resp_items').update({done:on,done_at:on?new Date().toISOString():null}).eq('id',id);
  if(r.error)toast('לא נשמר.');await loadTable('resp_items');
}
/* send open items to the client / architect on WhatsApp (opens WhatsApp with the text ready) */
function sendExt(kind,pid){
  pid=pid||UI.projectId;toast('שולח…');
  return botCall({action:'send_ext',project_id:pid,kind:kind}).then(function(r){toast(r&&r.msg?r.msg.split('\n')[0]:'נשלח');return r;},function(){toast('לא נשלח. נסה שוב.');return null;});
}
function respSend(grp){
  var p=byId('projects',UI.projectId);if(!p)return;
  if(grp==='architect'?p.architect_phone:p.clientPhone){sendExt(grp==='architect'?'open_architect':'open_client').then(function(r){if(!r||!r.ok)respSendWa(grp);});return;}
  respSendWa(grp);
}
function respSendWa(grp){
  var p=byId('projects',UI.projectId);if(!p)return;
  var list=sResp(p).filter(function(it){return !it.done&&(grp==='architect'?it.grp==='architect':(it.grp==='client'||it.grp==='client_supply'));});
  if(!list.length){toast('אין פריטים פתוחים.');return;}
  var txt='שלום, עדכון מפדר בניה לגבי '+p.name+'.\nאלה הדברים שמחכים לטיפולכם לפי לוח הזמנים:\n'+list.map(function(it,i){return (i+1)+'. '+it.item+(it.urgent?' (מיידי)':'')+(it.week?' – עד שבוע '+it.week:'')+(it.note?' – '+it.note:'');}).join('\n')+'\nתודה!';
  var ph=grp==='architect'?(p.architect_phone||''):(p.clientPhone||'');
  var url='https://wa.me/'+(ph?waNum(ph):'')+'?text='+encodeURIComponent(txt);
  window.open(url,'_blank');
}


async function convertOldGantt(){
  var p=byId('projects',UI.projectId);if(!p)return;
  if(!confirm('להמיר את לוח הזמנים הישן לגאנט? הלוח הישן לא יימחק.'))return;
  var r=await sb.rpc('migrate_old_gantt',{pid:p.id});
  if(r.error){toast('ההמרה לא הצליחה. ודא ש־part33 הורץ.');return;}
  await Promise.all([loadTable('projects'),loadTable('sched_rows'),loadTable('stage_dependencies')]);
  toast('הומר לגאנט ✓');render();
}
async function sFromPayments(){
  var p=byId('projects',UI.projectId);if(!p)return;
  var pays=S.payments.filter(function(x){return x.projectId===p.id&&x.status!=='cancelled';}).sort(function(a,b){return String(a.due||'9').localeCompare(String(b.due||'9'));});
  var add=pays.filter(function(x){return !x.stage_id||!byId('sched_rows',x.stage_id);});
  if(!add.length){toast(pays.length?'כל התשלומים כבר מחוברים לשלבים.':'אין לוח תשלומים בפרויקט. הוסף תשלומים קודם.');return;}
  if(!confirm('ליצור '+add.length+' שלבים לפי לוח התשלומים? אפשר אחר כך להוסיף שלבים בלי תשלום (כמו רובה).'))return;
  var base=sRows(p).length,rows=add.map(function(x,i){return {id:crypto.randomUUID(),project_id:p.id,title:x.title,section:'contractor',payment_trigger:true,targets:{},actual:0,sort:base+i,client_visible:false,status:'not_started'};});
  var r=await sb.from('sched_rows').insert(rows);if(r.error){toast('לא נוצר. נסה שוב.');return;}
  for(var i=0;i<add.length;i++){var u={stage_id:rows[i].id};if(add[i].status==='future'&&(!add[i].trigger_kind||add[i].trigger_kind==='manual'))u.trigger_kind='stage_done';await sb.from('payments').update(u).eq('id',add[i].id);}
  await Promise.all([loadTable('sched_rows'),loadTable('payments')]);toast('נוצרו '+add.length+' שלבים מחוברים לתשלומים ✓');render();
}
function wkStageCycle(el){var r=byId('sched_rows',el.getAttribute('data-id'));if(!r||!form||form.e!=='_weekly')return;var i=+el.getAttribute('data-v');
  var k=r.id;form.ck=form.ck||{};if(!form.ck[k])form.ck[k]=JSON.parse(JSON.stringify(checkList(r)));var it=form.ck[k][i];it.s=((+it.s||0)+1)%3;
  el.className='ckb ck'+it.s;el.textContent=CK_LAB[it.s];el.setAttribute('aria-label',it.t+': '+CK_LAB[it.s]);
  var o=$('#wkp_'+k);if(o)o.textContent=Math.round(form.ck[k].reduce(function(a,x){return a+(+x.s||0)*50;},0)/form.ck[k].length)+'%';}
function wkStagesHtml(p){var rows=sRows(p).filter(function(r){return r.section!=='client'&&stagePct(r)<100&&checkList(r).length;});
  if(!rows.length)return '';
  return '<div class="fld"><b style="display:block;margin-bottom:6px">התקדמות השלבים (לחיצה משנה מצב)</b>'+rows.map(function(r){return '<div class="card" style="padding:10px 12px;margin-bottom:8px"><div class="row1"><b>'+esc(r.title)+'</b><b id="wkp_'+esc(r.id)+'">'+stagePct(r)+'%</b></div><div class="ckl">'+checkList(r).map(function(x,i){var st=+x.s||0;return '<div class="ckr"><span>'+esc(x.t)+'</span><button type="button" class="ckb ck'+st+'" data-act="wkstage" data-id="'+esc(r.id)+'" data-v="'+i+'">'+CK_LAB[st]+'</button></div>';}).join('')+'</div></div>';}).join('')+'</div>';}
function weeklyText(p){var sm=sSummary(p)||{act:0,block:[],now:[],next:[]};
  return 'סיכום שבועי · '+p.name+'\nהתקדמות: '+sm.act+'%'+(sm.now.length?'\nבעבודה: '+sm.now.join(', '):'')+(sm.block.length?'\nחוסם / באיחור: '+sm.block.join(', '):'')+(sm.next.length?'\nשבוע הבא: '+sm.next.join(', '):'');}
async function weeklySend(){var p=byId('projects',UI.projectId);if(!p)return;await weeklySave(true);
  var r=await sb.rpc('send_weekly_summary',{pid:p.id,body:weeklyText(p)});
  if(r.error){toast('הסיכום לא נשלח. ודא שהעדכון של השרת רץ.');return;}toast(r.data?'הסיכום נשלח לאבי ולאמתי ✓':'הסיכום נשמר.');}
function weeklyOpen(){
  var p=byId('projects',UI.projectId);if(!p)return;
  var u=weeklyUpdate(p)||{};
  var done=S.tasks.filter(function(t){return t.projectId===p.id&&t.status==='הושלם';}).slice(0,12);
  var blocked=S.tasks.filter(function(t){return t.projectId===p.id&&t.status!=='הושלם'&&(t.blocked_reason||t.status==='ממתין להחלטה');}).slice(0,12);
  form={e:'_weekly',pid:p.id,id:u.id||null};
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet" role="dialog" aria-modal="true" onsubmit="return false"><h2>עדכון שבועי · '+esc(p.name)+'</h2>'+
   '<p class="muted">מוישי מאשר שוטף. טיפול אמתי: עיכוב, חסימה ואבן דרך שמפעילה תשלום.</p>'+
   wkStagesHtml(p)+
   '<div class="fld"><label for="wu_done">מה הושלם?</label><textarea id="wu_done" rows="4">'+esc((u.completed_text||done.map(function(t){return t.title;}).join('\n')))+'</textarea></div>'+
   '<div class="fld"><label for="wu_blocked">מה נתקע ולמה?</label><textarea id="wu_blocked" rows="3">'+esc((u.blocked_text||blocked.map(function(t){return t.title+(t.blocked_reason?' · '+t.blocked_reason:'');}).join('\n')))+'</textarea></div>'+
   '<div class="fld"><label for="wu_next">מה השבוע הבא?</label><textarea id="wu_next" rows="3">'+esc(u.next_week_text||'')+'</textarea></div>'+
   '<p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-accent" type="button" data-act="weeklysave">אשר עדכון</button><button class="btn btn-navy" type="button" data-act="wsumsend">אשר ושלח סיכום לאבי ולאמתי</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div></form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
}
async function weeklySave(keep){
  if(!form||form.e!=='_weekly'||form.busy)return;
  if(form.ck){for(var sk in form.ck){var cl=form.ck[sk],cp=Math.round(cl.reduce(function(a,x){return a+(+x.s||0)*50;},0)/cl.length);await sb.from('sched_rows').update({checklist:cl,actual:cp,status:cp>=100?'done':cp>0?'in_progress':'not_started',updated_at:new Date().toISOString()}).eq('id',sk);}await loadTable('sched_rows');}
  var p=byId('projects',form.pid),sm=p?sSummary(p):null;
  var row={project_id:form.pid,week_start:currentWeekStartStr(),updated_by:AUTH.uid,
    completed_text:$('#wu_done').value.trim(),blocked_text:$('#wu_blocked').value.trim(),next_week_text:$('#wu_next').value.trim(),
    completed:$('#wu_done').value.split('\n').filter(Boolean),blocked:$('#wu_blocked').value.split('\n').filter(Boolean),next_week:$('#wu_next').value.split('\n').filter(Boolean),
    snapshot:sm?{act:sm.act,exp:sm.exp,confidence:sm.confidence,block:sm.block}:{},
    status:'approved',approved_by:AUTH.uid,approved_at:new Date().toISOString(),updated_at:new Date().toISOString()};
  form.busy=true;
  var r=await sb.from('weekly_updates').upsert(row,{onConflict:'project_id,week_start'});
  if(r.error){form.busy=false;ferr('לא נשמר. ודא ש־part33 הורץ.');return;}
  await loadTable('weekly_updates');closeSheet();toast('העדכון השבועי אושר ✓');
}
async function workerWeekly(){
  var txt=($('#wweekly')||{}).value||'';txt=txt.trim();
  if(!txt){toast(wkTr('اكتب التحديث أولاً'));return;}
  var pid=WK.proj||(WK.projects[0]&&WK.projects[0].id);
  if(!pid){toast(wkTr('لا يوجد مشروع'));return;}
  var r=await sb.rpc('worker_weekly_input',{pid:pid,txt:txt});
  if(r.error){toast(wkTr('لم يُرسل. حاول مرة أخرى.'));return;}
  $('#wweekly').value='';toast(wkTr('أُرسل إلى موشي ✓'));
}

/* ---------- CEO dashboard (role: ceo) ---------- */
function isCeo(){return AUTH.role==='ceo';}
function ceoProj(p){
  if(hasSched(p)){var sm=sSummary(p);if(sm)return {p:p,prog:sm.act,exp:sm.exp,cur:sm.now.slice(0,2).join(', '),next:sm.next[0]||'',late:sm.late,block:sm.block.length?'מעכב: '+sm.block.slice(0,2).join(', '):''};}
  var td=todayStr(),items=S.gantt_items.filter(function(g){return g.projectId===p.id;}).sort(function(a,b){return String(a.start_date).localeCompare(String(b.start_date));});
  var tasks=S.tasks.filter(function(t){return t.projectId===p.id;});
  var prog=0,cur=null,next=null,late=[];
  if(items.length){
    var w=0,sum=0;items.forEach(function(g){var d=Math.max(1,(Date.parse(g.end_date)-Date.parse(g.start_date))/864e5+1);w+=d;sum+=d*Math.min(100,Math.max(0,+g.pct||0));});
    prog=w?sum/w:0;
    var now=items.filter(function(g){return g.start_date<=td&&g.end_date>=td;});
    cur=now.filter(function(g){return (+g.pct||0)<100;})[0]||now[0]||null;
    next=items.filter(function(g){return g.start_date>td;})[0]||null;
    late=items.filter(function(g){return g.end_date<td&&(+g.pct||0)<100;});
  }else if(tasks.length){prog=100*tasks.filter(function(t){return t.status==='הושלם';}).length/tasks.length;}
  var overdue=tasks.filter(function(t){return t.status!=='הושלם'&&t.due&&t.due<td;});
  var waiting=tasks.filter(function(t){return t.status==='ממתין להחלטה';});
  var block='';
  if(late.length)block='מעכב: '+late[0].title;else if(overdue.length)block='מעכב: '+overdue[0].title;else if(waiting.length)block='מחכה להחלטה: '+waiting[0].title;
  return {p:p,prog:Math.round(prog),cur:cur?cur.title:(late.length?late[0].title:''),next:next?next.title:'',late:!!(late.length||overdue.length),block:block};
}
function vCeo(){
  var first=myFirstName(),d=new Date();
  var dstr='היום '+d.toLocaleDateString('he-IL',{weekday:'long'})+', '+d.getDate()+'.'+(d.getMonth()+1);
  var h='<div class="ceo"><header class="ceo-band"><div class="wrap">'+
    '<div class="ceo-top">'+(isAdmin()&&!isCeo()?'<span class="ceo-pill">תצוגה של המנכ״ל</span>':'<span></span>')+'<button class="ceo-pill ceo-applink" data-act="nav" data-v="home">לאפליקציה '+ico('back',16)+'</button></div>'+
    '<h1>שלום'+(first?' '+esc(isCeo()?first:'אבי'):'')+'</h1><p>'+esc(dstr)+'</p>'+
    '<button class="ceo-add" data-act="ceoadd">'+ico('plus',22)+'הוסף משימה</button></div></header><main class="wrap">';
  h+='<div style="margin-top:14px">'+wxWidget()+'</div>'+wxBanner();
  var need=S.tasks.filter(function(t){return t.status==='ממתין להחלטה';}).slice(0,4);
  if(need.length){
    h+='<h2 class="ceo-h">צריך אותך</h2><div class="stack">'+need.map(function(t){
      return '<div class="ceo-need"><div><b>'+esc(t.title)+'</b><span>'+esc(pname(t.projectId))+(t.notes?' · '+esc(String(t.notes).slice(0,60)):'')+'</span></div><button class="btn" data-act="ceoopen" data-id="'+esc(t.id)+'">צפה</button></div>';}).join('')+'</div>';
  }
  var act=S.projects.filter(function(p){return p.status!=='הסתיים'&&p.status!=='סיום';}).map(ceoProj).sort(function(a,b){return (b.late?1:0)-(a.late?1:0);});
  h+='<h2 class="ceo-h">הפרויקטים</h2>';
  h+=act.length?'<div class="stack">'+act.map(function(x){
    return '<button class="ceo-proj" data-act="project" data-id="'+esc(x.p.id)+'"><div class="ceo-row"><b>'+esc(x.p.name)+'</b>'+(x.late?chip('warn','באיחור'):chip('ok','בזמן'))+'</div>'+
      '<div class="ceo-bar" role="img" aria-label="התקדמות"><i class="'+(x.late?'late':'')+'" style="width:'+Math.max(3,x.prog)+'%"></i>'+(x.exp!=null?'<b style="inset-inline-start:'+Math.min(99,x.exp)+'%"></b>':'')+'</div>'+
      '<div class="ceo-sub">'+(x.cur?'<span>עכשיו: '+esc(x.cur)+'</span>':'')+(x.block?'<span class="blk">'+esc(x.block)+'</span>':(x.next?'<span class="muted">הבא: '+esc(x.next)+'</span>':''))+'</div></button>';}).join('')+'</div>':emptyBox('אין פרויקטים פעילים.');
  var feed=S.docs.filter(function(x){return x.photo;}).sort(function(a,b){return (b.createdAt||0)-(a.createdAt||0);}).slice(0,4);
  if(feed.length){
    h+='<h2 class="ceo-h">מהשטח</h2><div class="stack">'+feed.map(function(x){
      return '<button class="ceo-feed" data-act="photo" data-id="'+esc(x.photo)+'"><span class="ceo-th">'+mediaTag(x.photo)+'</span><span><b>'+esc(x.note||x.stage||'תיעוד')+'</b><span class="muted">'+esc(pname(x.projectId))+(x.date?' · '+esc(fdate(x.date)):'')+'</span></span></button>';}).join('')+'</div>';
  }
  h+='<button class="ceo-full" data-act="nav" data-v="home">כניסה לאפליקציה המלאה '+ico('back',18)+'</button></main></div>';
  return h;
}
/* "needs you": Avi writes (or dictates) what he decided */
function ceoDecide(id){
  var t=byId('tasks',id);if(!t)return;
  form={e:'_dec',tid:id};
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet ceo-sheet" role="dialog" aria-modal="true" aria-labelledby="dc_h" novalidate onsubmit="return false"><h2 id="dc_h">'+esc(t.title)+'</h2>'+
    '<div class="muted">'+esc(pname(t.projectId))+(t.notes?' · '+esc(t.notes):'')+'</div>'+(t.photo?'<div class="phprev" style="margin-top:10px">'+mediaTag(t.photo,true)+'</div>':'')+
    '<label for="dc_t" class="ceo-lbl">מה החלטת?</label><div class="ceo-inrow"><textarea id="dc_t" rows="3" style="flex:1" placeholder="למשל: אריחים לבנים 60×60, להזמין מקרמיקה X"></textarea>'+
    (speechOK()?'<button type="button" class="ceo-mic" data-act="dcmic" aria-label="הכתבה בקול">'+micIco()+'</button>':'')+'</div>'+
    '<p class="ferr" id="ferr" role="alert"></p><button type="button" class="ceo-save" data-act="ceodec">שלח החלטה</button>'+
    '<button type="button" class="link" style="margin-top:10px" data-act="ceotask">פתח את המשימה המלאה</button></form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
}
function dcMic(){var R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R)return;var r=new R();r.lang='he-IL';r.interimResults=true;var b=$('[data-act="dcmic"]');if(b)b.classList.add('on');
  r.onresult=function(ev){var x='';for(var i=0;i<ev.results.length;i++)x+=ev.results[i][0].transcript;var ta=$('#dc_t');if(ta)ta.value=x;};
  r.onend=function(){var b2=$('[data-act="dcmic"]');if(b2)b2.classList.remove('on');};try{r.start();}catch(e){}}
async function ceoDecideSave(){
  if(!form||form.e!=='_dec'||form.busy)return;var t=byId('tasks',form.tid),txt=($('#dc_t')||{}).value||'';txt=txt.trim();
  if(!t)return;if(!txt){ferr('כתוב או אמור מה החלטת.');return;}
  form.busy=true;var who=(AUTH.name||'').split(' ')[0]||'המנכ״ל';
  var notes=(t.notes?t.notes+'\n':'')+'החלטת '+who+': '+txt;
  var r=await sb.from('tasks').update({status:'לביצוע',notes:notes}).eq('id',t.id);
  if(r.error){form.busy=false;ferr('לא נשמר. נסה שוב.');return;}
  var users=tAsg(t).map(function(i){var m=byId('team_members',i);return m&&m.user_id;}).filter(Boolean);
  S.profiles.forEach(function(u){if((u.role==='admin')&&users.indexOf(u.id)<0)users.push(u.id);});
  for(var i=0;i<users.length;i++){if(users[i]===AUTH.uid)continue;try{await sb.from('reminders').insert({user_id:users[i],ref:'task:'+t.id+':dec'+Date.now()+i,title:'החלטה: '+t.title,body:txt+' · '+pname(t.projectId),remind_at:new Date().toISOString()});}catch(e){}}
  translateRow('tasks',t.id);await loadTable('tasks');closeSheet();toast('ההחלטה נשלחה ✓');
}
/* quick add: voice -> text -> Claude fills project / person / date */
var CQ=null;
function ceoQuickOpen(){CQ={text:'',projectId:'',assigneeId:'',due:'tomorrow',date:'',busy:false,listen:false,parsing:false,msg:''};ceoQuickDraw(true);}
function ceoQuickDraw(first){
  if(!CQ)return;var inp=$('#cq_t');if(inp)CQ.text=inp.value;
  var chipB=function(act,val,label,on){return '<button type="button" class="ceo-chip" data-act="'+act+'" data-v="'+esc(val)+'" aria-pressed="'+(!!on)+'">'+esc(label)+'</button>';};
  var projs=S.projects.filter(function(p){return p.status!=='הסתיים'&&p.status!=='סיום';});
  var mem=S.team_members.slice();var me=myMember();
  var html='<div class="scrim" data-act="ceoclose"></div><form class="sheet ceo-sheet" id="cqf" role="dialog" aria-modal="true" aria-labelledby="cq_h" novalidate onsubmit="return false"><h2 id="cq_h">משימה חדשה</h2>'+
    '<label for="cq_t" class="ceo-lbl">מה צריך לעשות?</label><div class="ceo-inrow"><input id="cq_t" type="text" autocomplete="off" placeholder="אפשר גם להגיד בקול: לתאם חשמלאי בכהן למחר" value="'+esc(CQ.text)+'">'+
    (speechOK()?'<button type="button" class="ceo-mic'+(CQ.listen?' on':'')+'" data-act="cqmic" aria-label="'+(CQ.listen?'עצור הקלטה':'הכתבה בקול')+'">'+micIco()+'</button>':'')+'</div>'+
    '<div class="ceo-msg" aria-live="polite">'+(CQ.listen?'מקשיב… דבר עכשיו':CQ.parsing?'מבין מה אמרת…':esc(CQ.msg))+'</div>'+
    (CQ.text&&!CQ.listen&&!CQ.parsing?'<button type="button" class="link" data-act="cqparse" style="align-self:flex-start;margin:-6px 0 4px">מלא את הפרטים לפי הטקסט</button>':'')+
    '<div class="ceo-lbl">באיזה פרויקט?</div><div class="ceo-chips">'+projs.map(function(p){return chipB('cqproj',p.id,p.name,CQ.projectId===p.id);}).join('')+'</div>'+
    '<div class="ceo-lbl">למי?</div><div class="ceo-chips">'+mem.map(function(m){return chipB('cqwho',m.id,(me&&me.id===m.id)?'לעצמי':m.name,CQ.assigneeId===m.id);}).join('')+'</div>'+
    '<div class="ceo-lbl">עד מתי?</div><div class="ceo-chips">'+chipB('cqdue','today','היום',CQ.due==='today')+chipB('cqdue','tomorrow','מחר',CQ.due==='tomorrow')+chipB('cqdue','date','תאריך…',CQ.due==='date')+chipB('cqdue','none','בלי תאריך',CQ.due==='none')+'</div>'+
    (CQ.due==='date'?'<input type="date" id="cq_d" class="ceo-date" value="'+esc(CQ.date)+'" aria-label="תאריך">':'')+
    '<div id="ferr" class="ferr" role="alert"></div>'+
    '<button type="button" class="ceo-save" data-act="cqsave"'+(CQ.busy?' disabled':'')+'>'+(CQ.busy?'שומר…':'שמור ושלח')+'</button></form>';
  $('#layer').innerHTML=html;if(first)pushOverlay('sheet');
  var i2=$('#cq_t');if(i2){i2.addEventListener('input',function(){CQ.text=i2.value;});if(first)setTimeout(function(){i2.focus();},50);}
  var dd=$('#cq_d');if(dd)dd.addEventListener('change',function(){CQ.date=dd.value;});
}
function micIco(){return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';}
function speechOK(){return !!(window.SpeechRecognition||window.webkitSpeechRecognition);}
var CQREC=null;
function ceoMic(){
  if(!CQ)return;
  if(CQ.listen&&CQREC){try{CQREC.stop();}catch(e){}return;}
  var R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R)return;
  var r=new R();CQREC=r;r.lang='he-IL';r.interimResults=true;r.continuous=false;
  var finalT='';
  r.onresult=function(ev){var s='';for(var i=0;i<ev.results.length;i++){s+=ev.results[i][0].transcript;}finalT=s;var el=$('#cq_t');if(el)el.value=s;CQ.text=s;};
  r.onerror=function(ev){CQ.listen=false;CQ.msg=ev.error==='not-allowed'?'צריך לאשר גישה למיקרופון בהגדרות.':'לא שמעתי טוב, נסה שוב.';ceoQuickDraw();};
  r.onend=function(){CQ.listen=false;CQREC=null;if(finalT){CQ.text=finalT;ceoParse();}else ceoQuickDraw();};
  CQ.listen=true;CQ.msg='';ceoQuickDraw();
  try{r.start();}catch(e){CQ.listen=false;ceoQuickDraw();}
}
var PARSE_URL=SUPABASE_URL+'/functions/v1/parse-task';
async function ceoParse(){
  if(!CQ||!CQ.text)return;CQ.parsing=true;CQ.msg='';ceoQuickDraw();
  try{
    var s=await sb.auth.getSession();var tok=s&&s.data&&s.data.session&&s.data.session.access_token;
    var me=myMember();
    var body={text:CQ.text,today:todayStr(),
      projects:S.projects.filter(function(p){return p.status!=='הסתיים'&&p.status!=='סיום';}).map(function(p){return {id:p.id,name:p.name};}),
      team:S.team_members.map(function(m){return {id:m.id,name:m.name,me:!!(me&&me.id===m.id)};})};
    var res=await fetch(PARSE_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+tok,'apikey':SUPABASE_KEY},body:JSON.stringify(body)});
    if(!res.ok)throw new Error(res.status===404?'nofn':'http');
    var j=await res.json();if(!CQ)return;
    if(j.title)CQ.text=j.title;
    if(j.projectId&&byId('projects',j.projectId))CQ.projectId=j.projectId;
    if(j.assigneeId&&byId('team_members',j.assigneeId))CQ.assigneeId=j.assigneeId;
    if(j.due){var td=todayStr(),tm=ymd(new Date(Date.now()+864e5));if(j.due===td)CQ.due='today';else if(j.due===tm)CQ.due='tomorrow';else{CQ.due='date';CQ.date=j.due;}}
    CQ.msg='מילאתי לפי מה שאמרת. בדוק ולחץ שמור.';
  }catch(e){if(CQ)CQ.msg=(e&&(e.message==='nofn'||e.name==='TypeError'))?'הזיהוי האוטומטי עוד לא הופעל. בחר את הפרטים בלחיצות.':'לא הצלחתי לזהות אוטומטית. בחר את הפרטים בלחיצות.';}
  if(CQ){CQ.parsing=false;ceoQuickDraw();}
}
async function ceoQuickSave(){
  if(!CQ||CQ.busy)return;var t=($('#cq_t')||{}).value||CQ.text;t=String(t||'').trim();
  if(!t){ferr('כתוב או אמור מה צריך לעשות.');return;}
  if(!CQ.projectId){ferr('בחר פרויקט.');return;}
  var due=CQ.due==='today'?todayStr():CQ.due==='tomorrow'?ymd(new Date(Date.now()+864e5)):CQ.due==='date'?(($('#cq_d')||{}).value||CQ.date||null):null;
  CQ.busy=true;ceoQuickDraw();
  var id=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():null;
  var data={title:t,projectId:CQ.projectId,assigneeId:CQ.assigneeId||null,assignee_ids:CQ.assigneeId?[CQ.assigneeId]:[],due:due,status:'לביצוע',area:'כללי',kind:'משימה'};
  if(id)data.id=id;
  try{
    var r=await saveRow('tasks',toRow(data));if(r.error)throw r.error;
    var tid=id;
    var asg=CQ.assigneeId?byId('team_members',CQ.assigneeId):null;
    if(asg){
      if(asg.user_id&&asg.user_id!==AUTH.uid){
        var wprof=S.profiles.filter(function(u){return u.id===asg.user_id;})[0],isW=wprof&&wprof.role==='worker';
        try{await sb.from('reminders').insert({user_id:asg.user_id,ref:'assign:'+tid+':'+Date.now(),title:isW?'مهمة جديدة لك':'משימה חדשה בשבילך',body:t+' · '+pname(CQ.projectId),remind_at:new Date().toISOString()});}catch(e3){}
        if(isW&&tid)translateRow('tasks',tid);
      }else if(!asg.user_id){setTimeout(function(){toast(asg.name+' עוד לא מחובר/ת למשתמש, לא תישלח התראה.');},400);}
    }
    await loadTable('tasks');
    CQ=null;closeSheet();toast('המשימה נשמרה ✓');
  }catch(e){CQ.busy=false;ceoQuickDraw();ferr('לא נשמר: '+(e&&e.message||'שגיאה'));}
}
/* ---------- events ---------- */
document.addEventListener('click',function(ev){
  var el=ev.target.closest('[data-act]');if(!el)return;
  var a=el.getAttribute('data-act'),id=el.getAttribute('data-id');
  if(UI.more&&a!=='more'&&el.closest&&el.closest('.msheet'))UI.more=false;
  if(a==='stmenu'){ev.preventDefault();ev.stopPropagation();stMenuOpen(el);return;}
  if(a==='stset'){stSet(el.getAttribute('data-e'),id,el.getAttribute('data-v'));return;}
  if(a==='stclose'){stMenuClose();return;}
  if(a==='topicadd'){topicAdd();return;}
  if(a==='recvopen'){recvOpen(id);return;}
  if(a==='recvroom'){var rv=el.getAttribute('data-v');UI.recvRoom=rv==='-1'?-1:rv;UI.recvF='all';UI.recvQ='';RCV.undo=null;render();window.scrollTo(0,0);return;}
  if(a==='recvf'){UI.recvF=el.getAttribute('data-v');render();return;}
  if(a==='recvmark'){recvMark(id,el.getAttribute('data-v'));return;}
  if(a==='recvbulk'){recvBulk();return;}
  if(a==='recvundo'){recvUndo();return;}
  if(a==='recvcopy'){recvCopy();return;}
  if(a==='recvcsv'){recvCsv(el.getAttribute('data-v')==='no');return;}
  if(a==='recvshare'){recvShare();return;}
  if(a==='rshgo'){var kd=el.getAttribute('data-v');if(kd==='missing'){RCV.missShare=true;closeSheet();setTimeout(recvMissPick,250);}else{var ww=window.open('about:blank','_blank');closeSheet();recvShareGo('full',ww);}return;}
  if(a==='recvunshare'){recvUnshare();return;}
  if(a==='recvpdf'){if(el.getAttribute('data-v')==='no')recvMissPick();else recvPdf(el,false);return;}
  if(a==='rmpall'){document.querySelectorAll('[data-rmp]').forEach(function(c){c.checked=el.getAttribute('data-v')==='1';});return;}
  if(a==='rmpgo'){var ids=[].slice.call(document.querySelectorAll('[data-rmp]')).filter(function(c){return c.checked;}).map(function(c){return c.getAttribute('data-rmp');});
    if(!ids.length){ferr('סמן לפחות שורה אחת.');return;}RCV.missIds=ids;if(RCV.missShare){RCV.missShare=false;var w2=window.open('about:blank','_blank');closeSheet();recvShareGo('missing',w2);return;}closeSheet();setTimeout(function(){recvPdf(null,true);},250);return;}
  if(a==='recvsave'){recvSave();return;}
  if(a==='sigerase'){sigErase();return;}
  if(a==='sigsave'){sigSave(el);return;}
  if(a==='sigclear'){sigClear();return;}
  if(a==='recvaddroom'){recvAddRoom();return;}
  if(a==='recvaddline'){recvAddLine(el.getAttribute('data-v'));return;}
  if(a==='recvskus'){recvSkus(el);return;}
  if(a==='rmedrm'){var mo=byId('orders',UI.recvOrder);if(mo&&confirm('להסיר את הקובץ מההזמנה?')){var mm=(mo.recv_media||[]).slice();mm.splice(+el.getAttribute('data-i'),1);sb.from('orders').update({recv_media:mm}).eq('id',mo.id).then(function(){loadTable('orders');});}return;}
  if(a==='rcvqrm'){RCV.queue.splice(+el.getAttribute('data-i'),1);render();return;}
  if(a==='rcvqgo'){recvImport(RCV.queue.slice(),false);return;}
  if(a==='recvmoredoc'){var fm=document.createElement('input');fm.type='file';fm.multiple=true;fm.accept='application/pdf,image/*';fm.onchange=function(){if(fm.files.length)recvImport(fm.files,true);};fm.click();return;}
  if(a==='recvreimp'){if(confirm('להעלות מסמך חדש? השורות והסימונים הקיימים יוחלפו.')){var fi=document.createElement('input');fi.type='file';fi.accept='application/pdf,image/*';fi.multiple=true;fi.onchange=function(){if(fi.files.length)recvImport(fi.files,false);};fi.click();}return;}
  if(a==='topicf'){UI.topicF=el.getAttribute('data-v');render();return;}
  if(a==='dstopen'){dstOpen();return;}
  if(a==='dstadd'||a==='dstdel'||a==='dstsubadd'||a==='dstsubdel'){dstAct(a,el);return;}
  if(a==='infraunset'){sb.from('docs').update({infra:false,infra_note:null}).eq('id',id).then(function(){loadTable('docs');});return;}
  if(a==='wtadd'){workerAddTask();return;}
  if(a==='wexpadd'){workerAddExpense(el);return;}
  if(a==='tasksby'){UI.taskFilter=el.getAttribute('data-v');UI.view='tasks';window.scrollTo(0,0);render();}
  else if(a==='hjump'){var tg=document.getElementById(el.getAttribute('data-v'));if(tg)tg.scrollIntoView({behavior:'smooth',block:'start'});}
  else if(a==='more'){UI.more=!UI.more;render();}
  else if(a==='nav'){UI.more=false;UI.view=el.getAttribute('data-v');if(UI.view==='security')secLoad();window.scrollTo(0,0);render();}
  else if(a==='project'){UI.projDone=false;UI.projectId=id;UI.view='project';UI.tab='tasks';window.scrollTo(0,0);render();}
  else if(a==='cmonth'){var cm=UI.calMonth||new Date();UI.calMonth=new Date(cm.getFullYear(),cm.getMonth()+(+el.getAttribute('data-v')),1);render();}
  else if(a==='cday'){UI.calSel=el.getAttribute('data-v');render();}
  else if(a==='ctoday'){var n=new Date();UI.calMonth=new Date(n.getFullYear(),n.getMonth(),1);UI.calSel=todayStr();render();}
  else if(a==='back'&&UI.view==='recv'){var ro=byId('orders',UI.recvOrder);UI.view='project';if(ro)UI.projectId=ro.projectId;UI.tab='orders';window.scrollTo(0,0);render();}
  else if(a==='back'){UI.view=(UI.view==='users'||UI.view==='security')?'home':(UI.view==='report'?(UI.reportProject?'project':'projects'):'projects');window.scrollTo(0,0);render();}
  else if(a==='tab'){UI.tab=el.getAttribute('data-t');UI.gScroll=null;render();}
  else if(a==='tfilter'){UI.taskFilter=el.getAttribute('data-v');render();}
  else if(a==='sfield'){UI.supField=el.getAttribute('data-v');render();}
  else if(a==='lstage'){UI.leadStage=el.getAttribute('data-v');render();}
  else if(a==='leadconvert'){convertLead(id);}
  else if(a==='leadproj'){UI.projDone=false;UI.projectId=id;UI.view='project';UI.tab='tasks';window.scrollTo(0,0);render();}
  else if(a==='cproj'){UI.clientProject=id;render();}
  else if(a==='add'){
    var d={};var pj=el.getAttribute('data-project');if(pj)d.projectId=pj;
    else if((UI.view==='project'||UI.view==='sched')&&UI.projectId)d.projectId=UI.projectId;
    var sp=el.getAttribute('data-supplier');if(sp)d.supplierId=sp;var od=el.getAttribute('data-order');if(od)d.orderId=od;var kd=el.getAttribute('data-kind');if(kd)d.kind=kd;var gp=el.getAttribute('data-grp');if(gp)d.grp=gp;
    if(el.getAttribute('data-e')==='event'&&UI.calSel)d.date=UI.calSel;
    openForm(el.getAttribute('data-e'),null,d);
  }
  else if(a==='edit'){openForm(el.getAttribute('data-e'),id);}
  else if(a==='closeSheet'){closeSheet();}
  else if(a==='delete'){doDelete();}
  else if(a==='tprm'){if(form){var ix=+el.getAttribute('data-i');if(el.getAttribute('data-n'))form.tnew.splice(ix,1);else form.tphotos.splice(ix,1);var g=$('#tpgal');if(g)g.innerHTML=tpGalHtml();}}
  else if(a==='rmphoto'){if(form){form.removed=true;form.file=null;var p=$('#phprev');if(p)p.innerHTML=ico('camera',40);el.remove();}}
  else if(a==='toggle'){var t=byId('tasks',id);if(t){
    var wasDone=t.status==='הושלם';
    sb.from('tasks').update(wasDone?{status:'לביצוע',done_at:null}:{status:'הושלם',done_at:new Date().toISOString()}).eq('id',id).then(function(){loadTable('tasks');});
    if(!wasDone){
      t.status='הושלם';UI.justDone=id;render();setTimeout(function(){if(UI.justDone===id){UI.justDone='';render();}},900);
      var sib=S.tasks.filter(function(q){return q.projectId===t.projectId;});
      if(sib.length>1&&sib.every(function(q){return q.status==='הושלם';})){confetti();toast('כל המשימות בפרויקט הושלמו! 🎉');}
    }
  }}
  else if(a==='cycle'){var o=byId('orders',id);if(o)sb.from('orders').update({status:ORD_NEXT[o.status]||'הוזמן'}).eq('id',id).then(function(){loadTable('orders');});}
  else if(a==='photo'&&isPdf(id)){window.open(purl(id),'_blank');}
  else if(a==='photo'){var lb=document.createElement('button');lb.className='lightbox';lb.setAttribute('aria-label','סגור תמונה');lb.innerHTML=isVid(id)?'<video src="'+purl(id)+'" controls autoplay playsinline style="max-width:100%;max-height:100%"></video>':'<img loading="lazy" decoding="async" src="'+purl(id)+'" alt="תמונה">';lb.onclick=function(ev){if(ev.target.tagName==='VIDEO')return;lb.remove();if(history.state&&history.state.lb)history.back();};document.body.appendChild(lb);pushOverlay('lb');}
  else if(a==='import'){startImport();}
  else if(a==='addcontact'){var cc=$('#contacts');if(cc){cc.insertAdjacentHTML('beforeend',crowHtml());var ins=cc.querySelectorAll('.c_n');ins[ins.length-1].focus();}}
  else if(a==='rmcontact'){var rw=el.closest('.crow');if(rw)rw.remove();}
  else if(a==='openplan'){var pl=byId('plans',id);if(pl&&pl.file_path)openStored(pl.file_path);}
  else if(a==='taskrep'){UI.reportProject=id||'';UI.reportType='open';UI.view='report';window.scrollTo(0,0);render();reportPrefetch();}
  else if(a==='reportall'){UI.reportProject='';UI.view='report';window.scrollTo(0,0);render();reportPrefetch();}
  else if(a==='schprint'){UI.reportProject=UI.projectId;UI.reportType='sched';UI.view='report';window.scrollTo(0,0);render();}
  else if(a==='report'){UI.reportProject=UI.projectId;UI.view='report';window.scrollTo(0,0);render();reportPrefetch();}
  else if(a==='rtype'){UI.reportType=el.getAttribute('data-v');if(UI.reportType!=='open')UI.repLang='he';render();}
  else if(a==='replang'){UI.repLang=el.getAttribute('data-v');if(UI.repLang==='ar'&&UI.reportType!=='open'){UI.reportType='open';toast('בערבית: דוח משימות פתוחות');}render();}
  else if(a==='repgroup'){UI.repGroup=el.getAttribute('data-v');render();}
  else if(a==='repcsv'){repOpenCsv(UI.reportProject?byId('projects',UI.reportProject):null);}
  else if(a==='reptr'){repOpenTranslate(UI.reportProject?byId('projects',UI.reportProject):null);}
  else if(a==='print'){reportPrint(el);}
  else if(a==='renamefield'){
    var oldf=UI.supField,nv=prompt('שם חדש לתחום "'+oldf+'":',oldf);
    if(nv&&nv.trim()&&nv.trim()!==oldf){nv=nv.trim();sb.from('suppliers').update({field:nv}).eq('field',oldf).then(function(){UI.supField=nv;loadTable('suppliers');});}
  }
  else if(a==='gconnect'){gConnect();}
  else if(a==='gdisc'){gDisconnect();}
  else if(a==='logout'){sb.auth.signOut();}
  else if(a==='wtoggle'){var wt=WK.tasks.filter(function(q){return q.id===id;})[0];if(wt){var nd=wt.status!=='הושלם';wt.status=nd?'הושלם':'לביצוע';render();sb.rpc('worker_set_done',{tid:id,is_done:nd}).then(function(){loadWorker();});}}
  else if(a==='wmine'){WK.mine=el.getAttribute('data-v')==='1';render();}
  else if(a==='wproj'){WK.proj=id||'';render();}
  else if(a==='wshowdone'){WK.showDone=!WK.showDone;render();}
  else if(a==='pushon'){pushEnable();}
  else if(a==='opensup'){UI.projSup=id;UI.projSupFor=UI.projectId;window.scrollTo(0,0);render();}
  else if(a==='supback'){UI.projSup='';window.scrollTo(0,0);render();}
  else if(a==='addpsup'){openAddPsup();}
  else if(a==='rmpsup'){
    if(!el.getAttribute('data-c')){el.setAttribute('data-c','1');el.textContent='לחץ שוב להסרה (התעודות נשמרות)';return;}
    sb.from('project_suppliers').delete().eq('project_id',UI.projectId).eq('supplier_id',id).then(function(){UI.projSup='';return loadTable('project_suppliers');});
  }
  else if(a==='savepsup'){savePsup();}
  else if(a==='trall'){translateAll();}
  else if(a==='deluser'){
    if(!confirm('למחוק את המשתמש הזה לצמיתות? הוא לא יוכל להיכנס יותר.'))return;
    sb.rpc('admin_delete_user',{uid:id}).then(function(r){if(r.error)toast('המחיקה לא הצליחה. נסה שוב.');else{toast('המשתמש נמחק ✓');loadTable('profiles');loadTable('team_members');}});
  }
  else if(a==='mytasks'){UI.taskPerson='me';UI.taskFilter='open';UI.view='tasks';window.scrollTo(0,0);render();}
  else if(a==='bell'){openBell();}
  else if(a==='wxswap'){var nl=(WX.locs||[]).length;if(nl)WX.sel=((WX.sel||0)+1)%nl;render();}
  else if(a==='cdone'){cResp(id,true,'');}
  else if(a==='cnote'){cNoteOpen(id);}
  else if(a==='cnotesave'){var cid=form&&form.id,ct=($('#cn_t')||{}).value||'',cd=!!($('#cn_d')||{}).checked;cResp(cid,cd,ct).then(function(ok){if(ok)closeSheet();});}
  else if(a==='csupadd'){cSupAdd();}
  else if(a==='cchgnew'){cChgNew(el.getAttribute('data-p'));}
  else if(a==='cchg'){cChgOk(id,el.getAttribute('data-ok')==='1');}
  else if(a==='accexport'){accExport();}
  else if(a==='snew'){sSetOpen(+el.getAttribute('data-tpl'));}
  else if(a==='sset'){sSetOpen(-1);}
  else if(a==='sweek'){(async function(){var p=byId('projects',UI.projectId);if(!p)return;var w=Math.min(80,sWeeks(p)+1);var r=await sb.from('projects').update({sched_weeks:w}).eq('id',p.id).select('id');if(r.error||!r.data||!r.data.length){toast('לא נשמר. נסה שוב.');return;}await loadTable('projects');toast('נוסף שבוע ('+w+' שבועות) ✓');})();}
  else if(a==='ssave'){sSetSave();}
  else if(a==='sopen'){UI.view='sched';UI.schedTab=el.getAttribute('data-st')||'time';window.scrollTo(0,0);render();}
  else if(a==='sback'){UI.view='project';UI.tab='gantt';window.scrollTo(0,0);render();}
  else if(a==='stab'){UI.schedTab=el.getAttribute('data-v');render();}
  else if(a==='weeklyopen'){weeklyOpen();}
  else if(a==='tapprove'){sb.from('tasks').update({approved_at:new Date().toISOString(),approved_by:AUTH.uid}).eq('id',id).then(async function(r){if(r.error){toast('לא נשמר.');return;}await loadTable('tasks');toast('הביצוע אושר ✓');var rid=form&&form.id;if(rid){closeSheet();setTimeout(function(){sEditOpen(rid);},80);}});}
  else if(a==='respub'){respPublish(id);}
  else if(a==='seg'){var sel=$('#'+el.getAttribute('data-for'));if(sel){sel.value=el.getAttribute('data-v');[].forEach.call(el.parentNode.children,function(b){b.setAttribute('aria-checked',b===el?'true':'false');});sel.dispatchEvent(new Event('change',{bubbles:true}));}}
  else if(a==='preview'){previewOpen(el.getAttribute('data-v'),id);}
  else if(a==='wxtoggle'){UI.wxFull=!UI.wxFull;render();}
  else if(a==='capprove'){cApprove(id);}
  else if(a==='openreply'){var ri=byId('resp_items',id);if(ri&&ri.reply_file)openStored(ri.reply_file);}
  else if(a==='infratpl'){infraTplOpen();}
  else if(a==='infratplsave'){infraTplSave();}
  else if(a==='infraadd'){var iv=byId('infra_items',id);if(iv){openForm('doc',null,{projectId:iv.projectId,stage:['חשמל','אינסטלציה','איטום'].indexOf(iv.system)>=0?iv.system:'אחר'});form.infra=iv;}}
  else if(a==='infraedit'){infraEditOpen(id);}
  else if(a==='infraesave'){infraEditSave();}
  else if(a==='infrapub'){infraUpd(id,{published:!(byId('infra_items',id)||{}).published});}
  else if(a==='infrana'){infraUpd(id,{not_relevant:!(byId('infra_items',id)||{}).not_relevant});}
  else if(a==='infrapuball'){infraPubAll();}
  else if(a==='infrasys'){UI.infraSys=el.getAttribute('data-v');render();}
  else if(a==='infraprint'){document.body.classList.add('printing-infra');window.print();setTimeout(function(){document.body.classList.remove('printing-infra');},800);}
  else if(a==='pclient'){UI.projectId=id;UI.view='project';UI.tab='client';window.scrollTo(0,0);render();}
  else if(a==='weeklysave'){weeklySave();}
  else if(a==='sconvert'){convertOldGantt();}
  else if(a==='wweekly'){workerWeekly();}
  else if(a==='sedit'){sEditOpen(id||null);}
  else if(a==='ckcyc'){if(form&&form.ck){var ci=+el.getAttribute('data-v');form.ck[ci].s=((+form.ck[ci].s||0)+1)%3;ckRefresh();}}
  else if(a==='ckdel'){if(form&&form.ck){form.ck.splice(+el.getAttribute('data-v'),1);ckRefresh();}}
  else if(a==='ckadd'){var cn=$('#srckn');if(form&&form.ck&&cn&&cn.value.trim()){form.ck.push({t:cn.value.trim().slice(0,80),s:0});ckRefresh();var c2=$('#srckn');if(c2)c2.focus();}}
  else if(a==='sfrompay'){sFromPayments();}
  else if(a==='wkstage'){wkStageCycle(el);}
  else if(a==='wsumsend'){weeklySend();}
  else if(a==='ssrow'){sRowSave();}
  else if(a==='sdelrow'){sRowDel();}
  else if(a==='sprint'){var ot2=document.title,pp2=byId('projects',UI.projectId);document.title='לוח זמנים - '+(pp2?pp2.name:'');document.body.classList.add('printing-sched');window.print();setTimeout(function(){document.title=ot2;document.body.classList.remove('printing-sched');},1500);}
  else if(a==='respsend'){respSend(el.getAttribute('data-g'));}
  else if(a==='sendext'){sendExt(el.getAttribute('data-k'));}
  else if(a==='cliask'){var cpid=form&&form.pid;closeSheet();if(cpid)sendExt('suppliers',cpid);}
  else if(a==='crontest'){toast('שולח…');botCall({action:'cron_test',force:el.getAttribute('data-v')}).then(function(r){toast(r&&r.ok?('נשלח: '+((r.sent||[]).join(', ')||'אין למי לשלוח')):'לא נשלח. נסה שוב.');},function(){toast('לא נשלח. נסה שוב.');});}
  else if(a==='ceoadd'){ceoQuickOpen();}
  else if(a==='ceoclose'){CQ=null;if(CQREC){try{CQREC.abort();}catch(e){}}closeSheet();}
  else if(a==='ceoopen'){ceoDecide(id);}
  else if(a==='ceodec'){ceoDecideSave();}
  else if(a==='ceotask'){var tid2=form&&form.tid;closeSheet();if(tid2)setTimeout(function(){openRef('task:'+tid2);},50);}
  else if(a==='cqmic'){ceoMic();}
  else if(a==='dcmic'){dcMic();}
  else if(a==='cqparse'){var ti=$('#cq_t');if(ti)CQ.text=ti.value;ceoParse();}
  else if(a==='cqproj'){CQ.projectId=el.getAttribute('data-v');ceoQuickDraw();}
  else if(a==='cqwho'){var wv=el.getAttribute('data-v');CQ.assigneeId=CQ.assigneeId===wv?'':wv;ceoQuickDraw();}
  else if(a==='cqdue'){CQ.due=el.getAttribute('data-v');ceoQuickDraw();}
  else if(a==='cqsave'){ceoQuickSave();}
  else if(a==='pdone'){UI.projDone=!UI.projDone;render();}
  else if(a==='bellclear'){bellClear();}
  else if(a==='bellopen'){var bid=el.getAttribute('data-id');bellDrop(bid);openRef(el.getAttribute('data-ref'));}
  else if(a==='reload'){location.reload();}
  else if(a==='signup'){doSignup();}
  else if(a==='mfaEnroll'){mfaEnroll();}
});
document.addEventListener('change',function(ev){
  var t=ev.target;
  if(t&&t.id==='f_area'&&t.value==='__new__'){
    var nm=(prompt('שם התחום החדש:')||'').trim();
    if(nm){var op=document.createElement('option');op.textContent=nm;t.insertBefore(op,t.lastElementChild);t.value=nm;}else t.value='כללי';
    return;
  }
  if(t.classList&&t.classList.contains('filein')&&form){
    var f2=t.files&&t.files[0];if(!f2)return;form.file2=f2;
    var fn=$('#filename');if(fn)fn.textContent=f2.name;
    var ti=$('#f_title');if(ti&&!ti.value)ti.value=f2.name.replace(/\.[^.]+$/,'');
  }else if(t.classList&&t.classList.contains('tphin')&&form){
    var nf=[].slice.call(t.files||[]).filter(function(x){return !(/^video\//.test(x.type)&&x.size>50*1024*1024);});
    if(nf.length<(t.files||[]).length)ferr('סרטון גדול מ-50MB לא יעלה.');else ferr('');
    var room=20-(form.tphotos.length+form.tnew.length);form.tnew=form.tnew.concat(nf.slice(0,Math.max(0,room)));t.value='';
    var g=$('#tpgal');if(g)g.innerHTML=tpGalHtml();
  }else if(t.classList&&t.classList.contains('photoin')&&form){
    var f=t.files&&t.files[0];if(!f)return;
    if(t.files.length>1&&form.e==='doc'){
      var fl=[].slice.call(t.files),big=fl.filter(function(x){return /^video\//.test(x.type)&&x.size>50*1024*1024;});
      if(big.length){ferr(big.length+' סרטונים גדולים מ-50MB לא יעלו.');fl=fl.filter(function(x){return big.indexOf(x)<0;});}else ferr('');
      form.files=fl.slice(0,30);form.file=null;form.removed=false;
      var pv=$('#phprev');if(pv){pv.innerHTML='<div class="mprev">'+form.files.map(function(x,i){var u=URL.createObjectURL(x);return /^video\//.test(x.type)?'<video src="'+u+'" muted playsinline></video>':'<img src="'+u+'" alt="">';}).join('')+'</div><div class="muted" style="text-align:center">'+form.files.length+' קבצים יעלו, כל אחד כתיעוד נפרד</div>';}
      return;
    }
    form.files=null;
    if(/^video\//.test(f.type)&&f.size>50*1024*1024){ferr('הסרטון גדול מדי ('+Math.round(f.size/1048576)+'MB). המקסימום 50MB, צלם סרטון קצר יותר.');t.value='';return;}
    ferr('');form.file=f;form.removed=false;
    var p=$('#phprev');if(p&&/pdf/i.test(f.type)){p.innerHTML='<span class="pdft">PDF</span> '+esc(f.name||'');}else if(p){var isv=/^video\//.test(f.type),im=document.createElement(isv?'video':'img');if(isv){im.controls=true;im.muted=true;im.setAttribute('playsinline','');}else im.alt='';im.src=URL.createObjectURL(f);p.innerHTML='';p.appendChild(im);}
  }else if(t.getAttribute&&t.getAttribute('data-rcvnote')){var nid=t.getAttribute('data-rcvnote'),nv=t.value.trim();var nl=byId('order_lines',nid);if(nl&&(nl.note||'')!==nv){nl.note=nv;recvSet(nid,{note:nv||null}).then(function(ok){if(ok)toast('ההערה נשמרה ✓');});}
  }else if(t.getAttribute&&t.getAttribute('data-rcvph')){var fl=[].slice.call(t.files||[]);t.value='';recvPhotos(t.getAttribute('data-rcvph'),fl);
  }else if(t.classList&&t.classList.contains('recvin')){RCV.queue=(RCV.queue||[]).concat([].slice.call(t.files||[])).slice(0,10);t.value='';RCV.msg='';render();
  }else if(t.getAttribute&&t.getAttribute('data-ulang')){
    sb.from('profiles').update({lang:t.value}).eq('id',t.getAttribute('data-ulang')).select('id').then(function(r){toast(r.error||!r.data||!r.data.length?'לא נשמר. נסה שוב.':'השפה נשמרה ✓ (אצלו אחרי סגירה ופתיחה)');loadTable('profiles');});
  }else if(t.classList&&t.classList.contains('rmedin')){var mf=[].slice.call(t.files||[]);t.value='';recvMediaAdd(mf);
  }else if(t.classList&&t.classList.contains('wexpin')){var wf=t.files&&t.files[0];t.value='';if(wf){WK.expFile=wf;WK.expUrl=/pdf/i.test(wf.type)?'':URL.createObjectURL(wf);var pv=$('#wexpprev');if(pv)pv.innerHTML=WK.expUrl?'<img src="'+WK.expUrl+'" alt="" style="max-height:160px;width:auto;border-radius:10px">':'<span class="pdft">PDF</span> '+esc(wf.name||'');}
  }else if(t.getAttribute&&t.getAttribute('data-partner')){
    var pu=t.getAttribute('data-partner'),pv=t.checked;
    sb.from('profiles').update({partner:pv}).eq('id',pu).select('id').then(function(r){if(r.error||!r.data||!r.data.length){t.checked=!pv;toast(r.error&&r.error.message?r.error.message:'לא נשמר. נסה שוב.');}else toast(pv?'סומן כשותף ✓ (צריך לסגור ולפתוח את האפליקציה)':'הסימון הוסר');loadTable('profiles');});
  }else if(t.getAttribute&&t.getAttribute('data-dst')){dstRename(t.getAttribute('data-dst'),t.value);
  }else if(t.getAttribute&&t.getAttribute('data-infraset')){if(t.value)infraSet(t.getAttribute('data-infraset'),t.value);
  }else if(t.getAttribute&&t.getAttribute('data-rp')){UI.repPhotos=t.checked;render();
  }else if(t.getAttribute&&t.getAttribute('data-ro')){UI.repOpen=t.checked;render();
  }else if(t.getAttribute&&t.getAttribute('data-respdone')){respToggle(t.getAttribute('data-respdone'),t.checked);
  }else if(t.getAttribute&&t.getAttribute('data-tmem')){
    sb.from('team_members').update({email:t.value.trim()||null}).eq('id',t.getAttribute('data-tmem')).then(function(r){if(r.error)toast('המייל לא נשמר. נסה שוב.');else toast('המייל נשמר ✓');loadTable('team_members');});
  }else if(t.getAttribute&&t.getAttribute('data-tmph')){
    sb.from('team_members').update({phone:t.value.trim()||null}).eq('id',t.getAttribute('data-tmph')).then(function(r){if(r.error)toast('לא נשמר הטלפון.');else toast('הטלפון נשמר ✓');loadTable('team_members');});
  }else if(t.getAttribute&&t.getAttribute('data-tm')){
    sb.from('team_members').update({user_id:t.value||null}).eq('id',t.getAttribute('data-tm')).then(function(r){if(r.error)toast('לא ניתן לחבר: אותו משתמש כבר מחובר לאדם אחר?');loadTable('team_members');});
  }else if(t.getAttribute&&t.getAttribute('data-psort')){lsSet('feder_psort',t.value);render();
  }else if(t.getAttribute&&(t.getAttribute('data-fin')||t.getAttribute('data-exp'))){
    var isFull=!!t.getAttribute('data-fin'),tid=t.getAttribute(isFull?'data-fin':'data-exp'),want=t.checked;
    sb.rpc(isFull?'set_finance_access':'set_expenses_access',{target:tid,on_off:want}).then(async function(rr){
      SEC.msg=rr.error?'אין הרשאה לשנות.':'';
      await loadTable('profiles');
      var me=S.profiles.filter(function(x){return x.id===AUTH.uid;})[0];
      if(me){var stf=(AUTH.role==='admin'||AUTH.role==='team'||AUTH.role==='ceo');AUTH.fin=!!me.finance_access&&stf;AUTH.partner=!!me.partner&&stf&&AUTH.role!=='admin';AUTH.exp=!!me.expenses_access&&stf;}
      if(!FIN()){['payments'].forEach(function(x){S[x]=[];RAW[x]=[];SIG[x]='';});}
      if(!EXP()){S.expenses=[];RAW.expenses=[];SIG.expenses='';try{localStorage.removeItem('feder_snap_'+AUTH.uid);}catch(e){}}
      loadAll();render();});
  }else if(t.getAttribute&&t.getAttribute('data-finmfa')){
    sb.rpc('set_fin_mfa',{on_off:t.checked}).then(function(rr){if(rr.error){SEC.msg='אין הרשאה.';}secLoad();});
  }else if(t.getAttribute&&t.getAttribute('data-role')){
    sb.from('profiles').update({role:t.value}).eq('id',t.getAttribute('data-role')).select('id').then(function(r){if(r.error||!r.data||!r.data.length)toast(r.error&&/המנהל הראשי|עצמך/.test(r.error.message||'')?r.error.message:'אין הרשאה לשנות את המשתמש הזה.');loadTable('profiles');});
  }else if(t.getAttribute&&t.getAttribute('data-wa')){
    var wp=t.getAttribute('data-wa').split('|');
    (t.checked?sb.from('worker_access').upsert({user_id:wp[0],project_id:wp[1]},{onConflict:'user_id,project_id'}):sb.from('worker_access').delete().eq('user_id',wp[0]).eq('project_id',wp[1])).then(function(){loadTable('worker_access');});
  }else if(t.getAttribute&&t.getAttribute('data-cacc')){
    var ca=t.getAttribute('data-cacc').split('|'),cu={};cu[ca[2]]=t.value||null;cu.access_changed_at=new Date().toISOString();cu.access_changed_by=AUTH.uid;
    if(ca[2]==='access'&&t.value==='revoked'&&!confirm('לסגור את הגישה? המשתמש לא יראה יותר את הפרויקט.')){render();return;}
    sb.from('client_projects').update(cu).eq('user_id',ca[0]).eq('project_id',ca[1]).then(function(r){toast(r.error?'לא נשמר.':'הגישה עודכנה ✓');loadTable('client_projects');});
  }else if(t.getAttribute&&t.getAttribute('data-creply')){cReplyFile(t.getAttribute('data-creply'),t.files&&t.files[0]);
  }else if(t.getAttribute&&t.getAttribute('data-cp')){
    var pr=t.getAttribute('data-cp').split('|');
    (t.checked?sb.from('client_projects').insert({user_id:pr[0],project_id:pr[1]}):sb.from('client_projects').delete().eq('user_id',pr[0]).eq('project_id',pr[1])).then(function(){loadTable('client_projects');});
  }else if(t.getAttribute&&t.getAttribute('data-sel')){UI[t.getAttribute('data-sel')]=t.value;render();}
});
document.addEventListener('input',function(ev){
  if(ev.target.getAttribute&&ev.target.getAttribute('data-rn')){
    var part=ev.target.getAttribute('data-rn'),v=ev.target.value;lsSet(noteKey(part),v);
    var box=$('[data-rnshow="'+part+'"]');if(box){box.textContent=v;box.style.display=v?'':'none';}
    var hh=$('[data-rnh="'+part+'"]');if(hh)hh.style.display=v?'':'none';
  }
  if(ev.target.id==='psq'){var q=ev.target.value.trim().toLowerCase(),n=0;[].slice.call(document.querySelectorAll('#psl [data-hay]')).forEach(function(l){var ok=!q||l.getAttribute('data-hay').indexOf(q)>-1;l.style.display=ok?'':'none';if(ok)n++;});var em=$('#psnone');if(em)em.style.display=n?'none':'';}
  if(ev.target.id==='rcvq'){UI.recvQ=ev.target.value;clearTimeout(RCV.qt);RCV.qt=setTimeout(function(){var pos=ev.target.selectionStart;render();var i=$('#rcvq');if(i){i.focus();try{i.setSelectionRange(pos,pos);}catch(e){}}},250);}
  if(ev.target.id==='iq'){UI.infraQ=ev.target.value;var il=$('#infralist');if(il)il.innerHTML=infraListHtml(byId('projects',UI.clientProject)||clientProjects()[0]);}
  if(ev.target.id==='sq'){UI.supQuery=ev.target.value;var l=$('#suplist');if(l)l.innerHTML=supplierList();}
  if(ev.target.id==='lq'){UI.leadQuery=ev.target.value;var ll=$('#leadlist');if(ll)ll.innerHTML=leadList();}
});
document.addEventListener('submit',function(ev){
  var id=ev.target.id;
  if(id==='frm')submitForm(ev);
  else if(id==='lf'){ev.preventDefault();doLogin();}
  else if(id==='impf'){ev.preventDefault();doImport();}
  else if(id==='mfaf'){ev.preventDefault();doMfa();}
  else if(id==='mfaen'){ev.preventDefault();mfaVerifyEnroll();}
  else if(id==='msgf'){ev.preventDefault();sendMsg(ev.target);}
});
document.addEventListener('keydown',function(ev){var rb=ev.target&&ev.target.closest&&ev.target.closest('[role=button][data-act]');if(rb&&rb===ev.target&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();rb.click();return;}if(ev.key==='Escape'&&document.querySelector('.stmenu')){stMenuClose();return;}if(ev.key==='Escape'&&form)closeSheet();});

/* ---------- auth + data ---------- */
async function doLogin(){
  var m=$('#l_mail').value.trim(),p=$('#l_pass').value;
  AUTH.msg='';AUTH.ok='';
  if(!m||!p){AUTH.msg='נא למלא אימייל וסיסמה.';render();return;}
  AUTH.ok='נכנס…';render();
  var r=await sb.auth.signInWithPassword({email:m,password:p});
  if(r.error){AUTH.ok='';AUTH.msg=/confirm/i.test(r.error.message)?'צריך לאשר את האימייל (נשלח אליך מייל).':'אימייל או סיסמה לא נכונים.';render();}
}
async function doSignup(){
  var n=$('#l_name').value.trim(),m=$('#l_mail').value.trim(),p=$('#l_pass').value;
  AUTH.msg='';AUTH.ok='';
  if(!m||p.length<6){AUTH.msg='נא למלא אימייל וסיסמה (לפחות 6 תווים).';render();return;}
  AUTH.ok='פותח משתמש…';render();
  var r=await sb.auth.signUp({email:m,password:p,options:{data:{name:n}}});
  if(r.error){AUTH.ok='';AUTH.msg='לא הצלחנו לפתוח משתמש: '+r.error.message;render();return;}
  if(!r.data.session){AUTH.ok='נשלח אליך מייל לאישור. אשר אותו, חזור לכאן והתחבר.';render();}
}
var SIG={},RAW={},snapT=null,snapUid=null;
function snapSave(){clearTimeout(snapT);snapT=setTimeout(function(){try{if(!isStaff()||!AUTH.uid||AUTH.role==='worker'||AUTH.role==='client'||AUTH.role==='architect'||AUTH.role==='accountant')return;var o={};TABLES.forEach(function(t){if(RAW[t])o[t]=RAW[t];});localStorage.setItem('feder_snap_'+AUTH.uid,JSON.stringify(o));}catch(e){}},2500);}
function snapLoad(){
  try{
    var o=JSON.parse(localStorage.getItem('feder_snap_'+AUTH.uid)||'null');if(!o)return false;
    TABLES.forEach(function(t){var a=Array.isArray(o[t])?o[t]:[];S[t]=a.map(fromRow);RAW[t]=a;SIG[t]=JSON.stringify(a);loaded[t]=true;});
    return true;
  }catch(e){return false;}
}
async function loadTable(t){
  var rpc=(AUTH.role==='client'||AUTH.role==='architect')?{projects:'client_projects_safe',tasks:'client_tasks_safe',sched_rows:'client_sched_safe',suppliers:'client_suppliers_safe'}[t]:null;
  var r=rpc?await sb.rpc(rpc):null;
  if(!r||r.error){var q=sb.from(t).select('*');r=(t==='client_projects'||t==='worker_access')?await q:await q.order('created_at',{ascending:false});}
  if(t==='change_requests'&&!FIN()&&isStaff()){var cr=await sb.rpc('staff_change_requests_no_price');r={data:cr.data||[],error:cr.error};}
  if(!r.error&&FIN_TBLS[t]&&FIN()){
    try{var fr=await sb.from('fin_values').select('row_id,col,val').eq('tbl',t);
      if(!fr.error&&fr.data){var fm={};fr.data.forEach(function(x){(fm[x.row_id]=fm[x.row_id]||{})[x.col]=x.val;});r.data=r.data.map(function(row){return fm[row.id]?Object.assign({},row,fm[row.id]):row;});}}catch(e){}
  }
  var changed=!loaded[t];
  if(!r.error){var sig=JSON.stringify(r.data);if(sig!==SIG[t]){SIG[t]=sig;RAW[t]=r.data;S[t]=r.data.map(fromRow);changed=true;snapSave();}}
  loaded[t]=true;
  if(!changed)return;
  if(t==='expenses'||t==='docs'||t==='supplier_docs'||t==='tasks')ensurePhotos();
  render();
}

async function loadAll(){await Promise.all(TABLES.map(loadTable));}
/* print only after every photo of the report has a fresh link and has finished loading */
var PH_AT=0;
function repImgsReady(){var imgs=[].slice.call(document.querySelectorAll('.rep img'));return imgs.every(function(im){return im.complete&&im.naturalWidth&&im.getAttribute('src')!==BLANK;});}
function repNeedPhotos(){return S.expenses.concat(S.docs,S.supplier_docs,S.tasks).some(function(x){return tPhotos(x).some(function(ph){return !PHOTO[ph];});})||(PH_AT&&Date.now()-PH_AT>5*3600000);}
function doReportPrint(){
  var ot=document.title,pp=UI.reportProject?byId('projects',UI.reportProject):null;document.title='פדר בניה - '+((UI.reportType==='open')?(UI.repLang==='ar'?'مهام مفتوحة':'משימות פתוחות'):(UI.reportType==='fin')?'דוח הוצאות':(UI.reportType==='sched')?'לוח זמנים':'דוח מצב')+' - '+(pp?pp.name:'כל הפרויקטים');window.print();setTimeout(function(){document.title=ot;},1500);
}
async function reportPrint(btn){
  // everything already loaded: print right away (phones only allow printing straight from a tap)
  if(!repNeedPhotos()&&repImgsReady()){doReportPrint();return;}
  var bt=btn&&btn.innerHTML;if(btn){btn.disabled=true;btn.textContent='מכין תמונות…';}
  try{
    if(PH_AT&&Date.now()-PH_AT>5*3600000){Object.keys(PHOTO).forEach(function(k){delete PHOTO[k];});}
    await ensurePhotos();render();
    var imgs=[].slice.call(document.querySelectorAll('.rep img'));
    await Promise.all(imgs.map(function(im){return (im.complete&&im.naturalWidth)?1:new Promise(function(res){im.addEventListener('load',res,{once:true});im.addEventListener('error',res,{once:true});setTimeout(res,10000);});}));
    var bad=imgs.filter(function(im){return !im.naturalWidth;}).length;
    if(bad)toast(bad+' תמונות לא נטענו. בדוק חיבור לאינטרנט ונסה שוב.');
  }catch(e){}
  var b2=document.querySelector('[data-act="print"]');if(b2){b2.disabled=false;b2.innerHTML='התמונות מוכנות ✓ לחץ שוב לשמירה כ-PDF';b2.classList.add('ready');}
}
/* when the report opens, get the photos ready in the background */
function reportPrefetch(){if(repNeedPhotos()){if(PH_AT&&Date.now()-PH_AT>5*3600000){Object.keys(PHOTO).forEach(function(k){delete PHOTO[k];});}ensurePhotos();}}
async function ensurePhotos(){
  var need=[];(S.orders||[]).forEach(function(x){(Array.isArray(x.recv_media)?x.recv_media:[]).concat(x.recv_signature?[x.recv_signature]:[]).forEach(function(ph){if(!PHOTO[ph]&&need.indexOf(ph)<0)need.push(ph);});});S.expenses.concat(S.docs,S.supplier_docs,S.tasks,S.order_lines||[]).forEach(function(x){tPhotos(x).forEach(function(ph){if(!PHOTO[ph]&&need.indexOf(ph)<0)need.push(ph);});});
  if(!need.length)return;
  for(var k=0;k<need.length;k+=100){var r=await sb.storage.from('photos').createSignedUrls(need.slice(k,k+100),21600);
  if(r.data){if(!PH_AT||k===0&&!Object.keys(PHOTO).length)PH_AT=Date.now();r.data.forEach(function(d){if(d.signedUrl&&d.path)PHOTO[d.path]=d.signedUrl;});}}
  render();
}
async function sendMsg(f){
  var inp=$('#msgin'),body=inp.value.trim(),pid=f.getAttribute('data-p');
  if(!body)return;
  inp.value='';
  var aud=($('#msgaud')||{}).value||'shared';
  var r=await sb.from('messages').insert({project_id:pid,body:body,audience:aud});
  if(r.error&&/audience/.test(r.error.message||''))r=await sb.from('messages').insert({project_id:pid,body:body});
  if(r.error){inp.value=body;return;}
  await loadTable('messages');
}

/* ---------- security: MFA, finance access, audit log ---------- */
function devId(){try{var d=localStorage.getItem('feder_dev');if(!d){d=(window.crypto&&crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random()).slice(0,8);localStorage.setItem('feder_dev',d);}return d+' '+String(navigator.userAgent||'').replace(/\s+/g,' ').slice(0,60);}catch(e){return null;}}
function logLogin(){try{if(sessionStorage.getItem('feder_lg_'+AUTH.uid))return;sessionStorage.setItem('feder_lg_'+AUTH.uid,'1');sb.rpc('log_event',{kind:'login',dev:devId()});}catch(e){}}
function vMfa(){
  return '<div class="login"><img class="logo" src="'+LOGO_LIGHT+'" alt="פדר"><h1>אימות דו-שלבי</h1><p style="font-size:17px">הכנס את הקוד בן 6 הספרות מאפליקציית האימות בטלפון.</p>'+
   '<form id="mfaf"><div class="fld"><label for="mfa_code">קוד</label><input id="mfa_code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" class="ltr"></div>'+
   '<p class="ferr" role="alert">'+esc(AUTH.msg)+'</p><button class="btn btn-accent" type="submit">אישור</button><button class="btn btn-line" type="button" data-act="logout">התנתקות</button></form></div>';
}
async function doMfa(){
  var code=String(($('#mfa_code')||{}).value||'').replace(/\s/g,'');
  var f=await sb.auth.mfa.listFactors();var fac=f.data&&f.data.totp&&f.data.totp[0];
  if(!fac){AUTH.msg='לא נמצא אימות דו-שלבי לחשבון.';render();return;}
  var r=await sb.auth.mfa.challengeAndVerify({factorId:fac.id,code:code});
  if(r.error){AUTH.msg='הקוד לא נכון, נסה שוב.';try{sb.rpc('log_event',{kind:'mfa_failed'});}catch(e){}render();return;}
  var ss=await sb.auth.getSession();boot(ss.data.session);
}
async function secLoad(){
  try{
    var f=await sb.auth.mfa.listFactors();SEC.mfa=!!(f.data&&f.data.totp&&f.data.totp.length);
    var m=await sb.rpc('fin_mfa_state');SEC.finMfa=m.data||'off';
    if(isAdmin()||FIN()){var l=await sb.from('audit_log').select('at,uid,action,tbl,detail').order('at',{ascending:false}).limit(60);SEC.logs=l.data||[];}
    await loadTable('profiles');
  }catch(e){}
  render();
}
async function mfaEnroll(){
  SEC.msg='';
  try{
    var f=await sb.auth.mfa.listFactors();
    if(f.data&&f.data.all)for(var i=0;i<f.data.all.length;i++){if(f.data.all[i].status!=='verified')await sb.auth.mfa.unenroll({factorId:f.data.all[i].id});}
    var r=await sb.auth.mfa.enroll({factorType:'totp',friendlyName:'Feder '+Date.now()});
    if(r.error){SEC.msg='לא הצלחנו להתחיל: '+r.error.message;}else{SEC.enroll={id:r.data.id,qr:r.data.totp.qr_code,secret:r.data.totp.secret};}
  }catch(e){SEC.msg='שגיאה, נסה שוב.';}
  render();
}
async function mfaVerifyEnroll(){
  var code=String(($('#mfa_en')||{}).value||'').replace(/\s/g,'');
  var r=await sb.auth.mfa.challengeAndVerify({factorId:SEC.enroll.id,code:code});
  if(r.error){SEC.msg='הקוד לא נכון, נסה שוב.';render();return;}
  SEC.enroll=null;SEC.msg='האימות הדו-שלבי הופעל.';try{sb.rpc('log_event',{kind:'mfa_enrolled'});}catch(e){}
  await secLoad();
}
var ACT_HE={insert:'נוסף',update:'עודכן',delete:'נמחק',login:'כניסה',mfa_enrolled:'הופעל אימות דו-שלבי',mfa_failed:'קוד אימות שגוי',export:'ייצוא קובץ',fin_mfa:'שינוי חובת אימות לכספים'};
var TBL_HE={expenses:'הוצאה',payments:'תשלום',fin_values:'ערך כספי',profiles:'משתמש',projects:'פרויקט',client_projects:'שיוך לקוח',worker_access:'גישת עובד',team_members:'איש צוות',auth:'',app_settings:''};
function vSecurity(){
  var h=bandHtml('אבטחה ויומן',null,{back:'חזרה'});
  h+='<main class="wrap" style="'+PULL+'">';
  h+='<div class="card" style="margin-bottom:12px"><b>אימות דו-שלבי (לחשבון שלי)</b><div class="muted" style="margin:4px 0 8px">'+(SEC.mfa?'פעיל. בכל כניסה תתבקש קוד מהטלפון.':'לא פעיל. מומלץ להפעיל, ובשביל כספים זה יהיה חובה.')+'</div>';
  if(SEC.msg)h+='<div class="okmsg">'+esc(SEC.msg)+'</div>';
  if(SEC.enroll){
    h+='<div style="text-align:center"><div class="muted">1. פתח אפליקציית אימות (Google Authenticator / Microsoft Authenticator) וסרוק:</div><img src="'+SEC.enroll.qr+'" alt="QR" style="width:200px;height:200px;background:#fff;margin:8px auto;display:block"><div class="muted">או הכנס ידנית את המפתח:</div><div class="ltr" style="font-size:14px;word-break:break-all;margin:6px 0">'+esc(SEC.enroll.secret)+'</div></div>'+
     '<form id="mfaen"><div class="fld"><label for="mfa_en">2. הכנס את הקוד שמופיע באפליקציה</label><input id="mfa_en" inputmode="numeric" maxlength="8" class="ltr"></div><button class="btn btn-accent" type="submit">אישור והפעלה</button></form>';
  }else if(!SEC.mfa){h+='<button class="btn btn-accent" data-act="mfaEnroll">הפעלת אימות דו-שלבי</button>';}
  h+='</div>';
  var staff=S.profiles.filter(function(u){return u.role==='admin'||u.role==='team'||u.role==='ceo';});
  h+='<div class="card" style="margin-bottom:12px"><b>מי רואה כספים</b><div class="muted" style="margin:4px 0 8px">שלוש רמות: בלי כספים · הוצאות וקבלות בלבד · כספים מלאים (הצעות מחיר, תשלומי לקוח, תקציב, מחירי שינויים). רק מי שרואה כספים מלאים יכול להוסיף הרשאה למישהו. אפשר תמיד להסיר הרשאה מעצמך.</div>';
  staff.forEach(function(u){
    var me=u.id===AUTH.uid,full=!!u.finance_access,ex=!!u.expenses_access||full;
    h+='<div style="padding:8px 0;border-top:1px solid var(--line,#ddd)"><b>'+esc(u.name||u.email||'')+(me?' (אני)':'')+'</b>'+
     '<label class="chk"><input type="checkbox" data-exp="'+esc(u.id)+'"'+(ex?' checked':'')+((full||!(FIN()||(me&&ex)))?' disabled':'')+'> הוצאות וקבלות</label>'+
     '<label class="chk"><input type="checkbox" data-fin="'+esc(u.id)+'"'+(full?' checked':'')+((FIN()||(me&&full))?'':' disabled')+'> כספים מלאים (הצעות, תשלומים, תקציב)</label></div>';
  });
  h+='</div>';
  if(FIN())h+='<div class="card" style="margin-bottom:12px"><b>חובת אימות דו-שלבי לכספים</b><div class="muted" style="margin:4px 0 8px">כשזה פעיל, מי שלא הפעיל אימות דו-שלבי לא יראה כספים. הפעל רק אחרי שכל מי שרואה כספים הפעיל אימות.</div><label class="chk"><input type="checkbox" data-finmfa="1"'+(SEC.finMfa==='on'?' checked':'')+'> חובה</label></div>';
  if(SEC.logs){
    h+='<div class="card"><b>יומן פעולות</b><div class="muted" style="margin:4px 0 8px">60 הפעולות האחרונות.</div>';
    if(!SEC.logs.length)h+='<div class="muted">עדיין אין רישומים.</div>';
    SEC.logs.forEach(function(l){
      var u=S.profiles.filter(function(x){return x.id===l.uid;})[0];var d=l.detail||{};
      var extra=l.tbl==='profiles'&&d.role_new!=null?' · '+esc(d.role_old||'')+' → '+esc(d.role_new)+(d.fin_new!==d.fin_old?' · כספים: '+(d.fin_new?'כן':'לא'):''):'';
      h+='<div style="padding:6px 0;border-top:1px solid var(--line,#ddd);font-size:14px"><b>'+esc(u?(u.name||u.email):'מערכת')+'</b> · '+esc((ACT_HE[l.action]||l.action)+(TBL_HE[l.tbl]?' '+TBL_HE[l.tbl]:''))+extra+'<div class="muted" style="font-size:12px">'+esc(new Date(l.at).toLocaleString('he-IL'))+'</div></div>';
    });
    h+='</div>';
  }
  return h+'</main>';
}
var channel=null,rtT={};
function subscribe(){
  if(channel)return;
  try{
    channel=sb.channel('feder').on('postgres_changes',{event:'*',schema:'public'},function(p){if(p&&p.table&&S[p.table]){clearTimeout(rtT[p.table]);rtT[p.table]=setTimeout(function(){loadTable(p.table);},250);}}).subscribe();
  }catch(e){}
}
async function boot(session){
  if(!session){gForget();UI.view='home';UI.tab='tasks';UI.projectId=null;UI.clientProject=null;UI.infraQ='';UI.infraSys='';WK.ok=false;WK.tasks=[];WK.stages=[];WK.proj='';G.srv=false;G.linked=false;try{if(snapUid)localStorage.removeItem('feder_snap_'+snapUid);}catch(e){}AUTH={state:'login',uid:null,name:'',role:'',msg:'',ok:AUTH.ok||''};loaded={};render();return;}
  AUTH.uid=session.user.id;snapUid=AUTH.uid;
  var r=await sb.from('profiles').select('name,role,finance_access,expenses_access,partner,lang').eq('id',AUTH.uid).maybeSingle();
  var pr=r.data||{};
  AUTH.name=pr.name||'';AUTH.role=pr.role||'pending';AUTH.lang=pr.lang||'he';WK.he=AUTH.role==='worker'&&AUTH.lang!=='ar';
  var stf=(AUTH.role==='admin'||AUTH.role==='team'||AUTH.role==='ceo');AUTH.fin=!!pr.finance_access&&stf;AUTH.partner=!!pr.partner&&stf&&AUTH.role!=='admin';AUTH.exp=!!pr.expenses_access&&stf;
  if(AUTH.role==='pending'){AUTH.state='pending';render();return;}
  try{var aa=await sb.auth.mfa.getAuthenticatorAssuranceLevel();SEC.aal=aa.data&&aa.data.currentLevel;
    if(aa.data&&aa.data.nextLevel==='aal2'&&aa.data.currentLevel!=='aal2'){AUTH.state='mfa';AUTH.msg='';render();return;}}catch(e){}
  if(!EXP()){try{localStorage.removeItem('feder_snap_'+AUTH.uid);}catch(e){}}
  AUTH.state='app';logLogin();
  if(AUTH.role==='ceo'&&!PENDING_OPEN)UI.view='ceo';
  takeLinkView();
  if(isStaff())snapLoad();else{try{localStorage.removeItem('feder_snap_'+AUTH.uid);}catch(e){}}
  render();
  if(AUTH.role==='worker'){await loadWorker();runPendingOpen();return;}
  gRestore();if(isStaff()&&!(G.srv&&gReady()))gServerToken();
  await loadAll();loadBell();subscribe();runPendingOpen();setTimeout(wxCheck,1500);
}
sb.auth.onAuthStateChange(function(ev,session){
  if(ev==='INITIAL_SESSION'||ev==='SIGNED_IN'||ev==='SIGNED_OUT')setTimeout(function(){boot(session);},0);
});
setInterval(function(){if(AUTH.state==='app'&&AUTH.role==='worker'){loadWorker();return;}if(AUTH.state==='app'&&!form&&!document.hidden){loadAll();wxCheck();}loadBell();},90000);
document.addEventListener('visibilitychange',function(){if(!document.hidden&&AUTH.state==='app'&&AUTH.role==='worker'){loadWorker();return;}
  if(!document.hidden&&AUTH.state==='app'&&!form){loadAll();}});
var lastRKey='';
(function(){var base=render;render=function(){base();try{
  var k=[AUTH.state,AUTH.role,UI.view,UI.projectId,UI.tab,UI.projSup,UI.clientProject,WK.proj].join('|');
  if(k!==lastRKey){lastRKey=k;var ap=document.getElementById('app');ap.classList.remove('enter');void ap.offsetWidth;ap.classList.add('enter');setTimeout(function(){ap.classList.remove('enter');},900);}
}catch(e){}};})();
/* ---------- v65: one status button on every card ---------- */
var STM={
  task:{col:'tasks',opts:function(){return ['לביצוע','בתהליך','ממתין להחלטה','הושלם'].map(function(v){return [v,stl(v)];});}},
  project:{col:'projects',opts:function(){return [['בהתחלה','בהתחלה'],['בביצוע','בביצוע'],['בפינישים','גמרים'],['הסתיים','הסתיים']];}},
  lead:{col:'leads',opts:function(){return LEAD_STAGES.map(function(v){return [v,v];});}},
  topic:{col:'topics',opts:function(){return [['לא דובר','לא דובר'],['דובר','דובר'],['בוצע','בוצע']];}}
};
var ST_CLS={'לא דובר':'warn','דובר':'run','בוצע':'ok','הושלם':'ok','בתהליך':'warn','ממתין להחלטה':'start','לביצוע':'neutral'};
function stBtn(e,row){
  var v=row.status||'',lab=(STM[e].opts().filter(function(o){return o[0]===v;})[0]||[v,v||'בחר'])[1];
  var cls=e==='project'?(PROJ_CHIP[v]||'neutral'):e==='lead'?(LEAD_CHIP[v]||'info'):(ST_CLS[v]||'neutral');
  return '<button type="button" class="stbtn c-'+cls+'" data-act="stmenu" data-e="'+e+'" data-id="'+esc(row.id)+'" aria-haspopup="menu" aria-label="'+esc((e==='lead'?'שלב: ':'סטטוס: ')+lab+'. לחיצה לשינוי')+'">'+esc(lab)+'<span aria-hidden="true">⌄</span></button>';
}
function stMenuOpen(btn){
  stMenuClose();
  var e=btn.getAttribute('data-e'),id=btn.getAttribute('data-id'),cfg=STM[e];if(!cfg)return;
  var row=byId(cfg.col,id);if(!row)return;
  var m=document.createElement('div');m.className='stmenu';m.setAttribute('role','menu');
  m.innerHTML=cfg.opts().map(function(o){return '<button type="button" role="menuitemradio" aria-checked="'+(row.status===o[0])+'" data-act="stset" data-e="'+e+'" data-id="'+esc(id)+'" data-v="'+esc(o[0])+'">'+(row.status===o[0]?'✓ ':'')+esc(o[1])+'</button>';}).join('');
  var sh=document.createElement('button');sh.className='stshade';sh.setAttribute('aria-label','סגור');sh.setAttribute('data-act','stclose');
  document.body.appendChild(sh);document.body.appendChild(m);
  var r=btn.getBoundingClientRect(),mh=m.offsetHeight,mw=Math.max(180,m.offsetWidth);
  var top=r.bottom+6;if(top+mh>innerHeight-80)top=Math.max(10,r.top-mh-6);
  var right=Math.max(10,innerWidth-r.right);if(innerWidth-right-mw<10)right=Math.max(10,innerWidth-mw-10);
  m.style.top=top+'px';m.style.right=right+'px';
  var first=m.querySelector('[aria-checked="true"]')||m.querySelector('button');if(first)first.focus();
}
function stMenuClose(){document.querySelectorAll('.stmenu,.stshade').forEach(function(x){x.remove();});}
async function stSet(e,id,v){
  stMenuClose();
  var cfg=STM[e],row=byId(cfg.col,id);if(!row||row.status===v)return;
  var old=row.status,upd={status:v};
  if(e==='task'){upd.done_at=v==='הושלם'?new Date().toISOString():null;}
  if(e==='topic'){upd.done_at=v==='בוצע'?new Date().toISOString():null;upd.updated_at=new Date().toISOString();}
  row.status=v;render();
  var r=await sb.from(cfg.col).update(upd).eq('id',id).select('id');
  if(r.error||!r.data||!r.data.length){row.status=old;render();toast('לא נשמר. נסה שוב.');return;}
  await loadTable(cfg.col);
  if(e==='topic'&&v==='בוצע')undoToast('הנושא עבר ל״בוצע״',function(){stSet('topic',id,old);});
  else if(e==='task'&&v==='הושלם')undoToast('המשימה סומנה כבוצעה',function(){stSet('task',id,old);});
}
function undoToast(t,fn){
  document.querySelectorAll('.utoast').forEach(function(x){x.remove();});
  var d=document.createElement('div');d.className='utoast';d.setAttribute('role','status');
  d.innerHTML='<span>'+esc(t)+'</span><button type="button">בטל</button>';
  d.querySelector('button').onclick=function(){d.remove();fn();};
  document.body.appendChild(d);setTimeout(function(){d.remove();},6000);
}

/* ---------- v65: Avi and Amitai topics (private to the two of them) ---------- */
function topicBy(t){var u=t.created_by&&byId('profiles',t.created_by);var n=u&&u.name?String(u.name).split(' ')[0]:'';return n?'העלה: '+n:'';}
function topicOpen(){return (S.topics||[]).filter(function(t){return t.status==='לא דובר';}).length;}
function vTopics(){
  var all=(S.topics||[]).slice().sort(function(a,b){return String(b.created_at||'').localeCompare(String(a.created_at||''));});
  var f=UI.topicF||'open';
  var h=bandHtml('נושאים','אבי ואמתי בלבד',{back:'חזרה'});
  h+='<main class="wrap" style="'+PULL+'">';
  h+='<form class="card tadd" id="topicf" onsubmit="return false"><label class="sr" for="tp_t">נושא חדש</label><input id="tp_t" placeholder="נושא חדש" autocomplete="off" maxlength="200">'+
     '<button class="btn btn-accent" type="submit" data-act="topicadd">'+ico('plus',20)+'הוסף</button></form>';
  var cnt={open:all.filter(function(t){return t.status!=='בוצע';}).length,'לא דובר':topicOpen(),'דובר':all.filter(function(t){return t.status==='דובר';}).length,'בוצע':all.filter(function(t){return t.status==='בוצע';}).length};
  h+='<div class="filters" role="group" aria-label="סינון">'+[['open','פתוחים'],['לא דובר','לא דובר'],['דובר','דובר'],['בוצע','בוצע'],['all','הכול']].map(function(o){
    return '<button class="fchip" data-act="topicf" data-v="'+esc(o[0])+'" aria-pressed="'+(f===o[0])+'">'+esc(o[1])+(cnt[o[0]]!=null?' '+cnt[o[0]]:'')+'</button>';}).join('')+'</div>';
  var list=all.filter(function(t){return f==='all'?true:f==='open'?t.status!=='בוצע':t.status===f;});
  h+=list.length?'<div class="stack">'+list.map(topicCard).join('')+'</div>':emptyBox(f==='open'?'אין נושאים פתוחים.':'אין כאן נושאים.');
  if(f==='open'){var done=all.filter(function(t){return t.status==='בוצע';});
    if(done.length)h+='<details class="tdone"><summary>בוצע ('+done.length+')</summary><div class="stack">'+done.map(topicCard).join('')+'</div></details>';}
  return h+'</main>';
}
function topicCard(t){
  return '<div class="card topic'+(t.status==='בוצע'?' isdone':'')+'"><div class="row1"><button class="main tmain" data-act="edit" data-e="topic" data-id="'+esc(t.id)+'"><b>'+esc(t.title)+'</b>'+
    '<span class="muted">'+esc(topicBy(t))+(t.decision?' · החלטה: '+esc(t.decision):'')+'</span></button>'+stBtn('topic',t)+'</div></div>';
}
async function topicAdd(){
  var i=$('#tp_t'),v=i?i.value.trim():'';if(!v){if(i)i.focus();return;}
  i.value='';var r=await sb.from('topics').insert({title:v,owner:'שנינו'});
  if(r.error){i.value=v;toast('לא נשמר. נסה שוב.');return;}
  await loadTable('topics');var j=$('#tp_t');if(j)j.focus();
}

/* ---------- v65: documentation domains you can edit ---------- */
function docStages(){var top=(S.doc_stages||[]).filter(function(x){return !x.parent;}).sort(function(a,b){return (a.sort||0)-(b.sort||0)||String(a.name).localeCompare(String(b.name),'he');}).map(function(x){return x.name;});
  if(!top.length)top=['חשמל','אינסטלציה','איטום','ריצוף','בנייה','הריסה','משימה','אחר'];
  S.docs.forEach(function(d){if(d.stage&&top.indexOf(d.stage)<0)top.push(d.stage);});return top;}
function docSubs(st){var o=(S.doc_stages||[]).filter(function(x){return x.parent&&(!st||x.parent===st);}).map(function(x){return x.name;});
  S.docs.forEach(function(d){if(d.substage&&(!st||d.stage===st)&&o.indexOf(d.substage)<0)o.push(d.substage);});return o;}
function dstOpen(){
  form={e:'_dst'};
  var tops=docStages();
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet" role="dialog" aria-modal="true" aria-labelledby="dst_h" onsubmit="return false"><h2 id="dst_h" tabindex="-1">תחומים</h2>'+
    '<p class="muted" style="margin:0 0 10px">שינוי שם מעדכן גם את כל התיעוד הקיים.</p>'+
    tops.map(function(n){var subs=docSubs(n);return '<div class="dstrow"><div class="dsttop"><label class="sr" for="dst_'+esc(n)+'">תחום</label><input value="'+esc(n)+'" data-dst="'+esc(n)+'" aria-label="שם התחום">'+
      '<button type="button" class="btn btn-line" data-act="dstdel" data-v="'+esc(n)+'" aria-label="מחק את '+esc(n)+'">מחק</button></div>'+
      '<div class="dstsubs">'+subs.map(function(sn){return '<span class="chip c-neutral">'+esc(sn)+' <button type="button" class="link" data-act="dstsubdel" data-p="'+esc(n)+'" data-v="'+esc(sn)+'" aria-label="מחק תת-תחום '+esc(sn)+'">✕</button></span>';}).join('')+
      '<button type="button" class="link" data-act="dstsubadd" data-p="'+esc(n)+'">+ תת-תחום</button></div></div>';}).join('')+
    '<div class="dstnew"><label class="sr" for="dst_new">תחום חדש</label><input id="dst_new" placeholder="תחום חדש"><button type="button" class="btn btn-accent" data-act="dstadd">הוסף</button></div>'+
    '<div class="fbtns"><button class="btn btn-line" type="button" data-act="closeSheet">סגור</button></div></form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');
}
async function dstEnsure(){ // first edit: write the current list so it can be changed
  if((S.doc_stages||[]).some(function(x){return !x.parent;}))return;
  await sb.from('doc_stages').insert(docStages().map(function(n,i){return {name:n,sort:i};}));await loadTable('doc_stages');
}
async function dstRename(oldN,newN){
  newN=(newN||'').trim();if(!newN||newN===oldN)return;
  await dstEnsure();
  var row=(S.doc_stages||[]).filter(function(x){return !x.parent&&x.name===oldN;})[0];
  var r=row?await sb.from('doc_stages').update({name:newN}).eq('id',row.id):await sb.from('doc_stages').insert({name:newN});
  if(r.error){toast('השם כבר קיים או לא נשמר.');return;}
  await sb.from('doc_stages').update({parent:newN}).eq('parent',oldN);
  await sb.from('docs').update({stage:newN}).eq('stage',oldN);
  await Promise.all([loadTable('doc_stages'),loadTable('docs')]);toast('עודכן ✓');dstOpen();
}
async function dstAct(a,el){
  var v=el.getAttribute('data-v'),p=el.getAttribute('data-p');await dstEnsure();
  if(a==='dstadd'){var n=($('#dst_new').value||'').trim();if(!n)return;var r=await sb.from('doc_stages').insert({name:n,sort:99});if(r.error){toast('התחום כבר קיים.');return;}}
  else if(a==='dstdel'){if(!confirm('למחוק את התחום "'+v+'" מהרשימה? התיעוד הקיים לא נמחק.'))return;await sb.from('doc_stages').delete().is('parent',null).eq('name',v);await sb.from('doc_stages').delete().eq('parent',v);}
  else if(a==='dstsubadd'){var sn=prompt('תת-תחום חדש ל"'+p+'"');sn=(sn||'').trim();if(!sn)return;await sb.from('doc_stages').insert({name:sn,parent:p});}
  else if(a==='dstsubdel'){await sb.from('doc_stages').delete().eq('parent',p).eq('name',v);}
  await loadTable('doc_stages');dstOpen();
}
/* infra file: docs marked "also for infrastructure" that still need a room/system */
function infraLooseHtml(p){
  var loose=S.docs.filter(function(d){return d.projectId===p.id&&d.infra&&!d.infra_item_id;});
  if(!loose.length)return '';
  var its=infraItems(p);
  return '<div class="sec"><h2>לסידור</h2>'+chip('warn',String(loose.length))+'</div><div class="stack">'+loose.map(function(d){
    return '<div class="card iloose">'+(d.photo?'<button class="doc" data-act="photo" data-id="'+esc(d.photo)+'"><div class="im">'+mediaTag(d.photo)+'</div></button>':'')+
      '<div class="ilx"><b>'+esc(d.infra_note||d.note||d.stage||'תיעוד')+'</b><div class="muted">'+fdate(d.date)+(d.stage?' · '+esc(d.stage):'')+'</div>'+
      (its.length?'<label class="sr" for="il_'+esc(d.id)+'">לשייך לחדר ומערכת</label><select id="il_'+esc(d.id)+'" data-infraset="'+esc(d.id)+'"><option value="">לשייך ל…</option>'+its.map(function(x){return '<option value="'+esc(x.id)+'">'+esc(x.system+' · '+x.room)+'</option>';}).join('')+'</select>':'<div class="muted">בונים רשימה למעלה, ואז משייכים.</div>')+
      '<button class="link" data-act="edit" data-e="doc" data-id="'+esc(d.id)+'">עריכה</button> · <button class="link" data-act="infraunset" data-id="'+esc(d.id)+'">להוציא מתיק תשתיות</button></div></div>';}).join('')+'</div>';
}
async function infraSet(did,iid){
  var x=byId('infra_items',iid);if(!x)return;
  var r=await sb.from('docs').update({infra_item_id:x.id,infra_system:x.system,room:x.room,infra:true}).eq('id',did);
  toast(r.error?'לא נשמר. נסה שוב.':'שויך ל'+x.system+' · '+x.room+' ✓');await loadTable('docs');
}

/* ---------- v65: foreman (Arabic) – docs, shared messages, add task ---------- */
async function loadWorkerExtra(){
  try{var d=await sb.rpc('worker_docs'),m=await sb.rpc('worker_messages'),pl=await sb.rpc('worker_plans'),ch=await sb.rpc('worker_changes');WK.docs=d.error?[]:(d.data||[]);WK.msgs=m.error?[]:(m.data||[]);WK.plans=pl.error?[]:(pl.data||[]);WK.changes=ch.error?[]:(ch.data||[]);
    var need=WK.docs.filter(function(x){return x.photo&&!PHOTO[x.photo];}).map(function(x){return x.photo;}).slice(0,60).concat(WK.plans.filter(function(x){return x.file_path&&!PHOTO[x.file_path];}).map(function(x){return x.file_path;}).slice(0,60));
    if(need.length){var sr=await sb.storage.from('photos').createSignedUrls(need,21600);if(sr.data)sr.data.forEach(function(q){if(q.signedUrl&&q.path)PHOTO[q.path]=q.signedUrl;});}
    render();}catch(e){}
}
function workerExtraHtml(){
  var h='',pid=WK.proj;
  var projs=WK.projects;
  h+='<form class="card" id="wtaskf" style="margin-top:12px" onsubmit="return false" dir="rtl" lang="ar"><b>مهمة جديدة</b>'+
    '<div class="fld" style="margin:8px 0 0"><label for="wt_t">المهمة</label><input id="wt_t" autocomplete="off" maxlength="200"></div>'+
    '<div class="grid2" style="margin-top:8px"><div class="fld" style="margin:0"><label for="wt_p">المشروع</label><select id="wt_p">'+projs.map(function(p){return '<option value="'+esc(p.id)+'"'+(p.id===pid?' selected':'')+'>'+esc(wa(p.name_ar,p.name))+'</option>';}).join('')+'</select></div>'+
    '<div class="fld" style="margin:0"><label for="wt_d">حتى تاريخ</label><input id="wt_d" type="date"></div></div>'+
    '<button class="btn btn-accent" type="submit" data-act="wtadd" style="margin-top:10px">'+ico('plus',20)+'إضافة</button></form>';
  h+='<form class="card" id="wexpf" style="margin-top:12px" onsubmit="return false" dir="rtl" lang="ar"><b>إيصال / مصروف</b><div class="muted" style="margin:2px 0 8px">يصل إلى المكتب فقط. لا تظهر هنا مصاريف أخرى.</div>'+
    '<div class="phprev phsmall" id="wexpprev">'+(WK.expFile?'<img src="'+esc(WK.expUrl||'')+'" alt="" style="max-height:160px;width:auto;border-radius:10px">':'')+'</div>'+
    '<div class="grid2"><span class="btn btn-navy filebtn">'+ico('camera',22)+'تصوير الإيصال<input type="file" accept="image/*" capture="environment" class="wexpin" aria-label="تصوير الإيصال"></span>'+
    '<span class="btn btn-line filebtn">'+ico('image',22)+'من المعرض<input type="file" accept="image/*,application/pdf" class="wexpin" aria-label="من المعرض"></span></div>'+
    '<div class="grid2" style="margin-top:8px"><div class="fld" style="margin:0"><label for="we_v">المورّد / المحل</label><input id="we_v" autocomplete="off" maxlength="120"></div>'+
    '<div class="fld" style="margin:0"><label for="we_a">المبلغ (₪)</label><input id="we_a" inputmode="decimal" autocomplete="off"></div></div>'+
    '<div class="grid2" style="margin-top:8px"><div class="fld" style="margin:0"><label for="we_p">المشروع</label><select id="we_p">'+projs.map(function(p){return '<option value="'+esc(p.id)+'"'+(p.id===pid?' selected':'')+'>'+esc(wa(p.name_ar,p.name))+'</option>';}).join('')+'</select></div>'+
    '<div class="fld" style="margin:0"><label for="we_n">ملاحظة</label><input id="we_n" autocomplete="off" maxlength="200"></div></div>'+
    '<button class="btn btn-accent" type="submit" data-act="wexpadd" style="margin-top:10px">'+ico('receipt',20)+'إرسال الإيصال</button></form>';
  var pn=function(id){var p=projs.filter(function(q){return q.id===id;})[0];return p?wa(p.name_ar,p.name):'';};
  var fdd=function(x){return String(x||'').slice(0,10).split('-').reverse().join('/');};
  var who=function(m){var r=m.sender_role;return r==='client'?'الزبون':r==='architect'?'المهندسة المعمارية':r==='worker'?'مدير العمل':'الطاقم';};
  var ms=(WK.msgs||[]).filter(function(m){return !pid||m.project_id===pid;}).slice(0,8);
  if(ms.length)h+='<div class="sec"><h2>رسائل المشروع</h2></div><div class="stack">'+ms.map(function(m){
    return '<div class="item"><div class="main"><div class="t he" dir="rtl" lang="he">'+esc(m.body)+'</div><div class="muted">'+who(m)+(m.sender_name?' ('+esc(m.sender_name)+')':'')+' · '+esc(pn(m.project_id))+' · '+esc(fdd(m.created_at))+'</div></div></div>';}).join('')+'</div>';
  var pls=(WK.plans||[]).filter(function(x){return !pid||x.project_id===pid;}).slice(0,20);
  if(pls.length)h+='<div class="sec"><h2>المخططات والمستندات</h2></div><div class="stack">'+pls.map(function(x){var u=x.file_path&&PHOTO[x.file_path];
    return '<div class="item"><div class="ftype">'+esc(String(x.file_type||'').toUpperCase()||'مخطط')+'</div><div class="main"><div class="t he" dir="rtl" lang="he">'+esc(x.title)+'</div><div class="muted">'+esc(pn(x.project_id))+' · '+esc(fdd(x.created_at))+'</div></div>'+(u?'<a class="btn btn-line" style="min-height:42px" href="'+esc(u)+'" target="_blank" rel="noopener">فتح</a>':'')+'</div>';}).join('')+'</div>';
  var chs=(WK.changes||[]).filter(function(x){return !pid||x.project_id===pid;}).slice(0,15);
  if(chs.length)h+='<div class="sec"><h2>التغييرات</h2></div><div class="stack">'+chs.map(function(x){
    return '<div class="item"><div class="main"><div class="t he" dir="rtl" lang="he">'+esc(x.body)+'</div><div class="muted">'+esc(x.status||'')+(x.client_ok===true?' · وافق الزبون':x.client_ok===false?' · رفض الزبون':'')+' · '+esc(pn(x.project_id))+(x.reply?' · رد: '+esc(x.reply):'')+'</div></div></div>';}).join('')+'</div>';
  var ds=(WK.docs||[]).filter(function(d){return (!pid||d.project_id===pid)&&(d.photo||d.link);}).slice(0,24);
  if(ds.length)h+='<div class="sec"><h2>التوثيق</h2></div><div class="docs">'+ds.map(function(d){
    return d.photo?'<button class="doc" data-act="photo" data-id="'+esc(d.photo)+'"><div class="im">'+(PHOTO[d.photo]?mediaTag(d.photo):ico('image',30))+'</div><div class="tx"><div class="muted">'+esc(d.stage||'')+(d.note?' · '+esc(d.note):'')+'</div></div></button>':
      '<a class="btn btn-line" href="'+esc(/^https?:/i.test(d.link||'')?d.link:'#')+'" target="_blank" rel="noopener">'+ico('link',18)+' رابط</a>';}).join('')+'</div>';
  return h;
}
async function workerAddExpense(btn){
  var v=(($('#we_v')||{}).value||'').trim(),a=String(($('#we_a')||{}).value||'').replace(/[^\d.]/g,''),p=($('#we_p')||{}).value,n=(($('#we_n')||{}).value||'').trim();
  if(!WK.expFile&&!a){toast(wkTr('صوّر الإيصال أو اكتب المبلغ'));return;}
  if(btn){btn.disabled=true;btn.textContent=wkTr('جارٍ الإرسال…');}
  var path=null;
  try{
    if(WK.expFile){var f=WK.expFile,pdf=/pdf/i.test(f.type);var b=pdf?f:await shrink(f);path=AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+(pdf?'.pdf':'.jpg');
      var u=await sb.storage.from('photos').upload(path,b,{contentType:pdf?'application/pdf':'image/jpeg'});if(u.error)throw u.error;}
    var r=await sb.rpc('worker_add_expense',{pid:p,vendor_name:v,amt:a?Number(a):null,exp_date:null,pay_method:null,note_text:n||null,photo_path:path});
    if(r.error||!r.data)throw r.error||new Error('x');
    WK.expFile=null;WK.expUrl='';toast(wkTr('تم إرسال الإيصال ✓'));render();
  }catch(e){toast(wkTr('لم يتم الإرسال. حاول مرة أخرى.'));if(btn){btn.disabled=false;}render();}
}
async function workerAddTask(){
  var t=($('#wt_t')||{}).value||'',p=($('#wt_p')||{}).value,d=($('#wt_d')||{}).value||null;t=t.trim();
  if(!t){$('#wt_t').focus();return;}
  var r=await sb.rpc('worker_add_task',{pid:p,task_title:t,task_due:d,for_me:true});
  if(r.error||!r.data){toast(wkTr('لم يتم الحفظ. حاول مرة أخرى.'));return;}
  toast(wkTr('تمت إضافة المهمة ✓'));await loadWorker();
}
/* ---------- v73: goods receipt (קבלת סחורה) inside an order: rooms, arrived / not arrived, note, photos ---------- */
var DELIV_URL=SUPABASE_URL+'/functions/v1/parse-delivery';
var RCV={undo:null};
function oLines(oid){return S.order_lines.filter(function(l){return (l.orderId||l.order_id)===oid;}).sort(function(a,b){return (a.sort||0)-(b.sort||0)||(a.line_no||0)-(b.line_no||0);});}
function oRooms(oid){var r=[];oLines(oid).forEach(function(l){if(r.indexOf(l.room)<0)r.push(l.room);});return r;}
function oSum(oid){var L=oLines(oid);return {n:L.length,y:L.filter(function(l){return l.status==='yes';}).length,no:L.filter(function(l){return l.status==='no';}).length};}
function recvBtnHtml(o){
  var s=oSum(o.id);
  return '<button class="btn btn-navy recvbtn" data-act="recvopen" data-id="'+esc(o.id)+'">'+ico('check',20)+'קבלת סחורה'+(s.n?'<span class="recvsum">'+s.y+'/'+s.n+' הגיעו'+(s.no?' · '+s.no+' לא':'')+'</span>':'')+'</button>';
}
function recvAfterRender(){if(UI.view==='recv')setTimeout(sigInit,0);}
function recvOpen(oid){UI.recvOrder=oid;UI.recvRoom=-1;UI.recvF='all';UI.recvQ='';RCV.undo=null;UI.view='recv';window.scrollTo(0,0);render();ensurePhotos();}
function vRecv(){
  var o=byId('orders',UI.recvOrder);if(!o){UI.view='project';return vProject();}
  var p=byId('projects',o.projectId),sup=byId('suppliers',o.supplierId),L=oLines(o.id),rooms=oRooms(o.id),s=oSum(o.id);
  var h=bandHtml('קבלת סחורה',o.item+(sup?' · '+sup.name:'')+(o.ref?' · '+o.ref:''),{back:'חזרה להזמנות'});
  h+='<main class="wrap recv" style="'+PULL+'">';
  if(!L.length){
    h+='<div class="card noprint"><b style="font-size:18px">מה אמור להגיע?</b><p class="muted" style="margin:6px 0 12px">מעלים את הצעת המחיר, ההזמנה או תעודת המשלוח (PDF או צילום). המערכת קוראת את השורות ומחלקת אותן לחדרים.</p>'+
      '<div class="grid2"><span class="btn btn-accent filebtn">'+ico('plan',22)+'קבצים / PDF<input type="file" multiple accept="application/pdf,image/*" class="recvin" aria-label="בחירת קבצים: הצעת מחיר או הזמנה"></span>'+
      '<span class="btn btn-navy filebtn">'+ico('camera',22)+'צילום עמוד<input type="file" accept="image/*" capture="environment" class="recvin" aria-label="צילום עמוד"></span></div>'+
      ((RCV.queue||[]).length?'<div class="rcvq2"><b>'+RCV.queue.length+' קבצים מוכנים לקריאה, לפי הסדר:</b>'+RCV.queue.map(function(f,i){return '<span class="chip c-neutral">'+(i+1)+'. '+esc((f.name||'צילום').slice(0,24))+' <button type="button" class="link" data-act="rcvqrm" data-i="'+i+'" aria-label="הסר">✕</button></span>';}).join('')+
        '<div class="muted">עוד עמוד? מצלמים או בוחרים עוד קובץ, ואז קוראים הכל ביחד.</div><button class="btn btn-accent" style="width:100%;margin-top:8px" data-act="rcvqgo">'+ico('check',20)+'קרא '+RCV.queue.length+' קבצים וחלק לחדרים</button></div>':'')+
      '<p class="'+(RCV.busy?'rcvbusy':'ferr')+'" id="rcverr" role="status">'+(RCV.busy?'<span class="spin" aria-hidden="true"></span>':'')+esc(RCV.msg||'')+'</p><button class="link" style="margin-top:8px" data-act="recvaddroom">או להוסיף חדרים ושורות ידנית</button></div>';
    return h+'</main>';
  }
  var pct=function(v){return s.n?Math.round(v/s.n*100):0;};
  h+='<div class="card noprint rcvhead"><div class="rcvbar"><i style="width:'+pct(s.y)+'%" class="y"></i><i style="width:'+pct(s.no)+'%" class="n"></i></div>'+
    '<div class="rcvst"><b>'+s.y+' הגיעו</b> · <span class="rno">'+s.no+' לא הגיעו</span> · '+(s.n-s.y-s.no)+' לא סומנו · מתוך '+s.n+'</div></div>';
  var room=UI.recvRoom,f=UI.recvF||'all',q=(UI.recvQ||'').trim();
  var A=room===-1||room==='all'?L:L.filter(function(l){return l.room===room;});
  var cnt=function(v){return A.filter(function(l){return (l.status||'')===v;}).length;};
  h+='<div class="rcvtools noprint"><div class="filters" role="group" aria-label="סינון">'+[['all','הכול',A.length],['','לא סומן',cnt('')],['no','לא הגיע',cnt('no')],['yes','הגיע',cnt('yes')]].map(function(x){
      return '<button class="fchip" data-act="recvf" data-v="'+x[0]+'" aria-pressed="'+(f===x[0])+'">'+x[1]+' '+x[2]+'</button>';}).join('')+'</div>'+
    '<label class="sr" for="rcvq">חיפוש</label><input id="rcvq" class="rcvq" type="search" placeholder="חיפוש פריט או חדר" value="'+esc(q)+'" autocomplete="off"></div>';
  var home=room===-1&&f==='all'&&!q;
  if(home){
    h+='<div class="rtiles noprint">'+rooms.map(function(r){var a=L.filter(function(l){return l.room===r;}),y=a.filter(function(l){return l.status==='yes';}).length,n=a.filter(function(l){return l.status==='no';}).length;
      return '<button class="rtile'+(y===a.length?' done':'')+'" data-act="recvroom" data-v="'+esc(r)+'"><strong>'+esc(r)+'</strong><span>'+(y===a.length?'הכול הגיע ✓':y+' מתוך '+a.length+' הגיעו')+'</span>'+(n?'<span class="rno">'+n+' לא הגיעו</span>':'')+
        '<div class="rtb"><i style="width:'+(y/a.length*100)+'%"></i><i class="n" style="width:'+(n/a.length*100)+'%"></i></div></button>';}).join('')+
      '<button class="rtile rtall" data-act="recvroom" data-v="all"><strong>כל החדרים ביחד</strong><span>'+s.n+' שורות</span></button></div>';
  }else{
    if(room!==-1)h+='<div class="rcvnav noprint"><button class="btn btn-line" data-act="recvroom" data-v="-1">'+ico('back',18)+'כל החדרים</button>'+
      (room!=='all'?(RCV.undo&&RCV.undo.room===room?'<button class="btn btn-line" data-act="recvundo">ביטול הסימון האחרון</button>':(cnt('')?'<button class="btn btn-accent" data-act="recvbulk">סמן כל מה שנשאר: הגיע ('+cnt('')+')</button>':'<span class="muted">כל החדר סומן ✓</span>')):'')+'</div>';
    var show=A.filter(function(l){return (f==='all'||(l.status||'')===f)&&(!q||(l.item+' '+(l.sku||'')+' '+(l.room_note||'')+' '+l.room+' '+(l.note||'')).indexOf(q)>=0);});
    var gr=room===-1||room==='all'?rooms:[room],any=false;
    gr.forEach(function(r){var rows=show.filter(function(l){return l.room===r;});if(!rows.length)return;any=true;
      var all=L.filter(function(l){return l.room===r;});
      h+='<section class="rcvsec noprint"><h2>'+esc(r)+'<span>'+all.filter(function(l){return l.status;}).length+' מתוך '+all.length+' סומנו</span></h2>'+rows.map(recvRow).join('')+
        (room===r?'<button class="link" data-act="recvaddline" data-v="'+esc(r)+'">+ שורה בחדר הזה</button>':'')+'</section>';});
    if(!any)h+='<p class="muted noprint">אין שורות להצגה.</p>';
  }
  h+=recvMediaHtml(o);
  h+=recvSigHtml(o);
  h+='<div class="rcvfoot noprint"><button class="btn btn-accent" data-act="recvshare">'+ico('send',20)+'שליחה בוואטסאפ (דוח PDF + סרטון)</button>'+
    (o.share_token?'<div class="muted rcvshr">יש קישור פעיל'+(o.recv_pdf_at?' (דוח '+(o.recv_pdf_kind==='missing'?'חוסרים':'מלא')+' מ-'+esc(new Date(o.recv_pdf_at).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}))+')':'')+'. שליחה חוזרת מעדכנת את הדוח בקישור. <button class="link" data-act="recvunshare">ביטול הקישור</button></div>':'')+
    '<button class="btn btn-navy" data-act="recvcopy">'+ico('chat',20)+'העתק רשימת חוסרים (לוואטסאפ)</button>'+
    '<div class="grid2"><button class="btn btn-line" data-act="recvpdf">'+ico('report',20)+'דוח מלא (PDF)</button><button class="btn btn-line" data-act="recvpdf" data-v="no">'+ico('report',20)+'חוסרים והערות (PDF)</button></div>'+
    '<button class="link" data-act="recvcsv" data-v="all" style="justify-self:center">כל הרשימה לאקסל</button>'+
    '<div class="rcvmore"><button class="link" data-act="recvaddroom">+ חדר</button><span class="rcvfile">'+(recvSrc(o).length&&L.some(function(l){return !l.sku;})?'<button class="link" data-act="recvskus">השלמת מק״טים מהמסמך</button> · ':'')+'<button class="link" data-act="recvmoredoc">+ מסמך נוסף (מוסיף שורות)</button> · <button class="link" data-act="recvreimp">החלפת המסמכים וקריאה מחדש</button></span></div></div>';
  h+=recvPrintHtml(o,p,sup,L,rooms,s);
  return h+'</main>';
}
function recvRow(l){
  var st=l.status||'',ph=tPhotos(l);
  var box=function(v,lab,d){return '<button type="button" class="rcvck '+v+'" data-act="recvmark" data-id="'+esc(l.id)+'" data-v="'+v+'" aria-pressed="'+(st===v)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>'+lab+'</button>';};
  return '<div class="rcvr" id="rl_'+esc(l.id)+'"><div class="rcvi"><strong>'+esc(l.item)+'</strong><small>'+(l.qty?'<b>'+esc(l.qty)+'</b>':'')+(l.sku?' · מק״ט <bdi class="sku">'+esc(l.sku)+'</bdi>':'')+(l.room_note&&l.room_note!==l.room?' · '+esc(l.room_note):'')+'</small></div>'+
    '<div class="rcvc">'+box('yes','הגיע','M4 13l5 5L20 6')+box('no','לא הגיע','M6 6l12 12M18 6L6 18')+'</div>'+
    '<div class="rcvn"><label class="sr" for="rn_'+esc(l.id)+'">הערה</label><input id="rn_'+esc(l.id)+'" data-rcvnote="'+esc(l.id)+'" value="'+esc(l.note||'')+'" placeholder="הערה (למשל: הגיעו 18 מתוך 22)" maxlength="300">'+
      '<span class="rcvph">'+ph.map(function(x){return '<button type="button" class="rcvt" data-act="photo" data-id="'+esc(x)+'" aria-label="הגדלת תמונה">'+mediaTag(x)+'</button>';}).join('')+
      '<span class="filebtn rcvadd" aria-label="צילום">'+ico('camera',20)+'<input type="file" accept="image/*" capture="environment" data-rcvph="'+esc(l.id)+'" aria-label="צילום לשורה"></span>'+
      '<span class="filebtn rcvadd" aria-label="מהגלריה">'+ico('image',20)+'<input type="file" accept="image/*" multiple data-rcvph="'+esc(l.id)+'" aria-label="תמונה מהגלריה לשורה"></span></span></div></div>';
}
function recvPrintHtml(o,p,sup,L,rooms,s){
  var h='<div class="rep recvrep"><div class="rhead"><img class="rlogo" src="icons/logo-blue.svg" alt=""><div><div class="rbrand">פדר בניה · לבנות בראש שקט</div><h1>קבלת סחורה: '+esc(o.item)+'</h1></div></div>'+
    '<div class="rmeta"><b>'+esc(p?p.name:'')+'</b>'+(sup?' · '+esc(sup.name):'')+(o.ref?' · '+esc(o.ref):'')+'<br>תאריך: '+esc(new Date().toLocaleDateString('he-IL'))+'<br>הגיעו '+s.y+' · לא הגיעו '+s.no+' · לא סומנו '+(s.n-s.y-s.no)+' · סה״כ '+s.n+'</div>';
  rooms.forEach(function(r){var rows=L.filter(function(l){return l.room===r;});
    h+='<h2>'+esc(r)+'</h2><table class="rt"><thead><tr><th>פריט</th><th class="rd">כמות</th><th class="rd">הגיע</th><th class="rd">לא הגיע</th></tr></thead><tbody>'+rows.map(function(l){
      var ph=tPhotos(l).filter(function(x){return !isVid(x)&&!isPdf(x);}).slice(0,3);
      return '<tr'+(l.status==='no'?' class="rlate"':'')+'><td>'+esc(l.item)+(l.sku?' <span class="rarea">מק״ט '+esc(l.sku)+'</span>':'')+(l.room_note&&l.room_note!==r?' <span class="rarea">'+esc(l.room_note)+'</span>':'')+(l.note?'<div class="rn">הערה: '+esc(l.note)+'</div>':'')+
        (ph.length?'<span class="rtph">'+ph.map(function(x){return '<img class="rtimg rtsm" src="'+purl(x)+'" alt="">';}).join('')+'</span>':'')+'</td><td class="rd">'+esc(l.qty||'')+'</td><td class="rd">'+(l.status==='yes'?'✓':'')+'</td><td class="rd">'+(l.status==='no'?'✗':'')+'</td></tr>';}).join('')+'</tbody></table>';});
  return h+'</div>';
}
async function recvSet(id,patch){
  var l=byId('order_lines',id);if(!l)return false;var old={};Object.keys(patch).forEach(function(k){old[k]=l[k];l[k]=patch[k];});
  var r=await sb.from('order_lines').update(patch).eq('id',id).select('id');
  if(r.error||!r.data||!r.data.length){Object.keys(old).forEach(function(k){l[k]=old[k];});render();toast('לא נשמר. בדוק חיבור ונסה שוב.');return false;}
  return true;
}
async function recvMark(id,v){
  var l=byId('order_lines',id);if(!l)return;var nv=(l.status===v)?'':v;RCV.undo=null;
  l.status=nv;render();await recvSet(id,{status:nv});recvAutoOrder();
}
async function recvBulk(){
  var oid=UI.recvOrder,room=UI.recvRoom,ids=oLines(oid).filter(function(l){return l.room===room&&!l.status;}).map(function(l){return l.id;});
  if(!ids.length)return;ids.forEach(function(i){var l=byId('order_lines',i);if(l)l.status='yes';});RCV.undo={room:room,ids:ids};render();
  var r=await sb.from('order_lines').update({status:'yes'}).in('id',ids).select('id');
  if(r.error){toast('לא נשמר. נסה שוב.');await loadTable('order_lines');return;}
  recvAutoOrder();
}
async function recvUndo(){
  var u=RCV.undo;if(!u)return;RCV.undo=null;u.ids.forEach(function(i){var l=byId('order_lines',i);if(l)l.status='';});render();
  await sb.from('order_lines').update({status:''}).in('id',u.ids);recvAutoOrder();
}
async function recvAutoOrder(){
  var o=byId('orders',UI.recvOrder);if(!o)return;var s=oSum(o.id);
  if(s.n&&s.y===s.n&&o.status!=='הגיע'){var r=await sb.from('orders').update({status:'הגיע'}).eq('id',o.id);if(!r.error){toast('כל השורות הגיעו. ההזמנה סומנה "הגיע" ✓');loadTable('orders');}}
}
async function recvPhotos(id,files){
  var l=byId('order_lines',id);if(!l||!files.length)return;var list=tPhotos(l).slice();toast('מעלה '+files.length+' תמונות…');
  for(var i=0;i<files.length;i++){
    try{var b=await shrink(files[i]),pth=AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.jpg';
      var u=await sb.storage.from('photos').upload(pth,b,{contentType:'image/jpeg'});if(u.error)throw u.error;
      var su=await sb.storage.from('photos').createSignedUrl(pth,21600);if(su.data)PHOTO[pth]=su.data.signedUrl;list.push(pth);}
    catch(e){toast('תמונה '+(i+1)+' לא עלתה. בדוק חיבור ונסה שוב.');}
  }
  if(await recvSet(id,{photos:list}))toast('התמונות נשמרו ✓');render();
}
function recvSrc(o){return Array.isArray(o.source_files)&&o.source_files.length?o.source_files:(o.source_file?[o.source_file]:[]);}
/* read the stored documents again and fill in only the SKU of existing lines: marks, notes and photos stay */
async function recvSkus(btn){
  var o=byId('orders',UI.recvOrder);if(!o)return;var src=recvSrc(o);if(!src.length){toast('לא נשמר מסמך מקורי להזמנה הזאת.');return;}
  btn.disabled=true;btn.textContent='קורא שוב את המסמך… (עד שתי דקות)';
  try{
    var ss=await sb.auth.getSession(),tok=ss&&ss.data&&ss.data.session&&ss.data.session.access_token;
    var res=await fetch(DELIV_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+tok},body:JSON.stringify({paths:src})});
    var j=await res.json().catch(function(){return {};});
    if(!j.ok||!j.rooms){throw new Error(j.error||('HTTP '+res.status));}
    var norm=function(t){return String(t||'').replace(/["'״׳`.,()\-\s]+/g,'').toLowerCase();};
    var got=[];j.rooms.forEach(function(r){r.items.forEach(function(x){if(x.sku)got.push({room:r.name,line:x.line,item:x.item,sku:x.sku,used:false});});});
    var L=oLines(o.id).filter(function(l){return !l.sku;}),done=0;
    for(var i=0;i<L.length;i++){var l=L[i],m=null;
      if(l.line_no&&l.line_no<10000)m=got.filter(function(g){return !g.used&&g.line===l.line_no&&norm(g.item).slice(0,12)===norm(l.item).slice(0,12);})[0]||got.filter(function(g){return !g.used&&g.line===l.line_no;})[0];
      if(!m)m=got.filter(function(g){return !g.used&&norm(g.item)===norm(l.item)&&g.room===l.room;})[0]||got.filter(function(g){return !g.used&&norm(g.item)===norm(l.item);})[0];
      if(m){m.used=true;var r=await sb.from('order_lines').update({sku:m.sku}).eq('id',l.id);if(!r.error){l.sku=m.sku;done++;}}}
    await loadTable('order_lines');
    toast(done?'נוספו מק״טים ל-'+done+' שורות ✓ (הסימונים נשארו)':(got.length?'לא הצלחתי להתאים מק״טים לשורות.':'לא נמצאו מק״טים במסמך.'));
  }catch(e){toast('הקריאה נכשלה ('+(e&&e.message||'')+'). נסה שוב.');}
  btn.disabled=false;render();
}
function recvShareUrl(tk){return location.origin+location.pathname.replace(/[^\/]*$/,'')+'recv.html?t='+tk;}
function recvShare(){
  var o=byId('orders',UI.recvOrder);if(!o)return;form={e:'_rsh'};
  var html='<div class="scrim" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="rsh_h"><h2 id="rsh_h" tabindex="-1">מה לשלוח בוואטסאפ?</h2>'+
    '<p class="muted" style="margin:0 0 10px">מי שמקבל את הקישור רואה את הדוח כ-PDF'+((o.recv_media||[]).length?' ואת הסרטון של ההזמנה':'')+', בלי להתחבר ובלי לשנות.</p>'+
    '<div class="stack"><button class="btn btn-navy" data-act="rshgo" data-v="full">'+ico('report',20)+'הדוח המלא</button><button class="btn btn-accent" data-act="rshgo" data-v="missing">'+ico('report',20)+'חוסרים והערות (לבחור שורות)</button></div>'+
    '<div class="fbtns"><button class="btn btn-line" data-act="closeSheet">ביטול</button></div></div>';
  $('#layer').innerHTML=html;pushOverlay('sheet');var hh=$('#rsh_h');if(hh)hh.focus();
}
async function recvShareGo(kind,w){
  var o=byId('orders',UI.recvOrder);if(!o){if(w)w.close();return;}
  toast('מכין את הדוח לשליחה…');
  try{
    var R=await recvBuildPdf(kind==='missing');if(!R){if(w)w.close();return;}
    var pth=AUTH.uid+'/recv-'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.pdf';
    var u=await sb.storage.from('photos').upload(pth,R.blob,{contentType:'application/pdf'});if(u.error)throw u.error;
    var tk=o.share_token||(crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(c){var r=crypto.getRandomValues(new Uint8Array(1))[0]%16;return (c==='x'?r:(r&3|8)).toString(16);}));
    var up={share_token:tk,recv_pdf:pth,recv_pdf_at:new Date().toISOString(),recv_pdf_kind:kind};
    var r=await sb.from('orders').update(up).eq('id',o.id).select('id');if(r.error||!r.data||!r.data.length)throw r.error||new Error('x');
    Object.assign(o,up);loadTable('orders');
    var p=byId('projects',o.projectId),sup=byId('suppliers',o.supplierId),sm=oSum(o.id);
    var msg=(kind==='missing'?'חוסרים והערות: ':'קבלת סחורה: ')+o.item+(sup?' · '+sup.name:'')+(o.ref?' · '+o.ref:'')+(p?'\n'+p.name:'')+
      (kind==='missing'?'':'\n'+sm.y+' מתוך '+sm.n+' הגיעו'+(sm.no?', '+sm.no+' לא הגיעו':''))+'\nהדוח'+((o.recv_media||[]).length?' והסרטון':'')+':\n'+recvShareUrl(tk);
    var wa='https://wa.me/?text='+encodeURIComponent(msg);if(w)w.location.href=wa;else location.href=wa;
  }catch(e){if(w)w.close();toast('לא הצלחתי להכין את הקישור. נסה שוב.');}
}
async function recvUnshare(){
  var o=byId('orders',UI.recvOrder);if(!o||!confirm('לבטל את הקישור? מי שקיבל אותו לא יוכל לראות יותר.'))return;
  var r=await sb.from('orders').update({share_token:null}).eq('id',o.id);if(r.error){toast('לא בוטל. נסה שוב.');return;}
  o.share_token=null;await loadTable('orders');toast('הקישור בוטל ✓');
}
function recvCsv(onlyMissing){
  var o=byId('orders',UI.recvOrder);if(!o)return;var sup=byId('suppliers',o.supplierId),p=byId('projects',o.projectId);
  var L=oLines(o.id).filter(function(l){return !onlyMissing||l.status==='no';});
  if(!L.length){toast(onlyMissing?'אין פריטים שסומנו "לא הגיע".':'אין שורות.');return;}
  var head=['פריט','מק״ט','כמות','חדר','מיקום','מצב','הערה'];
  var st=function(v){return v==='yes'?'הגיע':v==='no'?'לא הגיע':'לא נבדק';};
  var q=function(v){v=String(v==null?'':v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  var rows=[[(onlyMissing?'חוסרים: ':'קבלת סחורה: ')+o.item+(sup?' · '+sup.name:'')+(o.ref?' · '+o.ref:'')+(p?' · '+p.name:'')],[],head].concat(L.map(function(l){return [l.item,l.sku||'',l.qty||'',l.room,l.room_note||'',st(l.status),l.note||''];}));
  var csv='\ufeff'+rows.map(function(r){return r.map(q).join(',');}).join('\r\n');
  var name=(onlyMissing?'חוסרים':'קבלת סחורה')+' - '+String(o.item||'').replace(/[\\\/:*?"<>|]/g,' ').slice(0,50)+' - '+todayStr()+'.csv';
  var blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),file=null;try{file=new File([blob],name,{type:'text/csv'});}catch(e){}
  if(file&&navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:name}).catch(function(){});return;}
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},3000);
}
function recvCopy(){
  var o=byId('orders',UI.recvOrder),L=oLines(o.id),sup=byId('suppliers',o.supplierId),p=byId('projects',o.projectId);
  var line=function(l){return '- '+l.item+(l.sku?' | מק״ט '+l.sku:'')+(l.qty?' | כמות: '+l.qty:'')+' | '+(l.room_note||l.room)+(l.note?' | הערה: '+l.note:'');};
  var no=L.filter(function(l){return l.status==='no';}),nt=L.filter(function(l){return l.status!=='no'&&l.note;}),un=L.filter(function(l){return !l.status;});
  var t='חוסרים בהזמנה: '+o.item+(sup?' ('+sup.name+')':'')+(o.ref?' '+o.ref:'')+(p?'\nפרויקט: '+p.name:'')+'\n\n'+(no.length?'לא הגיע:\n'+no.map(line).join('\n'):'לא סומנו פריטים שלא הגיעו.');
  if(nt.length)t+='\n\nהערות על פריטים אחרים:\n'+nt.map(line).join('\n');
  if(un.length)t+='\n\nעוד לא נבדקו: '+un.length+' פריטים.';
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(function(){toast('הועתק. אפשר להדביק בוואטסאפ ✓');},function(){prompt('העתק מכאן:',t);});else prompt('העתק מכאן:',t);
}
async function recvImport(files,append){if(files&&!files.length&&files.size!=null)files=[files];files=[].slice.call(files||[]).filter(Boolean);
  var say=function(m,busy){RCV.msg=m;RCV.busy=!!busy;var e=$('#rcverr');if(e){e.className=busy?'rcvbusy':'ferr';e.innerHTML=(busy?'<span class="spin" aria-hidden="true"></span>':'')+esc(m);}if(!busy&&m)toast(m);};
  if(!files.length)return;if(files.length>10){say('אפשר עד 10 קבצים בפעם אחת.');return;}
  if(files.some(function(f){return f.size>20*1024*1024;})){say('קובץ גדול מדי (מעל 20MB).');return;}
  if(RCV.busy)return;say(files.length>1?'מעלה '+files.length+' קבצים…':'מעלה את המסמך…',true);
  try{
    var paths=[];
    for(var fi=0;fi<files.length;fi++){var file=files[fi],isPdfF=/pdf/i.test(file.type)||/\.pdf$/i.test(file.name||'');
      if(files.length>1)say('מעלה קובץ '+(fi+1)+' מתוך '+files.length+'…',true);
      var blob=isPdfF?file:await shrink(file,2400),pth=AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+(isPdfF?'.pdf':'.jpg');
      var u=await sb.storage.from('photos').upload(pth,blob,{contentType:isPdfF?'application/pdf':'image/jpeg'});if(u.error)throw u.error;paths.push(pth);}
    RCV.queue=[];
    say('קורא את כל העמודים ומחלק לחדרים… במסמך ארוך זה לוקח עד שתי דקות, לא לסגור את המסך',true);
    var ss=await sb.auth.getSession(),tok=ss&&ss.data&&ss.data.session&&ss.data.session.access_token;
    var ac=new AbortController(),tmo=setTimeout(function(){ac.abort();},150000),res;
    try{res=await fetch(DELIV_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+tok},body:JSON.stringify({paths:paths}),signal:ac.signal});}
    catch(fe){clearTimeout(tmo);say(fe&&fe.name==='AbortError'?'הקריאה לקחה יותר מדי זמן. נסה מסמך קטן יותר, או חלק אותו לשניים.':'אין חיבור לשרת הקריאה ('+(fe&&fe.message||'')+'). נסה שוב.');return;}
    clearTimeout(tmo);
    var j=await res.json().catch(function(){return {};});
    if(!j.ok||!j.rooms||!j.rooms.length){var code=!res.ok?('HTTP '+res.status):(j.error||'no_lines'),det=String(j.detail||'').slice(0,160);
      say(j.error==='no_ai'?'קריאת מסמכים לא מופעלת בשרת (חסר מפתח).':j.ok?'לא נמצאו שורות במסמך. נסה PDF ברור יותר, או הוסף ידנית.':'לא הצלחתי לקרוא את המסמך. קוד: '+code+(det?' · '+det:'')+'. שלח צילום מסך של ההודעה הזאת.');return;}
    RCV.pending={path:paths[0],paths:paths,data:j,append:!!append};say('');recvPreview();
  }catch(err){say('ההעלאה נכשלה: '+(err&&err.message||'')+'. נסה שוב.');}
}
function recvPreview(){
  var j=RCV.pending.data,n=j.rooms.reduce(function(a,r){return a+r.items.length;},0);
  form={e:'_rcv'};
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet" role="dialog" aria-modal="true" aria-labelledby="rp_h" onsubmit="return false"><h2 id="rp_h" tabindex="-1">נמצאו '+n+' שורות ב-'+j.rooms.length+' חדרים</h2>'+
    '<p class="muted" style="margin:0 0 8px">'+esc([j.supplier,j.ref,j.pages?('נקראו '+j.pages+' עמודים'):''].filter(Boolean).join(' · '))+'</p>'+
    (j.missed&&j.missed.length?'<p class="ferr" style="margin:0 0 8px">לא הצלחתי לקרוא את עמודים '+esc(j.missed.join(', '))+'. אפשר לשמור ולהוסיף אותם ידנית, או לנסות שוב.</p>':'')+
    '<div class="stack">'+j.rooms.map(function(r){return '<details class="card rpv"><summary><b>'+esc(r.name)+'</b> · '+r.items.length+' שורות</summary><ul>'+r.items.map(function(x){return '<li>'+esc(x.item)+(x.sku?' · מק״ט <bdi>'+esc(x.sku)+'</bdi>':'')+(x.qty?' · <b>'+esc(x.qty)+'</b>':'')+(x.note?' <span class="muted">('+esc(x.note)+')</span>':'')+'</li>';}).join('')+'</ul></details>';}).join('')+'</div>'+
    '<p class="muted" style="margin:10px 0 0">בדוק בקצרה שהחדרים נכונים. אפשר לתקן ולהוסיף שורות אחר כך.</p><p class="ferr" id="ferr" role="alert"></p>'+
    '<div class="fbtns"><button class="btn btn-navy" type="button" id="fsave" data-act="recvsave">שמור '+n+' שורות</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div></form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');var hh=$('#rp_h');if(hh)hh.focus();
}
async function recvSave(){
  var pd=RCV.pending,o=byId('orders',UI.recvOrder);if(!pd||!o)return;var b=$('#fsave');if(b){b.disabled=true;b.textContent='שומר…';}
  var base=pd.append?oLines(o.id).length:0;
  if(!pd.append&&oLines(o.id).length){var d=await sb.from('order_lines').delete().eq('order_id',o.id);if(d.error){ferr('לא נמחקו השורות הקודמות. נסה שוב.');if(b)b.disabled=false;return;}}
  var rows=[],k=base;pd.data.rooms.forEach(function(r){r.items.forEach(function(x){rows.push({order_id:o.id,project_id:o.projectId,room:r.name,line_no:x.line,item:x.item,sku:x.sku||null,qty:x.qty||null,room_note:x.note||null,sort:k++});});});
  for(var i=0;i<rows.length;i+=200){var r=await sb.from('order_lines').insert(rows.slice(i,i+200));if(r.error){ferr('לא נשמר: '+(r.error.message||'')+'. נסה שוב.');if(b)b.disabled=false;return;}}
  var prevF=Array.isArray(o.source_files)&&o.source_files.length?o.source_files:(o.source_file?[o.source_file]:[]);
  var up=pd.append?{source_files:prevF.concat(pd.paths||[pd.path])}:{source_file:pd.path,source_files:pd.paths||[pd.path]};if(pd.data.ref&&!o.ref)up.ref=pd.data.ref;if(o.status==='לא הוזמן')up.status='הוזמן';
  await sb.from('orders').update(up).eq('id',o.id);
  RCV.pending=null;closeSheet();await Promise.all([loadTable('order_lines'),loadTable('orders')]);toast('נשמרו '+rows.length+' שורות ✓');
}
async function recvAddRoom(){
  var o=byId('orders',UI.recvOrder);if(!o)return;var r=(prompt('שם החדר:')||'').trim();if(!r)return;
  var it=(prompt('השורה הראשונה בחדר "'+r+'" (מה אמור להגיע):')||'').trim();if(!it)return;var q=(prompt('כמות (לא חובה):')||'').trim();
  var x=await sb.from('order_lines').insert({order_id:o.id,project_id:o.projectId,room:r,item:it,qty:q||null,sort:oLines(o.id).length});
  if(x.error){toast('לא נשמר.');return;}await loadTable('order_lines');UI.recvRoom=r;render();
}
async function recvAddLine(room){
  var o=byId('orders',UI.recvOrder);if(!o)return;var it=(prompt('מה אמור להגיע?')||'').trim();if(!it)return;var q=(prompt('כמות (לא חובה):')||'').trim();
  var sk=(prompt('מק״ט (לא חובה):')||'').trim();
  var x=await sb.from('order_lines').insert({order_id:o.id,project_id:o.projectId,room:room,item:it,sku:sk||null,qty:q||null,sort:oLines(o.id).length});
  if(x.error){toast('לא נשמר.');return;}await loadTable('order_lines');
}
/* v74: goods receipt as a real PDF file (each A4 page drawn on a canvas, so Hebrew always comes out right) */
function rpLoadImg(u){return new Promise(function(res){if(!u||u===BLANK){res(null);return;}var i=new Image();i.crossOrigin='anonymous';var t=setTimeout(function(){res(null);},20000);
  i.onload=function(){clearTimeout(t);try{var c=document.createElement('canvas');c.width=c.height=1;c.getContext('2d').drawImage(i,0,0,1,1);c.getContext('2d').getImageData(0,0,1,1);res(i);}catch(e){res(null);}};i.onerror=function(){clearTimeout(t);res(null);};i.src=u;});}
function rpPages(o,p,sup,L,rooms,pics,logo,sig,ALL){var MISS=!!ALL;
  var W=1240,H=1754,M=64,out=[],c,x,y,NAVY='#384E69',ORANGE='#F7941D',INK='#1F2A38',DIM='#5d6878',YES='#1f5fc8',NO='#c4261d';
  var F='Rubik,"Segoe UI",Arial,sans-serif';
  var css=function(s,w){x.font=(w||400)+' '+s+'px '+F;};
  var T=function(s,X,Y,col,al){x.fillStyle=col||INK;x.textAlign=al||'right';x.fillText(s,X,Y);};
  var wrap=function(s,w){var l=[],a='';String(s||'').split(' ').forEach(function(k){var n=a?a+' '+k:k;if(a&&x.measureText(n).width>w){l.push(a);a=k;}else a=n;});l.push(a);return l;};
  var page=function(first){c=document.createElement('canvas');c.width=W;c.height=H;x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);x.direction='rtl';x.textBaseline='alphabetic';out.push(c);
    if(first){x.fillStyle=NAVY;x.fillRect(0,0,W,250);x.fillStyle=ORANGE;x.fillRect(0,250,W,8);
      if(logo){var lh=120,lw=logo.naturalWidth/logo.naturalHeight*lh;x.drawImage(logo,M,64,lw,lh);}
      css(22,500);T('פדר בניה · לבנות בראש שקט',W-M,78,'#e6ebf2');css(48,800);T(MISS?'דוח חוסרים והערות':'קבלת סחורה',W-M,138,'#fff');
      css(28,600);T(o.item||'',W-M,186,'#fff');css(21);T([p&&p.name,sup&&sup.name,o.ref].filter(Boolean).join(' · '),W-M,226,'#d6dde8');y=300;}
    else{x.fillStyle=NAVY;x.fillRect(0,0,W,70);css(22,700);T((MISS?'חוסרים והערות · ':'קבלת סחורה · ')+(o.item||''),W-M,46,'#fff');css(18);T(p?p.name:'',M,46,'#d6dde8','left');y=110;}};
  var head=function(g,more){x.fillStyle='#EFEAE2';x.fillRect(M,y,W-2*M,48);x.fillStyle=ORANGE;x.fillRect(W-M-6,y,6,48);css(25,800);T(g+(more?' (המשך)':''),W-M-20,y+33);
    css(17,700);T('כמות',430,y+31,DIM,'center');T('הגיע',270,y+31,DIM,'center');T('לא הגיע',150,y+31,DIM,'center');y+=48;};
  var tick=function(X,Y,on,no){x.lineWidth=2;x.strokeStyle='#8b94a3';x.strokeRect(X-14,Y-14,28,28);if(!on)return;x.fillStyle=no?NO:YES;x.fillRect(X-15,Y-15,30,30);x.strokeStyle='#fff';x.lineWidth=4;x.beginPath();
    if(no){x.moveTo(X-7,Y-7);x.lineTo(X+7,Y+7);x.moveTo(X+7,Y-7);x.lineTo(X-7,Y+7);}else{x.moveTo(X-8,Y);x.lineTo(X-2,Y+7);x.lineTo(X+8,Y-7);}x.stroke();};
  page(true);
  var SL=ALL||L,n=function(v){return SL.filter(function(l){return (l.status||'')===v;}).length;},yN=n('yes'),nN=n('no'),uN=n(''),tot=SL.length;
  // summary boxes
  css(20);T('תאריך הדוח: '+new Date().toLocaleDateString('he-IL')+' · שעה '+new Date().toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'}),W-M,y,DIM);y+=24;
  var bw=(W-2*M-36)/4,bx=W-M,stats=[['סה״כ שורות',tot,INK],['הגיעו',yN,YES],['לא הגיעו',nN,NO],['לא נבדקו',uN,DIM]];
  stats.forEach(function(sv){x.fillStyle='#F6F3EE';x.fillRect(bx-bw,y,bw,96);css(44,800);T(String(sv[1]),bx-bw/2,y+56,sv[2],'center');css(19,600);T(sv[0],bx-bw/2,y+84,DIM,'center');bx-=bw+12;});
  y+=96+18;
  var pw=W-2*M;x.fillStyle='#e7e2d9';x.fillRect(M,y,pw,14);if(tot){x.fillStyle=YES;x.fillRect(W-M-pw*yN/tot,y,pw*yN/tot,14);x.fillStyle=NO;x.fillRect(W-M-pw*(yN+nN)/tot,y,pw*nN/tot,14);}y+=44;
  if(MISS){var mN=L.filter(function(l){return l.status==='no';}).length,rN=L.length-mN;css(22,600);T((mN?mN+' פריטים לא הגיעו':'')+(mN&&rN?' · ':'')+(rN?rN+' פריטים עם הערה (למשל שבור / חסר חלק)':'')+'. לפי חדר, להעביר לספק.',W-M,y,NO);y+=20;}
  if(nN&&!MISS){css(24,800);T('חסרים ('+nN+')',W-M,y,NO);y+=12;css(20);L.filter(function(l){return l.status==='no';}).forEach(function(l){var t='• '+l.item+(l.sku?' · מק״ט '+l.sku:'')+(l.qty?' · כמות '+l.qty:'')+' · '+l.room+(l.note?' · '+l.note:'');wrap(t,W-2*M).forEach(function(k){y+=28;if(y>H-120){page();}T(k,W-M,y);});});y+=40;}
  rooms.forEach(function(g){var a=L.filter(function(l){return l.room===g;});
    if(y+140>H-90)page();head(g);
    a.forEach(function(l){var m=l.status||'',mine=pics.filter(function(z){return z.id===l.id&&z.img;});
      css(21,600);var ls=wrap(l.item,640);css(17);
      var sub=[];if(l.sku)sub.push('מק״ט '+l.sku);if(l.room_note&&l.room_note!==g)sub.push(l.room_note);var nt=l.note?wrap('הערה: '+l.note,640):[];
      var h=ls.length*28+sub.length*23+nt.length*23+18;
      if(y+h+(mine.length?190:0)>H-90){page();head(g,1);}
      if(m==='no'){x.fillStyle='#FDF1EE';x.fillRect(M,y,W-2*M,h+(mine.length?180:0));}else if(l.note&&MISS){x.fillStyle='#FFF6E5';x.fillRect(M,y,W-2*M,h+(mine.length?180:0));}
      var Y=y+30;css(21,600);ls.forEach(function(k){T(k,W-M-20,Y);Y+=28;});
      css(17);sub.forEach(function(k){T(k,W-M-20,Y-4,DIM);Y+=23;});nt.forEach(function(k){T(k,W-M-20,Y-4,NO);Y+=23;});
      css(21,700);T(l.qty||'',430,y+h/2+8,INK,'center');tick(270,y+h/2,m==='yes');tick(150,y+h/2,m==='no',1);
      y+=h;
      if(mine.length){var X=W-M-20;mine.slice(0,4).forEach(function(z){var im=z.img,k=Math.min(240/im.naturalWidth,170/im.naturalHeight),w=im.naturalWidth*k,ih=im.naturalHeight*k;x.drawImage(im,X-w,y,w,ih);X-=w+12;});y+=182;}
      x.fillStyle='#e4ded3';x.fillRect(M,y,W-2*M,1);});
    y+=26;});
  // signature
  if(y+230>H-90)page();y+=40;
  if(o.recv_signed_by){css(22,700);T('נבדק על ידי: '+o.recv_signed_by,W-M,y);css(19);T(new Date(o.recv_signed_at).toLocaleString('he-IL',{day:'numeric',month:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'}),W-M,y+32,DIM);
    css(20,600);T('חתימה:',W/2+40,y);if(sig){var sk=Math.min(380/sig.naturalWidth,150/sig.naturalHeight);x.drawImage(sig,W/2+20-sig.naturalWidth*sk,y+10,sig.naturalWidth*sk,sig.naturalHeight*sk);}
    x.fillStyle='#c9c2b6';x.fillRect(M,y+170,W/2-M-20,1);y+=200;}
  else{css(20,600);T('נבדק על ידי: ____________________',W-M,y);T('חתימה: ____________________',W/2-20,y);y+=40;}
  css(17);T('הדוח הופק מאפליקציית פדר בניה',W-M,y,DIM);
  out.forEach(function(k,i){x=k.getContext('2d');css(16);x.fillStyle=DIM;x.textAlign='center';x.fillText('עמוד '+(i+1)+' מתוך '+out.length,W/2,H-36);x.textAlign='right';x.fillText('פדר בניה',W-M,H-36);});
  return out;
}
function rpMakePdf(cs){
  var parts=[],off=[],len=0,enc=new TextEncoder();
  var add=function(d){var b=typeof d==='string'?enc.encode(d):d;parts.push(b);len+=b.length;};
  var obj=function(i,s){off[i]=len;add(i+' 0 obj\n'+s+'\nendobj\n');};
  add('%PDF-1.4\n');obj(1,'<</Type/Catalog/Pages 2 0 R>>');
  obj(2,'<</Type/Pages/Count '+cs.length+'/Kids['+cs.map(function(_,i){return (3+i*3)+' 0 R';}).join(' ')+']>>');
  cs.forEach(function(c,i){var n=3+i*3,b64=c.toDataURL('image/jpeg',.86).split(',')[1],bin=atob(b64),j=new Uint8Array(bin.length);for(var k=0;k<bin.length;k++)j[k]=bin.charCodeAt(k);var s='q 595 0 0 842 0 0 cm /I Do Q';
    obj(n,'<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</I '+(n+1)+' 0 R>>>>/Contents '+(n+2)+' 0 R>>');
    off[n+1]=len;add((n+1)+' 0 obj\n<</Type/XObject/Subtype/Image/Width '+c.width+'/Height '+c.height+'/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length '+j.length+'>>\nstream\n');add(j);add('\nendstream\nendobj\n');
    obj(n+2,'<</Length '+s.length+'>>\nstream\n'+s+'\nendstream');});
  var at=len,N=off.length;add('xref\n0 '+N+'\n0000000000 65535 f \n'+off.slice(1).map(function(o){return String(o).padStart(10,'0')+' 00000 n \n';}).join('')+'trailer\n<</Size '+N+'/Root 1 0 R>>\nstartxref\n'+at+'\n%%EOF');
  return new Blob(parts,{type:'application/pdf'});
}
function recvMissPick(){
  setTimeout(function(){var sc=document.querySelector('#layer .scrim');if(sc)sc.addEventListener('click',function(){RCV.missShare=false;});},0);
  var o=byId('orders',UI.recvOrder);if(!o)return;
  var C=oLines(o.id).filter(function(l){return l.status==='no'||(l.note&&l.note.trim());});
  if(!C.length){toast('אין פריטים שלא הגיעו או עם הערה.');return;}
  var prev=RCV.missFor===o.id&&RCV.missIds?RCV.missIds:null;RCV.missFor=o.id;
  form={e:'_rmp'};
  var html='<div class="scrim" data-act="closeSheet"></div><form class="sheet" role="dialog" aria-modal="true" aria-labelledby="rmp_h" onsubmit="return false"><h2 id="rmp_h" tabindex="-1">מה ייכנס לדוח החוסרים?</h2>'+
    '<p class="muted" style="margin:0 0 8px">מורידים סימון משורה שלא שייכת לספק (למשל הערה פנימית).</p>'+
    '<div style="display:flex;gap:14px;margin-bottom:6px"><button type="button" class="link" data-act="rmpall" data-v="1">סמן הכל</button><button type="button" class="link" data-act="rmpall" data-v="0">נקה הכל</button></div>'+
    '<div class="rmplist">'+oRooms(o.id).map(function(r){var a=C.filter(function(l){return l.room===r;});if(!a.length)return '';
      return '<div class="rmproom">'+esc(r)+'</div>'+a.map(function(l){var on=prev?prev.indexOf(l.id)>=0:true;
        return '<label class="chk rmp"><input type="checkbox" data-rmp="'+esc(l.id)+'"'+(on?' checked':'')+'><span><b>'+esc(l.item)+'</b>'+(l.qty?' · '+esc(l.qty):'')+
          '<br><span class="'+(l.status==='no'?'rno':'muted')+'">'+(l.status==='no'?'לא הגיע':'הגיע')+(l.note?' · הערה: '+esc(l.note):'')+'</span></span></label>';}).join('');}).join('')+'</div>'+
    '<p class="ferr" id="ferr" role="alert"></p><div class="fbtns"><button class="btn btn-navy" type="button" data-act="rmpgo">'+ico('report',20)+(RCV.missShare?'צור ושלח בוואטסאפ':'צור דוח חוסרים')+'</button><button class="btn btn-line" type="button" data-act="closeSheet">ביטול</button></div></form>';
  $('#layer').innerHTML=html;pushOverlay('sheet');var hh=$('#rmp_h');if(hh)hh.focus();
}
async function recvBuildPdf(onlyMissing){
  var o=byId('orders',UI.recvOrder);if(!o)return;var p=byId('projects',o.projectId),sup=byId('suppliers',o.supplierId),L=oLines(o.id),rooms=oRooms(o.id);
  var ALL=L;if(onlyMissing){L=L.filter(function(l){return RCV.missIds?RCV.missIds.indexOf(l.id)>=0:(l.status==='no'||(l.note&&l.note.trim()));});if(!L.length){toast('אין פריטים שלא הגיעו או עם הערה.');return null;}rooms=rooms.filter(function(r){return L.some(function(l){return l.room===r;});});}
  {
    await ensurePhotos();
    var jobs=[];L.forEach(function(l){tPhotos(l).filter(function(ph){return !isVid(ph)&&!isPdf(ph);}).slice(0,4).forEach(function(ph){jobs.push({id:l.id,u:purl(ph)});});});
    var pics=await Promise.all(jobs.map(function(j){return rpLoadImg(j.u).then(function(im){return {id:j.id,img:im};});}));
    var logo=await rpLoadImg('icons/logo-greige.svg');
    if(o.recv_signature&&!PHOTO[o.recv_signature]){var ss2=await sb.storage.from('photos').createSignedUrl(o.recv_signature,3600);if(ss2.data)PHOTO[o.recv_signature]=ss2.data.signedUrl;}
    var sig=o.recv_signature?await rpLoadImg(purl(o.recv_signature)):null;
    var lost=pics.filter(function(z){return !z.img;}).length;
    var blob=rpMakePdf(rpPages(o,p,sup,L,rooms,pics,logo,sig,onlyMissing?ALL:null));
    var name=(onlyMissing?'חוסרים והערות - ':'קבלת סחורה - ')+String(o.item||'הזמנה').replace(/[\\\/:*?"<>|]/g,' ').slice(0,60)+' - '+todayStr()+'.pdf';
    return {blob:blob,name:name,lost:lost};
  }
}
async function recvPdf(btn,onlyMissing){
  var bt=btn&&btn.innerHTML;if(btn){btn.disabled=true;btn.textContent='מכין את הדוח…';}
  try{
    var R=await recvBuildPdf(onlyMissing);if(!R){if(btn){btn.disabled=false;btn.innerHTML=bt;}return;}
    var file=null;try{file=new File([R.blob],R.name,{type:'application/pdf'});}catch(e){}
    var shared=false;
    if(file&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:R.name});shared=true;}catch(e){if(e&&e.name==='AbortError')shared=true;}}
    if(!shared){var a=document.createElement('a');a.href=URL.createObjectURL(R.blob);a.download=R.name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},4000);}
    toast(R.lost?'הדוח מוכן, בלי '+R.lost+' תמונות שלא נטענו':'הדוח מוכן ✓');
  }catch(e){toast('הדוח לא נוצר. נסה שוב.');}
  if(btn){btn.disabled=false;btn.innerHTML=bt;}
}
/* v80: signature of whoever checked the delivery */
function recvMediaHtml(o){
  var M=Array.isArray(o.recv_media)?o.recv_media:[];
  return '<div class="card rcvmedia noprint"><b>סרטון / תמונות כלליים של ההזמנה</b><div class="muted" style="font-size:14px;margin:2px 0 8px">למשל סרטון של כל המשלוח כשהגיע. לא נכנס ל-PDF.</div>'+
    '<div class="rcvph">'+M.map(function(x,i){return '<span class="rmi"><button type="button" class="rcvt big" data-act="photo" data-id="'+esc(x)+'" aria-label="פתיחה">'+mediaTag(x)+(isVid(x)?'<span class="playb" aria-hidden="true">▶</span>':'')+'</button><button type="button" class="tpx" data-act="rmedrm" data-i="'+i+'" aria-label="הסרה">✕</button></span>';}).join('')+
    '<span class="filebtn rcvadd big" aria-label="צילום סרטון">'+ico('camera',22)+'<input type="file" accept="video/*,image/*" capture="environment" class="rmedin" aria-label="צילום סרטון או תמונה"></span>'+
    '<span class="filebtn rcvadd big" aria-label="מהגלריה">'+ico('image',22)+'<input type="file" accept="video/*,image/*" multiple class="rmedin" aria-label="סרטון או תמונה מהגלריה"></span></div></div>';
}
async function recvMediaAdd(files){
  var o=byId('orders',UI.recvOrder);if(!o||!files.length)return;var M=(Array.isArray(o.recv_media)?o.recv_media:[]).slice();
  for(var i=0;i<files.length;i++){var f=files[i],v=/^video\//.test(f.type);
    if(v&&f.size>200*1024*1024){toast('סרטון גדול מ-200MB לא יעלה. צלם קצר יותר.');continue;}
    toast((v?'מעלה סרטון':'מעלה תמונה')+(files.length>1?' '+(i+1)+' מתוך '+files.length:'')+'…');
    try{var ext=((f.name||'').match(/\.([A-Za-z0-9]{2,4})$/)||[])[1]||(v?'mp4':'jpg');var b=v?f:await shrink(f),pth=AUTH.uid+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+(v?ext.toLowerCase():'jpg');
      var u=await sb.storage.from('photos').upload(pth,b,{contentType:v?(f.type||'video/mp4'):'image/jpeg'});if(u.error)throw u.error;
      var su=await sb.storage.from('photos').createSignedUrl(pth,21600);if(su.data)PHOTO[pth]=su.data.signedUrl;M.push(pth);}
    catch(e){toast('ההעלאה נכשלה: '+(e&&e.message||'')+'. נסה שוב.');}
  }
  var r=await sb.from('orders').update({recv_media:M}).eq('id',o.id).select('id');if(r.error||!r.data||!r.data.length){toast('לא נשמר. נסה שוב.');return;}
  o.recv_media=M;await loadTable('orders');toast('נשמר ✓');
}
function recvSigHtml(o){
  if(o.recv_signature&&o.recv_signed_by){
    return '<div class="card rcvsig noprint"><b>נבדק ונחתם</b><div class="sigrow">'+(PHOTO[o.recv_signature]?'<img src="'+esc(PHOTO[o.recv_signature])+'" alt="חתימה" class="sigimg">':'')+
      '<div><div><b>'+esc(o.recv_signed_by)+'</b></div><div class="muted">'+esc(new Date(o.recv_signed_at).toLocaleString('he-IL',{day:'numeric',month:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'}))+'</div></div></div>'+
      '<button class="link" data-act="sigclear">חתימה מחדש</button></div>';
  }
  return '<div class="card rcvsig noprint"><b>חתימת מי שבדק</b><div class="fld" style="margin:8px 0"><label for="sig_n">שם</label><input id="sig_n" value="'+esc(AUTH.name||'')+'" maxlength="60" autocomplete="name"></div>'+
    '<div class="sigpad"><canvas id="sigc" aria-label="מקום לחתימה. חותמים עם האצבע" role="img"></canvas><span class="sighint">חותמים כאן עם האצבע</span></div>'+
    '<div class="grid2" style="margin-top:8px"><button class="btn btn-line" data-act="sigerase">מחיקה</button><button class="btn btn-navy" data-act="sigsave">'+ico('check',20)+'שמור חתימה</button></div></div>';
}
var SIG={dirty:false};
function sigInit(){
  var c=$('#sigc');if(!c||c.dataset.ok)return;c.dataset.ok='1';
  var r=c.getBoundingClientRect(),dpr=window.devicePixelRatio||1;c.width=Math.round(r.width*dpr);c.height=Math.round(r.height*dpr);
  var x=c.getContext('2d');x.scale(dpr,dpr);x.lineWidth=2.6;x.lineCap='round';x.lineJoin='round';x.strokeStyle='#1F2A38';
  if(SIG.oid!==UI.recvOrder){SIG={oid:UI.recvOrder,dirty:false,data:null,name:null};}
  if(SIG.name!=null&&$('#sig_n'))$('#sig_n').value=SIG.name;
  if(SIG.data){var im=new Image();im.onload=function(){x.drawImage(im,0,0,r.width,r.height);};im.src=SIG.data;var hh=c.parentNode.querySelector('.sighint');if(hh)hh.hidden=true;}
  var nm=$('#sig_n');if(nm)nm.addEventListener('input',function(){SIG.name=nm.value;});
  var down=false,last=null;
  var pt=function(e){var b=c.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};};
  c.addEventListener('pointerdown',function(e){e.preventDefault();down=true;last=pt(e);c.setPointerCapture(e.pointerId);var h=c.parentNode.querySelector('.sighint');if(h)h.hidden=true;});
  c.addEventListener('pointermove',function(e){if(!down)return;e.preventDefault();var p=pt(e);x.beginPath();x.moveTo(last.x,last.y);x.lineTo(p.x,p.y);x.stroke();last=p;SIG.dirty=true;});
  var up=function(){if(down&&SIG.dirty)SIG.data=c.toDataURL('image/png');down=false;};c.addEventListener('pointerup',up);c.addEventListener('pointercancel',up);
}
function sigErase(){var c=$('#sigc');if(!c)return;c.getContext('2d').clearRect(0,0,c.width,c.height);SIG.dirty=false;SIG.data=null;var h=c.parentNode.querySelector('.sighint');if(h)h.hidden=false;}
async function sigSave(btn){
  var o=byId('orders',UI.recvOrder),c=$('#sigc'),n=(($('#sig_n')||{}).value||'').trim();if(!o||!c)return;
  if(!n){toast('כתוב את שם מי שבדק.');$('#sig_n').focus();return;}
  if(!SIG.dirty){toast('חתום קודם במסגרת.');return;}
  btn.disabled=true;btn.textContent='שומר…';
  try{
    var blob=await new Promise(function(res){c.toBlob(res,'image/png');});
    var pth=AUTH.uid+'/sig-'+Date.now()+'-'+Math.random().toString(36).slice(2,6)+'.png';
    var u=await sb.storage.from('photos').upload(pth,blob,{contentType:'image/png'});if(u.error)throw u.error;
    var su=await sb.storage.from('photos').createSignedUrl(pth,21600);if(su.data)PHOTO[pth]=su.data.signedUrl;
    var r=await sb.from('orders').update({recv_signature:pth,recv_signed_by:n,recv_signed_at:new Date().toISOString()}).eq('id',o.id).select('id');
    if(r.error||!r.data||!r.data.length)throw r.error||new Error('x');
    SIG={oid:null,dirty:false,data:null,name:null};await loadTable('orders');toast('החתימה נשמרה ✓');
  }catch(e){btn.disabled=false;btn.innerHTML=ico('check',20)+'שמור חתימה';toast('החתימה לא נשמרה. נסה שוב.');}
}
async function sigClear(){
  var o=byId('orders',UI.recvOrder);if(!o||!confirm('למחוק את החתימה ולחתום מחדש?'))return;
  var r=await sb.from('orders').update({recv_signature:null,recv_signed_by:null,recv_signed_at:null}).eq('id',o.id);if(r.error){toast('לא נמחקה.');return;}
  await loadTable('orders');
}
render();
if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){});});}
/* new version check: an app left open picks up an update by itself */
var VCHK=0;
function checkNewVersion(){
  if(!APP_VER||Date.now()-VCHK<60000)return;VCHK=Date.now();
  fetch('index.html?_='+Date.now(),{cache:'no-store'}).then(function(r){return r.ok?r.text():'';}).then(function(t){
    var m=/app\.js\?v=(\d+)/.exec(t||'');if(!m||m[1]===APP_VER)return;
    if(!form&&!document.querySelector('.stmenu')){location.reload();return;}
    if(document.querySelector('.vbar'))return;
    var d=document.createElement('div');d.className='utoast vbar';d.setAttribute('role','status');
    d.innerHTML='<span>יש גרסה חדשה ('+m[1]+')</span><button type="button">עדכן</button>';
    d.querySelector('button').onclick=function(){location.reload();};document.body.appendChild(d);
  }).catch(function(){});
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')checkNewVersion();});
setInterval(checkNewVersion,10*60000);
})();
