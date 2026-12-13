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
  `);
  await db.exec(fs.readFileSync('supabase/migrations/20261212010000_private_online_rooms.sql','utf8'));
  await db.exec(fs.readFileSync('supabase/migrations/20261212200000_recover_waiting_room.sql','utf8'));
  const active=async()=>(await db.query('select castle_room_current() as room')).rows[0].room;
  const host=crypto.randomUUID(),guest=crypto.randomUUID(),outsider=crypto.randomUUID(),freshGuest=crypto.randomUUID();
  const as=async player=>{
   await db.exec('reset role');
   await db.query("select set_config('test.uid',$1,false)",[player]);
   await db.exec('set role authenticated');
  };
  const status=room=>db.query('select * from castle_room_status($1)',[room]);
  const approve=(room,request)=>db.query('select castle_room_approve($1,$2,true) as ok',[room,request]);
  const join=invite=>db.query('select castle_room_join($1) as room',[invite]);
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from castle_room_create()'),/permission denied/);
  await assert.rejects(active(),/permission denied/);
  await as(host);
  assert.equal(await active(),null);
  const {room_id,invite}=(await db.query('select * from castle_room_create()')).rows[0];
  assert.equal((await status(room_id)).rows[0].state,'waiting');
  assert.equal(await active(),room_id);
  await assert.rejects(db.query('select * from castle_lobby.rooms'),/permission denied/);
  await as(guest);
  assert.equal((await join(invite)).rows[0].room,room_id);
  assert.equal((await status(room_id)).rows[0].pending_request,null);
  assert.equal(await active(),room_id);
  await as(host);
  const firstRequest=(await status(room_id)).rows[0].pending_request;
  assert(firstRequest);
  await as(guest);
  assert.equal((await approve(room_id,firstRequest)).rows[0].ok,false);
  await as(outsider);
  assert.equal((await status(room_id)).rows.length,0);
  assert.equal(await active(),null);
  assert.equal((await join(invite)).rows[0].room,null);
  await as(guest);
  await db.query('select castle_room_leave($1)',[room_id]);
  assert.equal(await active(),null);
  await as(freshGuest);
  assert.equal((await join(invite)).rows[0].room,room_id);
  await as(host);
  assert.equal((await approve(room_id,firstRequest)).rows[0].ok,false);
  const latest=(await status(room_id)).rows[0].pending_request;
  assert.equal((await approve(room_id,latest)).rows[0].ok,true);
  await as(freshGuest);
  assert.equal((await status(room_id)).rows[0].state,'ready');

  await as(outsider);
  await db.query('select * from castle_room_create()');
  await as(guest);
  await assert.rejects(db.query('select * from castle_room_create()'),/rooms are full/);

  await db.exec("reset role; update castle_lobby.rooms set expires_at=now()-interval '1 second'");
  await as(host);
  assert.equal((await status(room_id)).rows.length,0);
  assert.equal((await db.query('select * from castle_room_create()')).rows.length,1);
  console.log('Private lobby checks passed');
 }finally{
  await db.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1});
