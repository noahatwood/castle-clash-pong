// Two isolated browsers share the actual migration through a local RPC adapter.
const {chromium}=require('playwright');
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs');
const assert=require('node:assert/strict');

(async()=>{
  const db=new PGlite();
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    const migrations='supabase/migrations';
    await db.exec('create role anon; create role authenticated');
    for(const file of fs.readdirSync(migrations).filter(name=>name.endsWith('.sql')).sort()){
      await db.exec(fs.readFileSync(migrations+'/'+file,'utf8'));
    }
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from castle_standings'),/permission denied/);
    const config="window.castleSupabase={projectUrl:'https://game.test',publishableKey:'sb_publishable_test'}";
    const requests=[];
    let offline=false;
    async function player(){
      const page=await browser.newPage();
      page.setDefaultTimeout(15000);
      await page.route('**/*',async route=>{
        const req=route.request(),path=new URL(req.url()).pathname;
        if(path==='/')return route.fulfill({path:'index.html',contentType:'text/html; charset=utf-8'});
        if(path==='/supabase-config.js')return route.fulfill({body:config,contentType:'application/javascript'});
        if(path==='/leaderboard.js')return route.fulfill({path:'leaderboard.js',contentType:'application/javascript'});
        if(path.startsWith('/assets/art/') || /^\/online-(lobby|match)[.]js$/.test(path)){
          return route.fulfill({path:path.slice(1)});
        }
        if(!path.startsWith('/rest/v1/rpc/'))return route.abort();
        requests.push(req.postData());
        assert.equal(req.headers().apikey,'sb_publishable_test');
        if(offline)return route.abort();
        const {winner,loser,player_token,nickname,plate}=req.postDataJSON();
        if(path.endsWith('/castle_update_profile')){
          const updated=await db.query('select castle_update_profile($1,$2,$3) as updated',[player_token,nickname,plate]);
          return route.fulfill({json:updated.rows[0].updated});
        }
        const result=path.endsWith('/castle_result')
          ? await db.query('select * from castle_result($1,$2)',[winner,loser])
          : await db.query('select * from castle_top_profiles()');
        await route.fulfill({json:result.rows});
      });
      await page.goto('https://game.test/');
      return page;
    }
    const a=await player(),b=await player();
    const match=(page,mode,winner)=>page.evaluate(([mode,winner])=>
      castleLeaderboard.recordMatch(['PrivateBlue','PrivateRed'],winner,mode,0),[mode,winner]);
    await a.evaluate(()=>localStorage.setItem('castleEquippedNameplate','heart'));
    await a.reload();
    await a.locator('#n1').fill('PrivateBlue');
    await match(a,1,0);
    assert.equal(requests.length,0);
    await a.getByLabel('Share results').check();
    await a.locator('.standings p').waitFor();
    await match(a,2,1);
    await a.getByText(/Result shared online/).waitFor();
    const {winner,loser}=JSON.parse(requests.find(s=>s.includes('winner')));
    await assert.rejects(db.query('select * from castle_result($1,$2)',[winner,loser]),/too close/);
    const firstRows=a.locator('.standings tbody tr');
    await firstRows.nth(1).waitFor();
    assert.deepEqual(await firstRows.nth(0).locator('td').allTextContents().then(cells=>cells.slice(-2)),['1','0']);
    assert.deepEqual(await firstRows.nth(1).locator('td').allTextContents().then(cells=>cells.slice(-2)),['0','1']);
    await b.getByText('Show standings').click();
    await b.locator('.standings tbody tr').nth(1).waitFor();
    assert.deepEqual(await b.locator('.standings td').allTextContents(),await a.locator('.standings td').allTextContents());
    assert(!requests.join('').includes('Private'));
    assert.deepEqual(await b.locator('.standings th').allTextContents(),['Rank','Nameplate','Player','Wins','Losses']);
    assert.equal(await b.locator('.standings img').count(),1);
    const equippedRow=b.locator('.standings tbody tr').nth(1);
    await equippedRow.locator('td').nth(1).getByRole('img',{name:'Heart'}).waitFor();
    assert.match(await equippedRow.locator('td').nth(2).textContent(),/^Knight /);
    assert.equal(await equippedRow.locator('td').nth(2).locator('img').count(),0);
    assert.equal(await b.locator('.standings tbody tr').nth(0).locator('img').count(),0);
    assert.equal(await b.locator('.standings tbody tr').nth(1).locator('img').getAttribute('alt'),'Heart');
    const save=a.getByRole('button',{name:'Save public profile'});
    const nickname=a.getByLabel('Public nickname');
    const profileRow=b.locator('.standings tbody tr').nth(1);
    async function saveNickname(value){
      await nickname.fill(value);
      await save.click();
      await a.getByText('Public profile saved.').waitFor();
      await b.getByRole('button',{name:'Refresh standings'}).click();
      await profileRow.getByText(value||/^Knight /).waitFor();
    }
    await saveNickname('WaffleKnight');
    await saveNickname('PongPal');
    await saveNickname('');
    assert.deepEqual((await profileRow.locator('td').allTextContents()).slice(-2),['0','1']);
    await a.evaluate(()=>localStorage.setItem('castleEquippedNameplate','tower'));
    await a.reload();
    await a.getByRole('button',{name:'Save public profile'}).waitFor();
    assert.equal(await a.locator('#n1').inputValue(),'Blue Knight');
    assert.equal(await a.getByLabel('Player to update').inputValue(),'privateblue');
    await saveNickname('');
    await profileRow.locator('img[alt="Castle Tower"]').waitFor();
    assert.deepEqual((await profileRow.locator('td').allTextContents()).slice(-2),['0','1']);
    await b.getByLabel('Share results').check();
    await match(b,1,1);
    await b.locator('section [role=status]').filter({hasText:'PrivateBlue'}).waitFor();
    assert.equal(JSON.parse(requests.findLast(s=>s.includes('winner'))).winner,null);
    await b.locator('.standings tbody tr').nth(2).waitFor();
    await a.getByRole('button',{name:'Refresh standings'}).click();
    await a.locator('.standings tbody tr').nth(2).waitFor();
    assert.deepEqual(await a.locator('.standings td').allTextContents(),await b.locator('.standings td').allTextContents());
    offline=true;
    await match(a,1,0);
    await a.getByText(/Could not confirm/).waitFor();
    assert.equal(await a.locator('#localLeaderboardRows tbody tr').count(),2);
    console.log('Shared standings passed');
  }finally{
    await browser.close();
    await db.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
