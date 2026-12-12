const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');

(async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create role anon;
   create role authenticated;
   create schema auth;
   create function auth.uid() returns uuid language sql stable as
   $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
   create schema realtime;
   create table realtime.messages(extension text);
   alter table realtime.messages enable row level security;
   create function realtime.topic() returns text language sql stable as
   $$ select current_setting('test.topic',true) $$;
   grant usage on schema realtime to authenticated;
   grant select,insert on realtime.messages to authenticated;
  `);
  for(const id of ['20261212010000_private_online_rooms','20261212210000_private_match_channels']){
   await db.exec(fs.readFileSync('supabase/migrations/'+id+'.sql','utf8'));
  }
  const host=crypto.randomUUID(),guest=crypto.randomUUID(),outsider=crypto.randomUUID();
  const set=async(player,topic='')=>{
   await db.exec('reset role');
   await db.query("select set_config('test.uid',$1,false),set_config('test.topic',$2,false)",[player,topic]);
   await db.exec('set role authenticated');
  };
  await set(host);
  const {room_id,invite}=(await db.query('select * from castle_room_create()')).rows[0];
  const root='castle-match:'+room_id+':';
  await set(guest,root+'guest');
  await db.query('select castle_room_join($1)',[invite]);
  const write=()=>db.query("insert into realtime.messages values ('broadcast')");
  await assert.rejects(write(),/row-level security/);
  await set(host,root+'host');
  const {pending_request}=(await db.query('select * from castle_room_status($1)',[room_id])).rows[0];
  await db.query('select castle_room_approve($1,$2,true)',[room_id,pending_request]);
  await write();
  await set(guest,root+'host');
  assert.equal((await db.query('select * from realtime.messages')).rows.length,1);
  await assert.rejects(write(),/row-level security/);
  await set(guest,root+'guest');
  await write();
  await set(outsider,root+'guest');
  assert.equal((await db.query('select * from realtime.messages')).rows.length,0);
  await assert.rejects(write(),/row-level security/);
  console.log('Private match channel policies passed');
 }finally{
  await db.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1});
