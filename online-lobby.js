(function(){
 'use strict';
 const config=window.castleSupabase;
 const entry=document.getElementById('onlineMode');
 if(!entry || !config?.onlineEnabled)return;
 const panel=document.getElementById('onlineLobby');
 const status=panel.querySelector('[role=status]');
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
 function displayLobby(){
  panel.hidden=false;
  menu.style.display='none';
  shop.disabled=quit.disabled=true;
 }
 let client,room,request,poll,busy=false,refreshing=false,matchActive=false;

 const inviteFrom=value=>{
  const text=value.trim().split('#invite=').at(-1);
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(text)?text:'';
 };
 if(location.hash.startsWith('#invite=')){
  inviteInput.value=inviteFrom(location.hash);
  history.replaceState(history.state,'',location.pathname+location.search);
  displayLobby();
 }
 async function connect(){
  if(!client){
   const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
   client=createClient(config.projectUrl,config.publishableKey,{auth:{detectSessionInUrl:false,storageKey:'castle-online-auth'}});
  }
  const session=await client.auth.getSession();
  if(session.error)throw session.error;
  if(!session.data.session){
   const captchaToken=panel.querySelector('[name="cf-turnstile-response"]')?.value;
   if(config.onlineCaptchaSiteKey && !captchaToken)throw Error('Complete the check first.');
   const {error}=await client.auth.signInAnonymously({options:{captchaToken}});
   if(captchaToken)window.turnstile?.reset();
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
 function reset(){
  clearInterval(poll);
  poll=null;
  room=null;
  request=null;
  matchActive=false;
  inviteBox.value='';
  inviteBox.hidden=true;
  approve.hidden=decline.hidden=leave.hidden=true;
  if(start)start.hidden=true;
  if(options)options.hidden=true;
  create.disabled=false;
  form.querySelector('button').disabled=false;
 }
 function updateActions(info){
  const host=info.seat==='host';
  request=info.pending_request;
  approve.hidden=decline.hidden=!request;
  if(options)options.hidden=!host || !window.castleOnlineMatch;
  if(start)start.hidden=!host || info.state!=='ready' || !window.castleOnlineMatch;
  status.textContent={
   waiting:'Waiting for a friend to ask to join.',
   awaiting_approval:host?'A friend wants to join. Approve when they tell you they’re ready.':'Waiting for your friend to approve you.',
   ready:host?'Your friend is ready.':'You’re in! Waiting for the host to start.'
  }[info.state];
  if(info.state==='ready' && window.castleOnlineMatch && !matchActive){
   matchActive=true;
   window.castleOnlineMatch.connect(client,room,info.seat).catch(async()=>{
    await leaveRoom();
    status.textContent='Could not connect the match. Create another room and try again.';
   });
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
  create.disabled=true;
  form.querySelector('button').disabled=true;
  leave.hidden=false;
  poll=setInterval(refresh,3000);
 }
 async function perform(action){
  if(busy)return;
  busy=true;
  try{await action();}
  catch(error){status.textContent=error.message==='Complete the check first.'?error.message:'Could not complete that room action. Try again.';}
  finally{busy=false;}
  if(room)refresh();
 }
 async function leaveRoom(){
  const current=room;
  window.castleOnlineMatch?.disconnect();
  reset();
  panel.hidden=false;
  if(current)await rpc('castle_room_leave',{room_id:current}).catch(()=>{});
 }
 entry.hidden=false;
 entry.onclick=()=>{
  displayLobby();
  panel.scrollIntoView({block:'start'});
 };
 if(config.onlineCaptchaSiteKey){
  const challenge=document.createElement('div');
  challenge.className='cf-turnstile';
  challenge.dataset.sitekey=config.onlineCaptchaSiteKey;
  form.before(challenge);
  const script=document.createElement('script');
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js';
  script.async=true;
  document.head.append(script);
 }
 create.onclick=()=>perform(async()=>{
  if(room)return;
  status.textContent='Creating a private room…';
  const [result]=await rpc('castle_room_create');
  entered(result.room_id);
  const link=new URL(location.pathname,location.origin);
  link.hash='invite='+result.invite;
  inviteBox.value=link.href;
  inviteBox.hidden=false;
  inviteBox.select();
 });
 form.onsubmit=event=>{
  event.preventDefault();
  perform(async()=>{
   if(room)return;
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
 window.castleOnlineLobby={leave:leaveRoom,status:message=>{status.textContent=message;}};
})();
