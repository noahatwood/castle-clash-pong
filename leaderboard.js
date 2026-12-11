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
  function draw(host,rows){
    host.replaceChildren();
    if(!rows.length){const empty=document.createElement('p');empty.className='small';empty.textContent='No victories yet. Win a match to appear here!';host.appendChild(empty);return;}
    const table=document.createElement('table');
    table.style.cssText='width:100%;border-collapse:collapse;text-align:left';
    const head=document.createElement('thead'),tr=document.createElement('tr');
    ['Rank','Player','Wins','Losses'].forEach(label=>{const th=document.createElement('th');th.textContent=label;th.style.padding='6px';tr.appendChild(th);});
    head.appendChild(tr);table.appendChild(head);
    const body=document.createElement('tbody');
    rows.forEach((entry,index)=>{const row=document.createElement('tr');
      [String(index+1),entry.name,String(entry.wins),String(entry.losses)].forEach(value=>{const td=document.createElement('td');td.textContent=value;td.style.cssText='padding:6px;border-top:1px solid #67748a;overflow-wrap:anywhere';row.appendChild(td);});
      body.appendChild(row);
    });table.appendChild(body);host.appendChild(table);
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
      <div class="small">Share new results under assigned knight IDs. Names stay here.
      Each browser has its own IDs. Your knight can appear after your first shared match, even if you lose. Reset forgets your IDs but public scores remain.</div>
      <label><input type="checkbox"> Share results from this browser</label>
      <button type="button">Show standings</button>
      <div class="small" role="status"></div><div class="standings"></div>`;
    local.parentElement.after(panel);
    const share=panel.querySelector('input'),button=panel.querySelector('button');
    const status=panel.querySelector('[role=status]'),board=panel.querySelector('.standings');
    const preference='castleShareResults';
    share.checked=localStorage.getItem(preference)==='yes';
    async function rpc(method,body){
      const response=await fetch(projectUrl+'/rest/v1/rpc/'+method,{
        method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},
        body:JSON.stringify(body),signal:AbortSignal.timeout(10000)
      });
      if(!response.ok)throw Error('Request failed');
      return response.json();
    }
    let revision=0;
    async function refresh(){
      const current=++revision;
      button.textContent='Refresh standings';
      try{
        const rows=await rpc('castle_top',{});
        if(current===revision)draw(board,rows);
      }catch{
        if(current===revision)board.textContent='Standings unavailable. Try refreshing later.';
      }
    }
    button.onclick=refresh;
    share.onchange=()=>{
      localStorage.setItem(preference,share.checked?'yes':'no');
      status.textContent=share.checked?'Future matches will be shared.':'Sharing off.';
      if(share.checked)refresh();
    };
    function token(label){
      const key='castleKnight:'+label.toLowerCase();
      const id=localStorage.getItem(key)||crypto.randomUUID();
      localStorage.setItem(key,id);
      return id;
    }
    submitOnline=async(labels,winner,mode,playerSeat)=>{
      if(localStorage.getItem(preference)!=='yes')return;
      try{
        const loser=1-winner;
        const same=labels[winner].toLowerCase()===labels[loser].toLowerCase();
        const players=await rpc('castle_result',{
          winner:mode===1 && winner!==playerSeat?null:token(labels[winner]),
          loser:mode===1 ? (loser===playerSeat?token(labels[loser]):null)
                         : (same?null:token(labels[loser]))
        });
        const knights=players.map(p=>labels[p.won?winner:loser]+' → '+p.name).join(' · ');
        status.textContent='Result shared online. '+knights;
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
