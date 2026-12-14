(function(){
 'use strict';
 const config=window.castleSupabase;
 const entry=document.getElementById('onlineMode');
 if(!entry || !config?.onlineEnabled)return;
 const panel=document.getElementById('onlineLobby');
 const status=panel.querySelector('[role=status]');
 const retry=document.createElement('button');
 retry.type='button';
 retry.textContent='Retry match connection';
 retry.hidden=true;
 status.after(retry);
 const form=panel.querySelector('form');
 const inviteInput=form.elements.invite;
 const create=panel.querySelector('[data-create]');
 const inviteBox=panel.querySelector('[data-invite]');
 const approve=panel.querySelector('[data-approve]');
 const decline=panel.querySelector('[data-decline]');
 const leave=panel.querySelector('[data-leave]');
 const start=panel.querySelector('[data-online-start]');
 const options=panel.querySelector('[data-online-options]');
 const menu=document.getElementById('menu');
 const shop=document.getElementById('shopBtn');
 const quit=document.getElementById('quit');
 const inviteCacheKey='castleWaitingRoomInvite';
 const recoveryKey='castleRecoverWaitingRoom';
 function displayLobby(){
  panel.hidden=false;
  menu.style.display='none';
  shop.disabled=quit.disabled=true;
 }
 let client,room,request,poll,busy=false,refreshing=false,matchConnection='idle';
 let sdkLoad;

 const inviteFrom=value=>{
  const text=value.trim().split('#invite=').at(-1);
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(text)?text:'';
 };
 const openedFromInvite=location.hash.startsWith('#invite=');
 if(openedFromInvite){
  inviteInput.value=inviteFrom(location.hash);
  history.replaceState(history.state,'',location.pathname+location.search);
  displayLobby();
 }
 function loadSdk(){
  if(window.supabase?.createClient)return Promise.resolve(window.supabase);
  if(!sdkLoad){
   sdkLoad=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='./vendor/supabase/supabase.js';
    script.onload=()=>{
     if(window.supabase?.createClient)resolve(window.supabase);
     else reject(Error('The online game library did not load.'));
    };
    script.onerror=()=>{script.remove();reject(Error('The online game library did not load.'));};
    document.head.append(script);
   }).catch(error=>{sdkLoad=null;throw error;});
  }
  return sdkLoad;
 }
 async function connect(allowSignIn=true){
  if(!client){
   const {createClient}=await loadSdk();
   client=createClient(config.projectUrl,config.publishableKey,{auth:{detectSessionInUrl:false,storageKey:'castle-online-auth'}});
  }
  const session=await client.auth.getSession();
  if(session.error)throw session.error;
  if(!session.data.session){
   if(!allowSignIn)return null;
   const {error}=await client.auth.signInAnonymously();
   if(error)throw error;
  }
  return client;
 }
 async function rpc(method,args={}){
  const service=await connect();
  const {data,error}=await service.rpc(method,args);
  if(error)throw error;
  return data;
 }
 function cacheInvite(id,url){
  try{sessionStorage.setItem(inviteCacheKey,JSON.stringify({id,url}));}catch{}
 }
 function restoreInvite(id){
  try{
   const cached=JSON.parse(sessionStorage.getItem(inviteCacheKey)||'null');
   if(cached?.id===id){
    inviteBox.value=cached.url;
    inviteBox.hidden=false;
   }
  }catch{}
 }
 async function recoverRoom(){
  if(room)return true;
  const service=await connect(false);
  if(!service)return false;
  const {data,error}=await service.rpc('castle_room_current');
  if(error)throw error;
  if(!data)return false;
  entered(data);
  restoreInvite(data);
  return true;
 }
 function reset(){
  clearInterval(poll);
  poll=null;
  room=null;
  try{sessionStorage.removeItem(recoveryKey);}catch{}
  request=null;
  matchConnection='idle';
  retry.hidden=true;
  inviteBox.value='';
  inviteBox.hidden=true;
  approve.hidden=decline.hidden=leave.hidden=true;
  if(start)start.hidden=true;
  if(options)options.hidden=true;
  create.disabled=false;
  form.querySelector('button').disabled=false;
 }
 async function connectMatch(info){
  const current=room;
  matchConnection='connecting';
  updateActions(info);
  try{
   await window.castleOnlineMatch.connect(client,room,info.seat);
   if(room!==current || matchConnection!=='connecting')return;
   matchConnection='connected';
  }catch(error){
   if(room!==current || matchConnection!=='connecting')return;
   console.warn('Match connection failed',error?.message||String(error));
   matchConnection='failed';
  }
  updateActions(info);
 }
 function updateActions(info){
  const host=info.seat==='host';
  const ready=info.state==='ready';
  request=info.pending_request;
  approve.hidden=decline.hidden=!request;
  if(!ready && matchConnection!=='idle'){
   window.castleOnlineMatch?.disconnect();
   matchConnection='idle';
  }
  retry.hidden=!ready || matchConnection!=='failed';
  retry.onclick=()=>void connectMatch(info);
  if(options)options.hidden=!host || !window.castleOnlineMatch;
  const peerReady=window.castleOnlineMatch?.hasPeer();
  if(start)start.hidden=!host || !ready || matchConnection!=='connected' || !peerReady;
  if(!ready){
   status.textContent=info.state==='waiting'?'Waiting for a friend to ask to join.':
    host?'A friend wants to join. Approve when they tell you they’re ready.':'Waiting for your friend to approve you.';
   return;
  }
  if(!window.castleOnlineMatch){
   status.textContent=host?'Your friend is ready.':'You’re in! Waiting for the host to start.';
   return;
  }
  if(matchConnection==='failed'){
   status.textContent='Could not connect the match. Retry or leave the room.';
  }else if(matchConnection==='connected'){
   status.textContent=host?(peerReady?'Your friend is ready.':'Connected. Waiting for your friend’s game…'):
    'You’re in! Waiting for the host to start.';
  }else{
   status.textContent='Connecting to the private match…';
   if(matchConnection==='idle')void connectMatch(info);
  }
 }
 async function refresh(){
  if(!room || busy || refreshing)return;
  const current=room;
  refreshing=true;
  try{
   const [info]=await rpc('castle_room_status',{room_id:current});
   if(room!==current)return;
   if(!info){
    window.castleOnlineMatch?.disconnect();
    reset();
    panel.hidden=false;
    status.textContent='This room has closed or expired.';
   }else if(!window.castleOnlineMatch?.playing()){
    updateActions(info);
   }
  }catch{
   if(room===current && !window.castleOnlineMatch?.playing())status.textContent='Checking the room again…';
  }finally{refreshing=false;}
 }
 function entered(id){
  room=id;
  try{sessionStorage.setItem(recoveryKey,'1');}catch{}
  create.disabled=true;
  form.querySelector('button').disabled=true;
  leave.hidden=false;
  poll=setInterval(refresh,3000);
 }
 async function perform(action){
  if(busy)return;
  busy=true;
  create.disabled=form.querySelector('button').disabled=true;
  try{await action();}
  catch(error){
   if(error.code==='anonymous_provider_disabled'){
    status.textContent='Online sign-in is off. Ask the game owner to enable anonymous sign-ins in Supabase.';
   }else if(error.message==='The waiting rooms are full'){
    status.textContent='Both waiting rooms are in use. Try again after one closes.';
   }else if(error.status===429){
    status.textContent='Too many sign-in attempts. Wait a bit and try again.';
   }else status.textContent='Could not complete that room action. Try again.';
  }
  finally{
   busy=false;
   create.disabled=form.querySelector('button').disabled=Boolean(room);
  }
  if(room)refresh();
 }
 async function leaveRoom(){
  const current=room;
  window.castleOnlineMatch?.disconnect();
  reset();
  panel.hidden=false;
  if(current){
   try{await rpc('castle_room_leave',{room_id:current});}
   catch(error){
    entered(current);
    restoreInvite(current);
    throw error;
   }
   try{sessionStorage.removeItem(inviteCacheKey);}catch{}
  }
 }
 entry.hidden=false;
 entry.onclick=()=>{
  displayLobby();
  panel.scrollIntoView({block:'start'});
  void perform(recoverRoom);
 };

 create.onclick=()=>perform(async()=>{
  if(await recoverRoom())return;
  status.textContent='Creating a private room…';
  const [result]=await rpc('castle_room_create');
  entered(result.room_id);
  const link=new URL(location.pathname,location.origin);
  link.hash='invite='+result.invite;
  cacheInvite(result.room_id,link.href);
  inviteBox.value=link.href;
  inviteBox.hidden=false;
  inviteBox.select();
 });
 form.onsubmit=event=>{
  event.preventDefault();
  perform(async()=>{
   if(await recoverRoom())return;
   const invite=inviteFrom(inviteInput.value);
   if(!invite){status.textContent='Paste the full invite link or code.';return;}
   status.textContent='Asking to join…';
   const id=await rpc('castle_room_join',{invite});
   if(!id){status.textContent='That room is full, expired, or unavailable. Check the invite and try again.';return;}
   inviteInput.value='';
   entered(id);
  });
 };
 function decide(allow_guest){
  return perform(async()=>{
   if(!room || !request)return;
   await rpc('castle_room_approve',{room_id:room,pending_request:request,allow_guest});
  });
 }
 approve.onclick=()=>decide(true);
 decline.onclick=()=>decide(false);
 leave.onclick=()=>perform(async()=>{
  await leaveRoom();
  status.textContent='You left the room.';
 });
 panel.querySelector('[data-back]').onclick=()=>perform(async()=>{
  await leaveRoom();
  panel.hidden=true;
  menu.style.display='block';
  shop.disabled=quit.disabled=false;
 });
 if(start)start.onclick=()=>window.castleOnlineMatch?.start();
 window.castleOnlineLobby={
  async leave(){
   try{await leaveRoom();return true;}
   catch{status.textContent='Could not leave the room. Try again.';return false;}
  },
  status:message=>{status.textContent=message;}
 };
 let wasInRoom=false;
 try{wasInRoom=sessionStorage.getItem(recoveryKey)==='1';}catch{}
 if(wasInRoom)displayLobby();
 if(openedFromInvite || wasInRoom)void perform(async()=>{
  if(!await recoverRoom() && wasInRoom){
   reset();
   status.textContent='This room has closed or expired.';
  }
 });
})();
