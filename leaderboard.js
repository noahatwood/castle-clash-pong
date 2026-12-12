(function(){
  'use strict';
  const KEY='castleLeaderboardV1';
  const LIMIT=10;
  function cleanName(value){return String(value||'Knight').trim().slice(0,14)||'Knight';}
  function read(){
    try {
      const value=JSON.parse(localStorage.getItem(KEY)||'[]');
      if(!Array.isArray(value))return [];
      return value.filter(row=>row&&typeof row.name==='string'&&Number.isInteger(row.wins)&&row.wins>=0)
        .map(row=>({name:cleanName(row.name),wins:row.wins,losses:Number.isInteger(row.losses)&&row.losses>=0?row.losses:0,
          lastWin:typeof row.lastWin==='string'?row.lastWin:''}))
        .sort((a,b)=>b.wins-a.wins||a.losses-b.losses||a.name.localeCompare(b.name));
    }catch(_){return [];}
  }
  function render(){
    const host=document.getElementById('localLeaderboardRows');
    if(!host)return;
    const rows=read().filter(row=>row.wins>0).slice(0,LIMIT);
    draw(host,rows);
  }
  function draw(host,rows,{online=false}={}){
    host.replaceChildren();
    if(!rows.length){
      const empty=document.createElement('p');
      empty.className='small';
      empty.textContent=online?'No shared matches yet.':'No victories yet. Win a match to appear here!';
      host.appendChild(empty);
      return;
    }
    const table=document.createElement('table');
    table.style.cssText='width:100%;border-collapse:collapse;text-align:left';
    const header=table.createTHead().insertRow();
    const labels=online?['Rank','Nameplate','Player','Wins','Losses']:['Rank','Player','Wins','Losses'];
    for(const label of labels){
      const th=document.createElement('th');
      th.scope='col';
      th.textContent=label;
      th.style.padding='6px';
      header.appendChild(th);
    }

    const body=table.createTBody();
    function addCell(row,value=''){
      const cell=row.insertCell();
      cell.textContent=value;
      cell.style.cssText='padding:6px;border-top:1px solid #67748a;overflow-wrap:anywhere';
      return cell;
    }
    rows.forEach((entry,index)=>{
      const row=body.insertRow();
      addCell(row,String(index+1));
      if(online){
        const plate=addCell(row);
        const image=window.castleNameplates?.image(entry.nameplate);
        if(image)plate.appendChild(image);
      }
      addCell(row,entry.name);
      addCell(row,String(entry.wins));
      addCell(row,String(entry.losses));
    });
    host.appendChild(table);
  }
  function recordMatch(names, winner, mode, playerSeat){
    if(mode!==1 && mode!==2)return;
    const rows=read();
    const labels=names.map(cleanName);
    for(const seat of [winner,1-winner]){
      if(mode===1 && seat!==playerSeat)continue;
      const name=labels[seat];
      const key=name.toLowerCase();
      // A shared nickname gets one victory and no loss against itself.
      if(mode===2 && seat!==winner && key===labels[winner].toLowerCase())continue;
      let entry=rows.find(row=>row.name.toLowerCase()===key);
      if(!entry){
        entry={name,wins:0,losses:0,lastWin:''};
        rows.push(entry);
      }
      if(seat===winner){
        entry.wins++;
        entry.lastWin=new Date().toISOString();
      }else{
        entry.losses++;
      }
    }
    try{
      localStorage.setItem(KEY,JSON.stringify(rows));
    }catch(_){
      const host=document.getElementById('localLeaderboardRows');
      if(host)host.textContent='Unable to save this result. Check browser storage.';
      return;
    }
    render();
    submitOnline?.(labels,winner,mode,playerSeat);
  }
  const {projectUrl,publishableKey=''}=window.castleSupabase||{};
  let submitOnline;
  function setupOnline(){
    const local=document.getElementById('localLeaderboardRows');
    if(!local || !projectUrl || !publishableKey.startsWith('sb_publishable_'))return;
    const panel=document.createElement('section');
    panel.className='panel';
    panel.innerHTML=`
      <b>🌍 ONLINE TOP 10</b>
      <div class="small">Share new results under a knight number or a public nickname. In-game names stay on this device.
      Each browser has its own IDs. Your knight can appear after your first shared match, even if you lose. Reset forgets your IDs but public scores remain.</div>
      <label><input type="checkbox"> Share results from this browser</label>
      <button type="button">Show standings</button>
      <div class="small" role="status"></div><div class="standings"></div>
      <form class="online-profile">
        <div class="small">Choose a player you’ve already shared a match as. Pick a game nickname and skip real names.</div>
        <label>Player to update <select name="player"></select></label>
        <label>Public nickname <input name="nickname" maxlength="14" placeholder="Use my knight number"></label>
        <button type="submit">Save public profile</button>
        <div class="small">Public preview <output></output></div>
        <div class="small" role="status"></div>
      </form>`;
    local.parentElement.after(panel);
    const share=panel.querySelector('input'),button=panel.querySelector('button');
    const status=panel.querySelector('[role=status]'),board=panel.querySelector('.standings');
    const preference='castleShareResults';
    share.checked=localStorage.getItem(preference)==='yes';
    const form=panel.querySelector('.online-profile');
    const blue=document.getElementById('n1');
    const player=form.elements.player;
    const nickname=form.elements.nickname;
    const save=form.querySelector('button');
    const lastPlayerKey='castleLastSharedBlue';
    const preview=form.querySelector('output');
    const profileStatus=form.querySelector('[role=status]');
    const profileKey=label=>'castlePublicNickname:'+label.toLowerCase();
    const tokenKey=label=>'castleKnight:'+label.toLowerCase();
    function previewName(){
      preview.textContent=nickname.value.trim()||'Your knight number';
    }
    function loadNickname(){
      nickname.value=player.value?localStorage.getItem(profileKey(player.value))||'':'';
      previewName();
      nickname.disabled=!player.value;
      save.disabled=!player.value;
      profileStatus.textContent=player.value?'':'Finish a match with sharing on to create a public profile.';
    }
    function loadPlayers(preferred,keepInput=false){
      const previous=player.value;
      const localNames=new Map(read().map(row=>[row.name.toLowerCase(),row.name]));
      const prefix=tokenKey('');
      const keys=Object.keys(localStorage).filter(key=>key.startsWith(prefix))
        .map(key=>key.slice(prefix.length)).filter(Boolean).sort();
      player.replaceChildren(new Option(keys.length?'Choose a saved player':'No shared players yet',''));
      for(const key of keys)player.add(new Option(localNames.get(key)||key,key));
      player.value=[preferred,previous,localStorage.getItem(lastPlayerKey),cleanName(blue.value).toLowerCase(),
        keys.length===1?keys[0]:null].find(key=>keys.includes(key))||'';
      player.disabled=!keys.length;
      if(!keepInput || previous!==player.value)loadNickname();
      if(keys.length && !player.value)profileStatus.textContent='Choose the player whose profile you want to save.';
    }
    nickname.addEventListener('input',previewName);
    player.addEventListener('change',loadNickname);
    form.hidden=!share.checked;
    loadPlayers();
    async function rpc(method,body){
      const response=await fetch(projectUrl+'/rest/v1/rpc/'+method,{
        method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},
        body:JSON.stringify(body),signal:AbortSignal.timeout(10000)
      });
      if(!response.ok){
        if(method==='castle_top_profiles' && response.status===404)return rpc('castle_top',body);
        throw Error('Request failed');
      }
      return response.json();
    }
    let revision=0;
    async function refresh(){
      const current=++revision;
      button.textContent='Refresh standings';
      try{
        const rows=await rpc('castle_top_profiles',{});
        if(current===revision)draw(board,rows,{online:true});
      }catch{
        if(current===revision)board.textContent='Standings unavailable. Try refreshing later.';
      }
    }
    button.onclick=refresh;
    share.onchange=()=>{
      localStorage.setItem(preference,share.checked?'yes':'no');
      status.textContent=share.checked?'Future matches will be shared.':'Sharing off.';
      form.hidden=!share.checked;
      if(share.checked){
        loadPlayers();
        refresh();
      }
    };
    function token(label){
      const key=tokenKey(label);
      const id=localStorage.getItem(key)||crypto.randomUUID();
      localStorage.setItem(key,id);
      return id;
    }
    function equippedPlate(){
      return window.castleNameplates?.equipped()||'';
    }
    form.onsubmit=async event=>{
      event.preventDefault();
      if(!share.checked)return;
      const label=player.value;
      const playerToken=localStorage.getItem(tokenKey(label));
      const publicName=nickname.value.trim();
      if(!playerToken){
        profileStatus.textContent='Finish a shared match as this player before saving their profile.';
        return;
      }
      form.setAttribute('aria-busy','true');
      player.disabled=true;
      nickname.disabled=true;
      save.disabled=true;
      profileStatus.textContent='Saving public profile…';
      try{
        const updated=await rpc('castle_update_profile',{
          player_token:playerToken,nickname:publicName,plate:equippedPlate()
        });
        if(!updated){
          profileStatus.textContent='Share a match as this Blue player first.';
          return;
        }
        localStorage.setItem(profileKey(label),publicName);
        profileStatus.textContent='Public profile saved. Refreshing standings…';
        await refresh();
        profileStatus.textContent='Public profile saved.';
      }catch{
        profileStatus.textContent='Could not save your public profile. Try again.';
      }finally{
        form.removeAttribute('aria-busy');
        player.disabled=false;
        nickname.disabled=false;
        save.disabled=false;
      }
    };
    submitOnline=async(labels,winner,mode,playerSeat)=>{
      if(localStorage.getItem(preference)!=='yes')return;
      try{
        const loser=1-winner;
        const plate=equippedPlate();
        const same=labels[winner].toLowerCase()===labels[loser].toLowerCase();
        const players=await rpc('castle_result',{
          winner:mode===1 && winner!==playerSeat?null:token(labels[winner]),
          loser:mode===1 ? (loser===playerSeat?token(labels[loser]):null)
                         : (same?null:token(labels[loser]))
        });
        const knights=players.map(p=>labels[p.won?winner:loser]+' → '+p.name).join(' · ');
        status.textContent='Result shared online. '+knights;
        const blueKey=labels[playerSeat].toLowerCase();
        localStorage.setItem(lastPlayerKey,blueKey);
        if(!form.hasAttribute('aria-busy'))loadPlayers(player.value||blueKey,true);
        try{
          await rpc('castle_update_profile',{player_token:token(labels[playerSeat]),nickname:null,plate});
        }catch{
          status.textContent+=' Could not update the nameplate.';
        }
        refresh();
      }catch{
        status.textContent='Saved locally. Could not confirm the online result.';
      }
    };
    if(share.checked)refresh();
  }
  document.addEventListener('DOMContentLoaded',setupOnline);
  window.castleLeaderboard={recordMatch,render};
  document.addEventListener('DOMContentLoaded',render);
})();
