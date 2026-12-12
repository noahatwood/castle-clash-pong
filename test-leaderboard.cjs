const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>{errors.push(e);console.error(e.message)});
    // Expose scoring only in the test response so matches finish deterministically.
    const html=fs.readFileSync('index.html','utf8').replace('function award(i){',
      'window.point=i=>{paused=false;award(i)}; function award(i){');
    await page.route('http://game.test/**',route=>{
      if(route.request().url().endsWith('supabase-config.js'))return route.fulfill({body:'',contentType:'application/javascript'});
      if(route.request().url().endsWith('leaderboard.js'))return route.fulfill({path:'leaderboard.js',contentType:'application/javascript'});
      const pathname=new URL(route.request().url()).pathname;
      if(pathname.startsWith('/assets/art/') || /^\/online-(lobby|match)[.]js$/.test(pathname)){
        return route.fulfill({path:pathname.slice(1)});
      }
      return route.fulfill({body:html,contentType:'text/html; charset=utf-8'});
    });
    await page.goto('http://game.test/');
    const rows=()=>page.locator('#localLeaderboardRows tbody tr').evaluateAll(list=>
      list.map(tr=>Array.from(tr.cells,c=>c.textContent)));
    async function match(mode,winner){
      await page.evaluate(({mode,winner})=>{
        document.querySelector('[data-count="'+mode+'"]').click();
        document.getElementById('n1').value='Blue';
        document.getElementById('n2').value='<b>Red</b>';
        document.getElementById('start').click();
        if(winner!==null)for(let i=0;i<7;i++)window.point(winner);
      },{mode,winner});
    }
    await match(1,1);
    assert.deepEqual(await rows(),[]);
    await page.reload();
    await match(1,0);
    assert.deepEqual(await rows(),[['1','Blue','1','1']]);
    await page.reload();
    await match(2,1);
    assert.deepEqual(await rows(),[['1','<b>Red</b>','1','0'],['2','Blue','1','2']]);
    assert.equal(await page.locator('#localLeaderboardRows td b').count(),0);
    await page.evaluate(()=>localStorage.setItem('castlePowerups','{"instant":1}'));
    await page.reload();
    await match(1,null);
    await page.reload();
    assert.deepEqual((await rows())[0],['1','Blue','2','2']);
    await page.evaluate(()=>{
      for(let i=0;i<12;i++)castleLeaderboard.recordMatch(['A'+i,'Bot'],0,1,0);
      castleLeaderboard.recordMatch(['a9','Bot'],0,1,0);
    });
    assert.equal((await rows()).length,10);
    assert.deepEqual((await rows())[0],['1','A9','2','0']);
    page.on('dialog',dialog=>dialog.accept());
    await Promise.all([page.waitForEvent('load'),page.click('#resetAll')]);
    assert.deepEqual(await rows(),[]);
    assert.equal(await page.evaluate(()=>localStorage.getItem('castleLeaderboardV1')),null);
    assert.deepEqual(errors,[]);
    console.log('Leaderboard checks passed');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
