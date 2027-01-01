'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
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
const tapo = [state('switch.desk'),state('sensor.desk_current_consumption','W'),
  ...['today_s','this_month_s','total'].map(k=>state('sensor.desk_'+k+'_consumption','kWh','total_increasing'))];
const wifi = tapo.map(({entity_id})=>({entity_id,platform:'tplink',device_id:'wifi'}));
assert.deepEqual(inventory(tapo,wifi),[{power:'sensor.desk_current_consumption',candidates:['sensor.desk_total_consumption']}]);
assert.deepEqual(inventory(tapo.slice(0,-1),wifi)[0].candidates,[]);
assert.deepEqual(inventory(tapo.slice(1),wifi),[]);
const strip = ['a_power','b_power','a_energy','b_energy','returned_energy'].map(suffix =>
  state('sensor.strip_plug_' + suffix, suffix.endsWith('power') ? 'W' : 'kWh', 'total'));
const onStrip = strip.map(({entity_id}) => ({entity_id,device_id:'strip'}));
const stripRows = inventory(strip,onStrip);
assert.deepEqual(stripRows.map(r => r.candidates),[['sensor.strip_plug_a_energy'],['sensor.strip_plug_b_energy']]);
const first = plan(original,stripRows,{power:strip[0].entity_id}).configs;
assert.deepEqual(plan(first,stripRows).report.map(r => r.status),['registered','new']);
const both = plan(first,stripRows,{power:strip[1].entity_id}).configs;
assert.deepEqual(plan(both,stripRows).report.map(r => r.status),['registered','registered']);
const partial = inventory(strip.slice(0,3),onStrip);
assert.equal(plan(original,partial).report[1].status,'unresolved-channel');
assert.throws(()=>plan(original,partial,{power:strip[1].entity_id}),/unresolved-channel/);
// The card editor has its own discovery. Both must suggest the same pairs for the same device.
const elements = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../ha-plug-monitoring.js'),'utf8'),{
  HTMLElement:class {}, window:{}, document:{createElement:() => ({})},
  customElements:{get:name => elements[name], define:(name,cls) => { elements[name] = cls; }}
});
// Every fixture lists [ID without domain, unit or "switch", platform].
function suggested(...entities) {
  const states = entities.map(([id,unit]) => unit === 'switch' ? state('switch.'+id) :
    state('sensor.'+id,unit,unit === 'W' ? 'measurement' : 'total_increasing'));
  const registry = states.map(({entity_id},i) => ({entity_id,device_id:'device',platform:entities[i][2]}));
  const byID = rows => Object.fromEntries(rows.map(row => [row.entity_id,row]));
  const {plugs} = elements['ha-plug-monitoring'].getStubConfig({states:byID(states),entities:byID(registry)});
  const empty = [dashboard({type:'custom:ha-plug-monitoring',total:'sensor.total',plugs:[]})];
  const {report} = plan(empty,inventory(states,registry));
  const pairs = rows => JSON.stringify(rows.sort());
  return {editor:pairs(plugs.map(p => [p.power,p.energy])), report,
    cli:pairs(report.filter(r => r.status === 'new').map(r => [r.power,...r.candidates]))};
}
function suggests(entities, ...pairs) {
  const {editor,cli,report} = suggested(...entities);
  const expected = JSON.stringify(pairs.map(pair => pair.map(id => 'sensor.'+id)));
  assert.deepEqual({editor,cli},{editor:expected,cli:expected});
  return report;
}
suggests([['desk_plug_power','W'],['desk_meter','kWh']],['desk_plug_power','desk_meter']);
// Channels count by unit. Outlet B has no outlet word in its ID, but still owns its meter.
const channels = [['strip_socket_a_power','W'],['strip_b_power','W'],['strip_b_energy','kWh']];
assert.deepEqual(suggests(channels).map(r => [r.power,r.status]),[['sensor.strip_socket_a_power','unresolved-channel']]);
suggests([...channels,['strip_socket_a_energy','kWh']],['strip_socket_a_power','strip_socket_a_energy']);
// TP-Link needs the switch and the lifetime total. Its daily and monthly meters reset.
const kasa = [['desk_plug','switch'],['desk_plug_current_consumption','W'],['desk_plug_today_s_consumption','kWh'],
  ['desk_plug_total_consumption','kWh']].map(row => [...row,'tplink']);
suggests(kasa,['desk_plug_current_consumption','desk_plug_total_consumption']);
for (const missing of [[0,3],[3],[0]]) {
  const report = suggests(kasa.filter((_,i) => !missing.includes(i)));
  assert.deepEqual(report.map(r => [r.power,r.status]),[['sensor.desk_plug_current_consumption','missing']]);
}
// A renamed power sensor takes the generic path, but not without the switch or to a meter that resets.
const renamed = kasa.map(([id,...rest]) => [id.replace('current_consumption','power'),...rest]);
suggests(renamed,['desk_plug_power','desk_plug_total_consumption']);
suggests(renamed.slice(0,-1));
suggests(renamed.slice(1));
// The same IDs from another integration keep the generic path.
suggests(kasa.slice(1,3).map(([id,unit]) => [id,unit,'other']),['desk_plug_current_consumption','desk_plug_today_s_consumption']);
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
custom[0].views[0].sections[0].cards[0].total_energy = energy;
assert.throws(()=>plan(custom,rows,opts));
// Conditional cards hold a single card. They can be nested.
const wrap = card => ({type:'conditional',conditions:[{condition:'user',users:['me']}],card});
const single = {type:'custom:ha-plug-monitoring',total:'sensor.total',plugs:[]};
const nested = [dashboard(wrap({type:'vertical-stack',cards:[wrap(single)]}))];
const added = structuredClone(nested);
added[0].views[0].sections[0].cards[0].card.cards[0].card.plugs.push({name:'Garage',power,energy});
assert.deepEqual(plan(nested,rows,opts).configs,added);
assert.equal(plan(added,rows,opts).report[0].status,'registered');
assert.throws(()=>plan([dashboard(wrap(single),single)],rows,opts),/exactly one Plug Monitoring card/);
assert.throws(()=>plan([dashboard({type:'custom:config-template-card',card:{...single,plugs:'${plugs}'}})],rows,opts),/Unsupported card/);
// A templated chart and its wrapper are one chart, also inside a conditional card.
const wrapped = [dashboard(wrap(discovery)),dashboard(wrap(history))];
const conditional = plan(wrapped,rows,opts).configs;
assert.equal(conditional[0].views[0].sections[0].cards[0].card.entities.at(-1),power);
assert.equal(conditional[1].views[0].sections[0].cards[0].card.cards[1].entities.at(-1).entity,energy);
assert.throws(()=>plan([dashboard(wrap(live),discovery),original[1]],rows,opts),/exactly one power chart/);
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
  const preview = async (o, from = api) => {
    const output = [];
    const log = console.log;
    try {
      console.log = (...args)=>output.push(args.join(' '));
      await run(from,rows,o,origin);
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
  // Saving and restoring reach a nested card too.
  let saved = structuredClone(nested[0]);
  const mine = {read:async()=>structuredClone(saved),write:async(_,value)=>{saved = structuredClone(value);}};
  const save = async o => {
    const nestedFile = path.join(dir,(o.name ?? 'nested')+(o.restore ? '.undo' : ''));
    await run(mine,rows,{...o,card:'plugs',apply:await preview({...o,card:'plugs'},mine),backup:nestedFile},origin);
    return nestedFile;
  };
  const undo = await save({power,name:'Garage'});
  assert.deepEqual(saved,added[0]);
  await save({restore:undo});
  assert.deepEqual(saved,nested[0]);
  // A backup restores the dashboard as it was, even if a new card could not be added to it now.
  const twice = dashboard(wrap(single),single), more = dashboard(wrap(single),added[0].views[0].sections[0].cards[0]);
  const old = path.join(dir,'twice');
  fs.writeFileSync(old,JSON.stringify({origin,paths:['plugs'],before:[twice],after:[more]}));
  saved = structuredClone(more);
  await save({restore:old,name:'twice'});
  assert.deepEqual(saved,twice);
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
