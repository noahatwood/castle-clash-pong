const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  let host,guest,pending=false,approved=false,hostCreated=false;
  const room='8c4d3c26-8517-4b2e-a22c-03698a0a9a22';
  const invite='87f2f00e-273c-433a-8727-826ba85a3478';
  const pendingId='a35b08d0-fd55-4cc6-b6f7-e5cc01d5a40e';
  const channels=new Map();
  let releaseGuestInput, holdHostUpdates=false;
  const guestInputGate=new Promise(resolve=>{releaseGuestInput=resolve;});
  const mockModule=`
   window.supabase={createClient(){
    const handlers=new Map();
    let realtimeToken;
    let failOnce=location.pathname.endsWith('/host');
    window.mockReceive=(topic,event,payload)=>handlers.get(topic)?.get(event)?.({payload});
    return {
     auth:{
      getSession:async()=>({data:{session:sessionStorage.getItem('testSession')?{access_token:'test-player-token'}:null}}),
      async signInAnonymously(...args){
       if(args.length)throw Error('Sign-in must use the Supabase session alone');
       sessionStorage.setItem('testSession','1');
       return {error:null};
      }
     },
     realtime:{async setAuth(token){realtimeToken=token;}},
     rpc:async(method,args)=>({data:await testRpc(method,args)}),
     channel(topic,opts){
      if(!opts.config.private)throw Error('Expected private channel');
      handlers.set(topic,new Map());
      return {
       topic,
       on(type,{event},listener){handlers.get(topic).set(event,listener);},
       subscribe(callback){
        if(realtimeToken!=='test-player-token')throw Error('Realtime joined before setting the player token');
        if(failOnce){
         failOnce=false;
         callback('CHANNEL_ERROR',Error('Test channel failure'));
        }else callback('SUBSCRIBED');
       },
       async send({event,payload}){await testBroadcast(topic,event,payload);}
      };
     },
     async removeChannel(channel){handlers.delete(channel.topic);}
    };
   }};
  `;
  async function open(role){
   const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:700}});
   await page.exposeFunction('testRpc',async(method)=>{
    if(method==='castle_room_create'){assert.equal(role,'host');assert(!hostCreated);hostCreated=true;return [{room_id:room,invite}];}
    if(method==='castle_room_current')return (role==='host'?hostCreated:pending)?room:null;
    if(method==='castle_room_join'){pending=true;return room;}
    if(method==='castle_room_approve'){assert.equal(role,'host');approved=true;return true;}
    if(method==='castle_room_leave'){approved=pending=false;return true;}
    if(method==='castle_room_status')return [{seat:role,state:approved?'ready':pending?'awaiting_approval':'waiting',pending_request:role==='host'&&pending&&!approved?pendingId:null}];
    throw Error(method);
   });
   await page.exposeFunction('testBroadcast',async(topic,event,payload)=>{
    assert.equal(topic,'castle-match:'+room+':'+role);
    if(role==='guest' && payload.direction!==0)await guestInputGate;
    channels.set(role,payload);
    if(role==='host' && holdHostUpdates)return;
    const other=role==='host'?guest:host;
    await other?.evaluate(({topic,event,payload})=>window.mockReceive?.(topic,event,payload),{topic,event,payload});
   });
   await page.addInitScript(role=>{
    const drawImage=CanvasRenderingContext2D.prototype.drawImage;
    window.drawnSkins={};
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
     const match=image.src?.match(/knight-skin-([0-9]+)[.]png$/);
     if(this.canvas.id==='game' && match)window.drawnSkins[match[1]]=this.getTransform().a<0;
     return drawImage.call(this,image,...args);
    };
    if(role==='host'){
     localStorage.setItem('castleUnlockedMaps','["forest"]');
     localStorage.setItem('castleBallUnlocked','["gem"]');
    }
    localStorage.setItem('castleFullSkinUnlocks',role==='host'?'[1]':'[4]');
    localStorage.setItem('castleFullSkins',role==='host'?'{"0":1}':'{"0":4}');
   },role);
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    assert.equal(url.hostname,'game.test');
    if(url.pathname==='/vendor/supabase/supabase.js')return route.fulfill({body:mockModule,contentType:'application/javascript'});
    if(url.pathname==='/supabase-config.js')return route.fulfill({contentType:'application/javascript',body:"window.castleSupabase={onlineEnabled:true,projectUrl:'https://db.test',publishableKey:'sample'}"});
    const file=path.join(process.cwd(),(url.pathname==='/' || url.pathname==='/host')?'index.html':url.pathname);
    if(!fs.existsSync(file))return route.abort();
    if(url.pathname==='/' || url.pathname==='/host'){
     const html=fs.readFileSync(file,'utf8').replace('renderShop();loop();',`
      window.testGame={paddles,goal(i){scores[i]=6;award(i);}};
      renderShop();loop();
     `);
     return route.fulfill({body:html,contentType:'text/html; charset=utf-8'});
    }
    return route.fulfill({path:file});
   });
   await page.goto(role==='host'?'https://game.test/host':'https://game.test/#invite='+invite);
   await page.locator('#skipIntro').click();
   await page.locator('#introMovie').waitFor({state:'hidden'});
   return page;
  }
  host=await open('host');
  guest=await open('guest');
  assert.equal(new URL(guest.url()).hash,'');
  await host.getByRole('button',{name:'Play online'}).click();
  await host.getByRole('button',{name:'Create room'}).click();
  const share=host.getByLabel('Invite link to share');
  await share.waitFor();
  const originalInvite=await share.inputValue();
  await host.reload();
  await host.locator('#skipIntro').click();
  await host.locator('#introMovie').waitFor({state:'hidden'});
  await share.waitFor();
  assert.equal(await share.inputValue(),originalInvite);
  await host.getByRole('button',{name:'Leave room'}).waitFor();
  await guest.getByRole('button',{name:'Ask to join'}).click();
  await guest.getByText('Waiting for your friend to approve you.').waitFor();
  await guest.reload();
  await guest.locator('#skipIntro').click();
  await guest.locator('#introMovie').waitFor({state:'hidden'});
  await guest.getByText('Waiting for your friend to approve you.').waitFor();
  await host.getByRole('button',{name:'Approve friend'}).click();
  const retry=host.getByRole('button',{name:'Retry match connection'});
  await retry.waitFor();
  await host.waitForTimeout(3200);
  assert.equal(await retry.isVisible(),true);
  assert.equal(await host.getByRole('button',{name:'Start match'}).isVisible(),false);
  await retry.click();
  await host.getByRole('button',{name:'Start match'}).waitFor();
  await host.waitForFunction(()=>document.querySelector('[data-match-ball]').options.length===2);
  await host.locator('[data-match-map]').selectOption('forest');
  await host.locator('[data-match-ball]').selectOption('gem');
  for(let i=0;i<10 && !channels.has('guest');i++)await new Promise(resolve=>setTimeout(resolve,300));
  await host.getByRole('button',{name:'Start match'}).click();
  await guest.locator('#onlineMatchBar').waitFor();
  assert.deepEqual(channels.get('host').settings,{map:'forest',ball:'gem',speed:1,skins:[1,4]});
  await guest.waitForFunction(()=>window.drawnSkins[1]===false && window.drawnSkins[4]===true);
  const initial=await host.evaluate(()=>testGame.paddles[1].y);
  const guestY=await guest.evaluate(()=>testGame.paddles[1].y);
  await guest.keyboard.down('s');
  await guest.waitForFunction(value=>testGame.paddles[1].y>value,guestY);
  assert.equal(await host.evaluate(()=>testGame.paddles[1].y),initial);
  holdHostUpdates=true;
  const lateSnapshot=await guest.evaluate(async()=>{
   const before=testGame.paddles[1].y;
   const snapshot=castleOnlineGame.state();
   snapshot.positions[1]=Math.max(0,before-105);
   castleOnlineGame.apply(snapshot);
   const frames=[];
   for(let i=0;i<6;i++){
    await new Promise(resolve=>requestAnimationFrame(resolve));
    frames.push(testGame.paddles[1].y);
   }
   return [before,...frames];
  });
  assert(lateSnapshot.every((position,i)=>i===0 || position>=lateSnapshot[i-1]),
   'A late snapshot should never yank the guest paddle against held input');
  holdHostUpdates=false;
  releaseGuestInput();
  await host.waitForFunction(value=>testGame.paddles[1].y>value,initial);
  await guest.keyboard.up('s');
  await guest.getByRole('button',{name:'Move Red Knight up'}).waitFor();
  await host.evaluate(()=>testGame.goal(1));
  await guest.getByText('You win! +15 coins.').waitFor();
  await host.getByText('Your friend wins!').waitFor();
  assert.equal(await guest.locator('#s1').textContent(),'RED KNIGHT 7');
  assert.equal(await guest.evaluate(()=>localStorage.getItem('castleCoins')),'15');
  await guest.getByRole('button',{name:'Leave online match'}).click();
  await guest.getByRole('region',{name:'Private waiting room'}).waitFor();
  console.log('Two-browser online match passed');
 }finally{
  await browser.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1});
