const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  const page=await browser.newPage();
  const html=fs.readFileSync('index.html','utf8').replace('renderShop();loop();',`
   window.gameTest={
    frame:loop,
    state:()=>({y:paddles[0].y,ballX:ball.x,bot:paddles[1].y,difficulty,coins,chest:coinBallPowerActive,clock:activePlayMs}),
    win:seat=>{scores[seat]=6;award(seat);}
   };
   renderShop();loop();
  `);
  await page.addInitScript(()=>{
   window.requestAnimationFrame=()=>1;
   if(!localStorage.getItem('castlePowerups')){
    localStorage.setItem('castlePowerups',JSON.stringify({chest:0,mushroom:true}));
   }
  });
  await page.route('https://game.test/**',route=>route.request().url().endsWith('.js')
   ?route.fulfill({body:'',contentType:'application/javascript'})
   :route.fulfill({body:html,contentType:'text/html; charset=utf-8'}));
  await page.goto('https://game.test/');
  await page.evaluate(()=>document.getElementById('skipIntro').click());
  await page.locator('#introMovie').waitFor({state:'hidden'});
  const run=async(speed)=>page.evaluate(speed=>{
   document.querySelector('[data-count="1"]').click();
   const setting=document.getElementById('gameSpeed');
   setting.value=speed;
   setting.dispatchEvent(new Event('change'));
   document.getElementById('difficulty').value='easy';
   document.getElementById('start').click();
   const before=gameTest.state();
   dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));
   gameTest.frame(0);
   gameTest.frame(100);
   dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}));
   const after=gameTest.state();
   gameTest.win(0);
   return {step:before.y-after.y,ball:Math.abs(before.ballX-after.ballX),after,earned:gameTest.state().coins-before.coins};
  },speed);
  const slow=await run('0.5');
  assert.equal(slow.after.difficulty,'easy');
  assert.equal(slow.after.chest,true);
  assert.equal(slow.earned,9);
  await page.reload();
  assert.equal(await page.locator('#gameSpeed').inputValue(),'0.5');
  const normal=await run('1');
  assert.equal(normal.step,2*slow.step);
  assert.equal(normal.ball,2*slow.ball);
  assert.equal(normal.after.chest,true);
  assert.equal(normal.earned,9);
  await page.evaluate(()=>{
   document.getElementById('start').click();
   const balance=gameTest.state().coins;
   gameTest.win(1);
   if(gameTest.state().coins!==balance)throw Error('A bot win awarded coins');
   document.getElementById('shopBtn').click();
  });
  const chest=page.locator('#powerupShop button').filter({hasText:'Treasure Chest'});
  assert.equal(await chest.isDisabled(),true);
  console.log('Game speed and permanent item checks passed');
 }finally{
  await browser.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1});
