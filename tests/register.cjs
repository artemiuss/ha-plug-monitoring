'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const {inventory,plan,run,commit} = require('../skills/ha-register-plug/scripts/register.cjs');
const {live,history,discovery} = JSON.parse(fs.readFileSync(0,'utf8'));
const dashboard = (...cards) => ({views:[{sections:[{cards}]}]});
const original = [dashboard(live),dashboard(history)];
const power = 'sensor.shellyplug_test_power';
const energy = 'sensor.shellyplug_test_energy';
const opts = {power,name:'Garage',live:'power-live',history:'energy-history'};
const state = (entity_id, unit_of_measurement, state_class) =>
  ({entity_id,attributes:{unit_of_measurement,state_class}});
const states = [state(power,'W'),state(energy,'kWh','total_increasing'),
  state(energy+'_returned','kWh','total'),state(energy+'_daily','kWh','measurement'),
  state('sensor.other_meter','kWh','total')];
const registry = states.map(({entity_id},i) => ({entity_id,device_id:i === 4 ? 'other' : 'plug'}));
const rows = inventory(states,registry);
assert.deepEqual(rows,[{power,candidates:[energy]}]);
assert.equal(plan(original,inventory(states,[])).report[0].status,'missing');
assert.throws(()=>plan(original,rows,{...opts,energy:'sensor.other_meter'}),/Invalid/);
const ambiguous = [{power,candidates:[energy,energy+'_other']}];
assert.throws(()=>plan(original,ambiguous,opts),/Choose/);
assert(plan(original,ambiguous,{...opts,energy}).configs);
const {configs} = plan(original,rows,opts);
assert.equal(plan(configs,rows,opts).configs,undefined);
assert.equal(plan([original[0],configs[1]],rows).report[0].status,'conflict');
const chart = configs[0].views[0].sections[0].cards[0];
assert.deepEqual(chart.nodes.slice(0,-2),live.nodes.slice(0,-1));
assert.equal(chart.nodes.at(-2).id,power);
assert.equal(chart.links.at(-2).target,power);
const past = configs[1].views[0].sections[0].cards[0].cards;
assert.equal(past[1].entities.at(-1).entity,energy);
assert.equal(past[2].nodes.at(-2).color,chart.nodes.at(-2).color);
assert.equal(past[2].links.at(-2).target,energy);
assert.deepEqual(past[0],history.cards[0]);
const malformed = structuredClone(configs);
malformed[0].views[0].sections[0].cards[0].nodes.push(chart.nodes[1]);
assert.throws(()=>plan(malformed,rows),/duplicate/);
const dynamic = plan([dashboard(discovery),original[1]],rows,opts);
const template = dynamic.configs[0].views[0].sections[0].cards[0];
assert.deepEqual(template.card,discovery.card);
assert.equal(template.entities.at(-1),power);
const custom = [dashboard({type:'custom:ha-plug-monitoring',total:'sensor.total',plugs:[]})];
assert.deepEqual(plan(custom,rows,opts).configs[0].views[0].sections[0].cards[0].plugs,
  [{power,energy,name:'Garage'}]);
const paths = [opts.live,opts.history];
const origin = 'https://ha.example';
const change = {paths,before:original,after:configs,origin};
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'register-'));
async function test() {
  const store = structuredClone(original);
  let writes = 0;
  const api = {
    read:async p=>structuredClone(store[paths.indexOf(p)]),
    write:async(p,value)=>{store[paths.indexOf(p)] = structuredClone(value);writes++;},
  };
  const file = path.join(dir,'backup.json');
  const preview = async o => {
    const output = [];
    const log = console.log;
    try {
      console.log = (...args)=>output.push(args.join(' '));
      await run(api,rows,o,origin);
    } finally { console.log=log; }
    return output.join(' ').match(/--apply ([a-f0-9]+)/)[1];
  };
  const apply = await preview(opts);
  assert.equal(writes,0);
  await assert.rejects(run(api,rows,{...opts,apply:'invalid',backup:file},origin),/stale/);
  assert.equal(writes,0);
  await run(api,rows,{...opts,apply,backup:file},origin);
  assert.deepEqual(store,configs);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),change);
  await assert.rejects(commit(api,change,file),/changed/);
  const restore = {live:opts.live,history:opts.history,restore:file};
  const confirmation = await preview(restore);
  await run(api,rows,{...restore,apply:confirmation,backup:file+'.undo'},origin);
  assert.deepEqual(store,original);
  await assert.rejects(commit(api,change,file),/EEXIST/);
  const fail = {...api,write:async(p,data)=>{
    if (p===opts.history) throw Error('save failed');
    await api.write(p,data);
  }};
  await assert.rejects(commit(fail,change,file+'.failure'),/reverted/);
  assert.deepEqual(store,original);
  console.log('PASS discovery, registration, preview, repeat, drift and rollback');
}
test().catch(e=>{console.error(e);process.exitCode=1;})
  .finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
