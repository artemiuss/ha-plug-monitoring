#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const {parseArgs, isDeepStrictEqual: same} = require('node:util');
const {createHash} = require('node:crypto');

function check(ok, message) {
  if (!ok) throw new Error(message);
}
const sensor = /^sensor\.[a-z0-9_]+$/;
const shelly = /^sensor\.shellyplug[^.]*_power$/;
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

function inventory(states, registry) {
  const devices = new Map(registry.map(row => [row.entity_id, row.device_id]));
  const switches = new Set(states.filter(s => s.entity_id.startsWith('switch.'))
    .map(s => devices.get(s.entity_id)).filter(Boolean));
  const tplink = new Set(registry.filter(row => row.platform === 'tplink').map(row => row.entity_id));
  const suffix = '_current_consumption';
  const outlets = new Set(states.filter(s => s.entity_id.startsWith('switch.') &&
    s.attributes.device_class === 'outlet').map(s => devices.get(s.entity_id)).filter(Boolean));
  const meters = states.filter(s => sensor.test(s.entity_id));
  const energy = meters.filter(({entity_id:id, attributes:a}) =>
    a.unit_of_measurement === 'kWh' && ['total', 'total_increasing'].includes(a.state_class) &&
    (!a.device_class || a.device_class === 'energy') &&
    !/_(returned|export|exported|production|produced|feed_in)(_|$)/.test(id) &&
    // TP-Link's daily and monthly meters reset, so they never count as cumulative.
    !(tplink.has(id) && /_(today_s|this_month_s)_consumption$/.test(id)));
  const watts = meters.filter(({entity_id:id, attributes:a}) =>
    a.unit_of_measurement === 'W' && (!a.device_class || a.device_class === 'power'));
  const plugs = watts.filter(({entity_id:id}) =>
    (/plug|outlet|socket/.test(id) || (tplink.has(id) && id.endsWith(suffix) && switches.has(devices.get(id))) || outlets.has(devices.get(id))) &&
    !/(?:(?:load|home|house)_power|house_consumption|power_load_consumed)$/.test(id)
  );
  return plugs.map(({entity_id:power}) => {
    const device = devices.get(power);
    const candidates = energy.filter(e => device && devices.get(e.entity_id) === device);
    const ids = candidates.map(e => e.entity_id).sort();
    // TP-Link needs its switch and lifetime total. No other meter can stand in.
    if (tplink.has(power) && !switches.has(device)) return {power, candidates:[]};
    if (tplink.has(power) && power.endsWith(suffix)) {
      const total = power.slice(0,-suffix.length) + '_total_consumption';
      return {power, candidates:ids.filter(id => id === total)};
    }
    // A shared device ID alone cannot identify an outlet on a metered strip.
    // Count every W sensor, because a channel need not be named like an outlet.
    if (device && watts.some(e => e.entity_id !== power && devices.get(e.entity_id) === device)) {
      const prefix = power.replace(/_(?:active_)?power$/, "");
      const exact = ids.filter(id => id === prefix + "_energy" || id === prefix + "_total_energy");
      return {power, candidates:exact, shared:!exact.length && ids.length > 0};
    }
    return {power, candidates:ids};
  }).sort((a,b) => a.power.localeCompare(b.power));
}

const chartType = 'custom:sankey-chart';
const templated = card => card.type === 'custom:config-template-card' && card.card?.type === chartType;

// Locate cards by structure. Never run any template code from the dashboard.
function cards(config) {
  const found = [];
  function visit(card) {
    found.push(card);
    for (const child of card.cards || []) visit(child);
    for (const section of card.sections || []) visit(section);
    // A conditional card holds a single card. A templated chart is found as its wrapper.
    if (card.card && !templated(card)) visit(card.card);
  }
  for (const view of config.views) visit(view);
  return found;
}

function one(items, description) {
  check(items.length === 1, 'Expected exactly one ' + description);
  return items[0];
}

function unique(values) {
  check(values.every(v => typeof v === 'string' && v) && new Set(values).size === values.length,
    'Missing or duplicate dashboard meter');
  return new Set(values);
}

function diagram(chart) {
  const {nodes,links} = chart;
  check(Array.isArray(nodes) && Array.isArray(links), 'Unsupported chart format');
  const ids = unique(nodes.map(n => n.id));
  const root = one(nodes.filter(n => n.section === 0), 'total');
  const rest = one(nodes.filter(n => n.type === 'remaining_parent_state'), 'remainder');
  const targets = unique(links.map(l => l.target));
  check(sensor.test(root.id) && rest.section === 1 && targets.size === ids.size - 1 &&
    !targets.has(root.id) && links.every(l => l.source === root.id && ids.has(l.target)) &&
    nodes.every(n => n === root || n === rest || (n.section === 1 && sensor.test(n.id))),
    'Invalid total, nodes or links');
  return {
    ids, total:root.id,
    add(id, name, color) {
      nodes.splice(nodes.indexOf(rest), 0, {id,section:1,name,color});
      links.splice(links.findIndex(l => l.target === rest.id), 0, {source:root.id,target:id});
    }
  };
}

function targets(configs) {
  const live = cards(configs[0]);
  if (configs.length === 1) {
    const card = one(live.filter(c => c.type === 'custom:ha-plug-monitoring'), 'Plug Monitoring card');
    check(Array.isArray(card.plugs), 'Unsupported card format');
    const power = unique([card.total, ...card.plugs.map(p => p.power)]);
    const energy = unique([card.total_energy, ...card.plugs.map(p => p.energy)].filter(Boolean));
    return {power, energy, pairs:card.plugs, add(p) {card.plugs.push(p);}};
  }
  const source = one(live.filter(c => c.type === chartType || templated(c)), 'power chart');
  const history = cards(configs[1]);
  const energy = one(history.filter(c => c.type === chartType), 'energy chart');
  const graph = one(history.filter(c => c.type === 'statistics-graph' &&
    c.collection_key && c.collection_key === energy.energy_collection_key), 'linked statistics graph');
  one(history.filter(c => c.type === 'energy-date-selection' &&
    c.collection_key === graph.collection_key), 'linked date selector');
  const past = diagram(energy);
  const bars = unique(graph.entities.map(e => typeof e === 'string' ? e : e.entity));
  check(bars.size === past.ids.size - 2 && [...bars].every(id =>
    sensor.test(id) && id !== past.total && past.ids.has(id)), 'Inconsistent history and chart');
  const dynamic = source.type !== chartType;
  if (dynamic) {
    check([source.card.nodes,source.card.links].every(expr =>
      typeof expr === 'string' && expr.includes(String.raw`/^sensor\.shellyplug[^.]*_power$/`)),
      'Unsupported discovery template');
  }
  const now = dynamic ? null : diagram(source);
  const power = dynamic ? unique(source.entities) : now.ids;
  return {
    power, energy:past.ids, dynamic,
    add({power:id, energy:meter, name}) {
      const color = ['#367bb7','#169582','#b3782d','#9461c4','#197b8d'][bars.size % 5];
      if (dynamic) source.entities.push(id);
      else now.add(id,name,color);
      past.add(meter,name,color);
      graph.entities.push({entity:meter,name,color});
    }
  };
}

function plan(original, inventoryRows, options = {}) {
  const configs = structuredClone(original);
  const target = targets(configs);
  const report = inventoryRows.map(({power,candidates,shared}) => {
    const matched = candidates.filter(id => target.energy.has(id));
    const present = target.power.has(power);
    let status = 'new';
    if (target.dynamic && !shelly.test(power)) status = 'unsupported';
    else if (shared) status = 'unresolved-channel';
    else if (!candidates.length) status = 'missing';
    else if (present || matched.length) {
      const paired = !target.pairs || target.pairs.some(p => p.power === power && matched.includes(p.energy));
      status = present && matched.length === 1 && paired ? 'registered' : 'conflict';
    } else if (candidates.length > 1) status = 'ambiguous';
    return {power,candidates,status};
  });
  if (!options.power) return {report};
  const row = one(report.filter(x => x.power === options.power), 'matching plug');
  if (row.status === 'registered') {
    check(!options.energy || (row.candidates.includes(options.energy) && target.energy.has(options.energy)),
      'A different meter is already registered');
    return {report};
  }
  check(['new','ambiguous'].includes(row.status), 'Cannot register a ' + row.status + ' pair');
  const energy = options.energy || one(row.candidates, 'cumulative kWh meter. Choose --energy');
  check(row.candidates.includes(energy), 'Invalid kWh meter for this device');
  const name = (options.name || row.power.slice(7).replace(/_(active_)?power$/, '')).trim();
  check(name && name.length <= 80 && !/[\x00-\x1f\x7f\${}<>]/.test(name), 'Invalid label');
  const addition = {name,power:row.power,energy};
  target.add(addition);
  targets(configs);
  return {report,addition,configs};
}

function connect(origin, token) {
  check(token, 'Set HA_TOKEN in the environment');
  const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/api/websocket');
  let sequence = 0;
  let pending;
  const wait = (id, request) => new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(new Error('Home Assistant timeout')), 20000);
    pending = {id, finish(ok, value) {
      clearTimeout(timer);
      if (ok) resolve(value);
      else reject(new Error('Home Assistant rejected ' + request));
    }};
  });
  const ready = wait(0, 'authentication');
  ws.onerror = ws.onclose = () => pending?.finish(false);
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.type === 'auth_required' && !sequence) {
      ws.send(JSON.stringify({type:'auth',access_token:token}));
    } else if (message.type === 'auth_ok' && !sequence) pending.finish(true);
    else if (message.type === 'auth_invalid') pending.finish(false);
    else if (message.type === 'result' && message.id === pending.id) {
      pending.finish(message.success,message.result);
    }
  };
  return {ready, close() {ws.close();}, send(type, fields = {}) {
    const id = ++sequence;
    ws.send(JSON.stringify({type,id,...fields}));
    return wait(id,type);
  }};
}

function dashboardAPI(send) {
  return {
    read: url_path => send('lovelace/config',{url_path,force:true}),
    write: (url_path,config) => send('lovelace/config/save',{url_path,config})
  };
}

async function readAll(api, paths) {
  const configs = [];
  for (const path of paths) configs.push(await api.read(path));
  return configs;
}

async function commit(api, change, filename) {
  const {paths,before,after} = change;
  const attempted = [];
  check(same(before,await readAll(api,paths)), 'Dashboard changed. Preview again.');
  fs.writeFileSync(filename,JSON.stringify(change),{mode:0o600,flag:'wx',flush:true});
  try {
    for (const [i,path] of paths.entries()) {
      check(same(before[i],await api.read(path)), 'Dashboard changed during save');
      attempted.push(i);
      await api.write(path,after[i]);
      check(same(after[i],await api.read(path)), 'Readback failed');
    }
    check(same(after,await readAll(api,paths)), 'Final verification failed');
  } catch {
    let restored = true;
    for (const i of attempted.reverse()) {
      try {
        const current = await api.read(paths[i]);
        if (same(current,after[i])) await api.write(paths[i],before[i]);
        if (!same(before[i],await api.read(paths[i]))) restored = false;
      } catch { restored = false; }
    }
    throw new Error(restored ? 'Save failed. Attempted writes reverted.' :
      'Save failed. Inspect dashboards against the backup before retrying.');
  }
}

async function run(api, rows, options, origin) {
  const paths = options.card ? [options.card] : [options.live, options.history];
  check(paths.every(path => path && /^[a-z0-9_-]+$/.test(path)) &&
    new Set(paths).size === paths.length, 'Choose --card or distinct --live and --history paths');
  const before = await readAll(api,paths);
  let after;
  if (options.restore) {
    const backup = JSON.parse(fs.readFileSync(options.restore,'utf8'));
    check(backup.origin === origin && same(backup.paths, paths) && same(backup.after,before) &&
      Array.isArray(backup.before) && backup.before.length === before.length,
      'Backup target or current dashboard differs');
    check(backup.before.every(config => Array.isArray(config?.views)), 'Invalid backup');
    after = backup.before;
  } else {
    const {report,addition,configs} = plan(before,rows,options);
    console.table(report.map(({power,status,candidates}) => ({power,status,energy:candidates.join(', ')})));
    if (!configs) {
      check(!options.apply, 'No applicable change');
      console.log('No writes. Select an unregistered --power to preview.');
      return;
    }
    after = configs;
    console.log('Add',JSON.stringify(addition));
  }
  const change = {origin,paths,before,after};
  const confirmation = digest(change).slice(0,20);
  console.log(options.restore ? 'Restore' : 'Update', paths.join(', '));
  if (!options.apply) {
    console.log('Preview only. Repeat with --apply ' + confirmation + ' --backup NEW_PRIVATE_FILE');
    return;
  }
  check(options.backup && options.apply === confirmation, 'Missing backup path or stale confirmation');
  await commit(api,change,options.backup);
  console.log('Saved and verified.');
}

async function main() {
  const strings = ['card','live','history','name','power','energy','apply','backup','restore'];
  const {values:o} = parseArgs({options:{
    ...Object.fromEntries(strings.map(k => [k,{type:'string'}])),
    'allow-http':{type:'boolean'},help:{type:'boolean'}
  }});
  if (o.help) {
    console.log('Set HA_URL and HA_TOKEN. Use Node.js 22.15 or newer.\n' +
      'node register.cjs (--card PATH | --live PATH --history PATH)\n' +
      '  [--power sensor.ID [--energy sensor.ID] [--name LABEL] | --restore FILE]\n' +
      '  [--apply CONFIRMATION --backup NEW_FILE] [--allow-http]');
    return;
  }
  check(!o.card || (!o.live && !o.history), 'Choose one dashboard mode');
  check((!o.name && !o.energy || o.power) && !(o.restore && o.power), 'Invalid meter selection');
  const url = new URL(process.env.HA_URL);
  check(!url.username && !url.password && !url.search && !url.hash && url.pathname === '/' &&
    (url.protocol === 'https:' || (o['allow-http'] && url.protocol === 'http:')),
    'Use an HTTPS origin. Plain HTTP exposes the token and requires --allow-http.');
  const client = connect(url.origin,process.env.HA_TOKEN);
  try {
    await client.ready;
    const rows = o.restore ? [] : inventory(await client.send('get_states'),
      await client.send('config/entity_registry/list'));
    await run(dashboardAPI(client.send),rows,o,url.origin);
  } finally {client.close();}
}

module.exports = {inventory,plan,run,commit};
if (require.main === module) main().catch(error => {
  console.error(error.code || error.message);
  process.exitCode = 1;
});
