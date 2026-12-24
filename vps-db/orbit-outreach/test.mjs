import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {readFile} from 'node:fs/promises';
test('isolated schema',async()=>{
 assert.equal(new URL(process.env.DATABASE_URL).pathname,'/outreach_test');
 const db=new pg.Client({connectionString:process.env.DATABASE_URL});
 await db.connect();
 try{
 await db.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
 await db.query('set search_path=orbit_outreach,pg_catalog');
 assert.equal((await db.query('select paused from config')).rows[0].paused,true);
 }finally{await db.end()}
});
