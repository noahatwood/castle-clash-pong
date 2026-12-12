const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    // Read paddle positions in the test copy while using the game's normal input handlers.
    const html=fs.readFileSync('index.html','utf8').replace('renderShop();loop();',
      'window.testPaddleY=()=>paddles[0].y;renderShop();loop();');
    async function openGame(options){
      const page=await browser.newPage(options);
      await page.route('https://game.test/**',route=>route.request().url().endsWith('.js')
        ?route.fulfill({body:'',contentType:'application/javascript'})
        :route.fulfill({body:html,contentType:'text/html; charset=utf-8'}));
      await page.goto('https://game.test/');
      await page.locator('#skipIntro').click();
      await page.locator('#introMovie').waitFor({state:'hidden'});
      return page;
    }
    async function start(page,count){
      await page.locator('[data-count="'+count+'"]').click();
      await page.locator('#start').click();
    }
    const phone=await openGame({viewport:{width:390,height:664},isMobile:true,hasTouch:true});
    const controls=phone.locator('#soloTouch');
    await controls.waitFor({state:'hidden'});
    await start(phone,1);
    await controls.waitFor({state:'visible'});
    const cdp=await phone.context().newCDPSession(phone);
    const y=()=>phone.evaluate(()=>window.testPaddleY());
    async function hold(label){
      const box=await phone.getByRole('button',{name:'Move Blue Knight '+label}).boundingBox();
      assert(box && box.y>=0 && box.y+box.height<=phone.viewportSize().height);
      await cdp.send('Input.dispatchTouchEvent',{
        type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]
      });
    }
    async function stop(type){
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:[]});
      await controls.locator('[data-held]').waitFor({state:'hidden'});
      const released=await y();
      await phone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await y(),released);
    }
    const initial=await y();
    await hold('up');
    await phone.waitForFunction(value=>window.testPaddleY()<value,initial);
    await stop('touchEnd');
    const raised=await y();
    await hold('down');
    await phone.waitForFunction(value=>window.testPaddleY()>value,raised);
    await stop('touchCancel');

    await phone.setViewportSize({width:664,height:360});
    await phone.locator('#soloStage').evaluate(stage=>stage.scrollIntoView({block:'start'}));
    const gameBox=await phone.locator('#game').boundingBox();
    const controlBox=await controls.boundingBox();
    assert(gameBox.y>=0 && controlBox.y+controlBox.height<=360);
    await phone.locator('#shopBtn').click();
    await controls.waitFor({state:'hidden'});
    await phone.locator('#closeShop').click();
    await controls.waitFor({state:'visible'});
    await phone.locator('#quit').click();
    await controls.waitFor({state:'hidden'});
    await start(phone,2);
    await controls.waitFor({state:'hidden'});

    const desktop=await openGame({viewport:{width:1000,height:800}});
    await start(desktop,1);
    await desktop.locator('#soloTouch').waitFor({state:'hidden'});
    const desktopY=await desktop.evaluate(()=>window.testPaddleY());
    await desktop.keyboard.down('w');
    await desktop.waitForFunction(value=>window.testPaddleY()<value,desktopY);
    await desktop.keyboard.up('w');
    console.log('Solo touch and keyboard checks passed');
  }finally{
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
