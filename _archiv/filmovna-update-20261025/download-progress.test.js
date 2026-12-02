import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the shipped display helpers without starting the browser application.
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const context=vm.createContext({location:{hash:'#downloads'}});
vm.runInContext(source.slice(0,source.indexOf('async function api(')),context);
const now=Date.parse('2026-10-25T20:00:00Z');
const job={status:'downloading',speed:2*1024**2,bytes:100*1024**2,total:400*1024**2,updatedAt:new Date(now).toISOString()};

test('remaining time uses only the bytes left, including a resumed transfer',()=>{
  const result=context.downloadTiming(job,now);
  assert.equal(result.speed,2*1024**2);assert.equal(result.seconds,150);
  assert.equal(context.duration(result.seconds),'2 min 30 s');
  assert.equal(context.duration(3720),'1 h 2 min');
  assert.equal(context.duration(93600),'1 d 2 h');
  assert.equal(context.duration(0.2),'1 s');
});
test('zero speed, unknown size and stale samples never invent a completion time',()=>{
  for(const patch of [{speed:0},{speed:NaN},{speed:Infinity},{total:0},{total:null},{bytes:NaN},{bytes:-1}]){
    assert.equal(context.downloadTiming({...job,...patch},now).seconds,null);
  }
  const stale=context.downloadTiming(job,now+11000);
  assert.equal(stale.speed,0);assert.equal(stale.seconds,null);
});
test('a finished transfer is not mistaken for a completed import',()=>{
  assert.equal(context.downloadTiming({...job,bytes:job.total},now).seconds,0);
  for(const status of ['queued','verifying','importing','done','failed','cancelled']){
    assert.equal(context.downloadTiming({...job,status},now),null);
    assert.equal(context.transferDetails({...job,status}),'');
  }
});
