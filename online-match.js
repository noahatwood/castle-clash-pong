(function(){
 'use strict';

 const lobby=window.castleOnlineLobby;
 const game=window.castleOnlineGame;
 if(!lobby || !game)return;

 const lobbyPanel=document.getElementById('onlineLobby');
 const matchBar=document.getElementById('onlineMatchBar');
 const message=matchBar.querySelector('[role=status]');
 const map=lobbyPanel.querySelector('[data-match-map]');
 const ball=lobbyPanel.querySelector('[data-match-ball]');
 let current;

 function setOptions(select,items,selected){
  select.replaceChildren(...items.map(item=>new Option(item.name,item.id)));
  if(items.some(item=>String(item.id)===String(selected)))select.value=selected;
 }

 function validState(state){
  return Array.isArray(state?.positions) && state.positions.length===2 &&
   state.positions.every(value=>Number.isFinite(value) && value>=0 && value<=560) &&
   Number.isFinite(state.x) && Math.abs(state.x)<1100 &&
   Number.isFinite(state.y) && state.y>=0 && state.y<=560 &&
   Array.isArray(state.scores) && state.scores.length===2 &&
   state.scores.every(value=>Number.isInteger(value) && value>=0 && value<=7) &&
   !(state.scores[0]===7 && state.scores[1]===7);
 }

 function onBroadcast(channel,event,handler){
  channel.on('broadcast',{event},({payload})=>handler(payload));
 }
 function ready(channel){
  return new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Channel timed out')),10000);
   channel.subscribe((status,error)=>{
    if(status==='SUBSCRIBED'){clearTimeout(timeout);resolve();}
    if(status==='CHANNEL_ERROR' || status==='TIMED_OUT' || status==='CLOSED'){
     clearTimeout(timeout);
     reject(error || Error('Channel unavailable'));
    }
   });
  });
 }
 function send(channel,event,payload){
  // The latest state is sent again on the next tick.
  void channel.send({type:'broadcast',event,payload}).catch(()=>{});
 }
 function showMatch(seat,settings){
  game.begin(seat,settings);
  lobbyPanel.hidden=true;
  matchBar.hidden=false;
  message.textContent='First to 7 wins.';
 }
 function disconnect(){
  const match=current;
  if(!match)return;
  current=null;
  clearInterval(match.timer);
  for(const channel of [match.host,match.guest])if(channel)void match.client.removeChannel(channel);
  if(match.settings)game.end();
  matchBar.hidden=true;
 }
 async function timeout(){
  if(await lobby.leave())lobby.status('The connection was lost. Create a new room to play again.');
 }
 function monitorConnection(match,now){
  if(now-match.lastSeen<=1500)return false;
  game.hold(true);
  message.textContent='Connection paused. Waiting for your friend…';
  if(now-match.lastSeen>30000)void timeout();
  return true;
 }
 function winner(state){
  return state.scores.indexOf(7);
 }
 function showWinner(match,seat){
  if(match.finished)return;
  match.finished=true;
  game.hold(true);
  if(match.seat===0)clearInterval(match.timer);
  else setTimeout(()=>clearInterval(match.timer),2000);
  // Finish is processed once for this room/session, including repeated snapshots.
  if(seat===match.seat)game.reward(match.room);
  message.textContent=seat===match.seat?'You win! +15 coins.':'Your friend wins!';
 }

 async function connect(client,room,role){
  disconnect();
  const cosmetics=game.options();
  const match={client,room,seat:role==='host'?0:1,
   skin:cosmetics.skin,otherSkin:-1,lastSeen:0,received:-1,sent:0,settings:null,finished:false,
   lastInputAt:-Infinity,lastDirection:null};
  current=match;
  try{
   // Authenticate Realtime before the first private channel join.
   const {data,error}=await client.auth.getSession();
   if(error)throw error;
   if(!data.session?.access_token)throw Error('Missing player session');
   await client.realtime.setAuth(data.session.access_token);
  }catch(error){
   if(current!==match)return;
   disconnect();
   throw error;
  }
  if(current!==match)return;
  const root='castle-match:'+room+':';
  const host=match.host=client.channel(root+'host',{config:{private:true}});
  const guest=match.guest=client.channel(root+'guest',{config:{private:true}});

  if(match.seat===0){
   setOptions(map,cosmetics.maps,cosmetics.map);
   setOptions(ball,cosmetics.balls,cosmetics.ball);
   onBroadcast(guest,'input',payload=>{
    if(current!==match || !payload || ![-1,0,1].includes(payload.direction) ||
       !Number.isSafeInteger(payload.sequence) || payload.sequence<=match.received)return;
    match.received=payload.sequence;
    match.lastSeen=performance.now();
    match.otherSkin=game.skin(payload.skin);
    game.remoteInput(payload.direction);
    if(match.settings && payload.finished===winner(game.state()) && payload.finished>=0){
     showWinner(match,payload.finished);
    }
   });
  }else{
   onBroadcast(host,'state',payload=>{
    if(current!==match || !payload || !Number.isSafeInteger(payload.sequence) ||
       payload.sequence<=match.received || !validState(payload.state))return;
    const settings=game.validate(payload.settings);
    if(!settings)return;
    match.received=payload.sequence;
    match.lastSeen=performance.now();
    if(!match.settings){
     match.settings=settings;
     showMatch(1,settings);
    }
    game.apply(payload.state);
    const seat=winner(payload.state);
    if(seat>=0){
     match.acceptedWinner=seat;
     showWinner(match,seat);
    }else{
     game.hold(false);
     message.textContent='First to 7 wins.';
    }
   });
  }

  try{
   await Promise.all([ready(host),ready(guest)]);
  }catch(error){
   if(current!==match)return;
   disconnect();
   throw error;
  }
  if(current!==match)return;
  match.connected=true;
  match.timer=setInterval(()=>{
   const now=performance.now();
   if(match.seat===1){
    if(match.settings && !match.finished)monitorConnection(match,now);
    const direction=game.direction();
    const elapsed=now-match.lastInputAt;
    // Send changes early, with a regular heartbeat and a 10 Hz ceiling.
    if(elapsed>=200 || (elapsed>=100 && direction!==match.lastDirection)){
     match.lastInputAt=now;
     match.lastDirection=direction;
     send(guest,'input',{sequence:match.sent++,direction,skin:match.skin,finished:match.acceptedWinner});
    }
   }else if(match.settings){
    const state=game.state();
    if(!match.finished && monitorConnection(match,now))return;
    if(!match.finished){
     if(now-match.lastSeen>500)game.remoteInput(0);
     game.hold(false);
    }
    send(host,'state',{sequence:match.sent++,settings:match.settings,state});
    if(!match.finished)message.textContent=winner(state)<0?'First to 7 wins.':'Confirming the result…';
   }
  },match.seat===0?100:25);
 }

 function start(){
  const match=current;
  if(!match || match.seat!==0 || match.settings)return;
  if(!match.connected || !match.lastSeen || performance.now()-match.lastSeen>1500){
   lobby.status('Your friend is still connecting. Try again in a moment.');
   return;
  }
  match.settings=game.validate({map:map.value,ball:ball.value,speed:game.options().speed,
   skins:[match.skin,match.otherSkin]});
  if(match.settings)showMatch(0,match.settings);
 }

 matchBar.querySelector('button').onclick=async()=>{
  if(await lobby.leave())lobby.status('You left the room.');
 };
 window.castleOnlineMatch={
  connect,start,disconnect,
  playing:()=>Boolean(current?.settings),
  hasPeer:()=>Boolean(current?.connected && current.lastSeen && performance.now()-current.lastSeen<=1500)
 };
})();
