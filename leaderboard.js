/**
 * Castle Clash Pong local leaderboard.
 * Stores only player-entered display names and match results in this browser.
 * No account, network connection, or cross-device synchronization is used.
 */
(function(){
  'use strict';
  const KEY='castleLeaderboardV1';
  const LIMIT=10;
  function cleanName(value){return String(value||'Knight').trim().slice(0,14)||'Knight';}
  function read(){
    try {
      const value=JSON.parse(localStorage.getItem(KEY)||'[]');
      if(!Array.isArray(value))return [];
      return value.filter(row=>row&&typeof row.name==='string'&&Number.isInteger(row.wins)&&row.wins>0)
        .map(row=>({name:cleanName(row.name),wins:row.wins,losses:Number.isInteger(row.losses)&&row.losses>=0?row.losses:0,
          lastWin:typeof row.lastWin==='string'?row.lastWin:''}))
        .sort((a,b)=>b.wins-a.wins||a.losses-b.losses||a.name.localeCompare(b.name)).slice(0,LIMIT);
    }catch(_){return [];}
  }
  function render(){
    const host=document.getElementById('localLeaderboardRows');
    if(!host)return;
    host.replaceChildren();
    const rows=read();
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
  function recordWinner(name,opponentName,mode){
    if(mode!==1&&mode!==2)return;
    const rows=read(),date=new Date().toISOString();
    const winner=cleanName(name),loser=cleanName(opponentName);
    function get(label){let entry=rows.find(row=>row.name.toLowerCase()===label.toLowerCase());if(!entry){entry={name:label,wins:0,losses:0,lastWin:''};rows.push(entry);}return entry;}
    const winningEntry=get(winner);winningEntry.wins++;winningEntry.lastWin=date;
    // Bot opponents are not players and should not appear as human accounts.
    if(mode===2&&winner.toLowerCase()!==loser.toLowerCase())get(loser).losses++;
    rows.sort((a,b)=>b.wins-a.wins||a.losses-b.losses||a.name.localeCompare(b.name));
    try{localStorage.setItem(KEY,JSON.stringify(rows.slice(0,LIMIT)));}catch(_){}
    render();
  }
  window.castleLeaderboard={recordWinner,render};
  document.addEventListener('DOMContentLoaded',render);
})();
