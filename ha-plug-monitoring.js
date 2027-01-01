// Single-file Home Assistant module. No external scripts or credential storage.
(() => {
  "use strict";
  const type = "ha-plug-monitoring", title = "Plug Monitoring";
  const style = document.createElement("style");
  style.textContent = `
    :host{display:block;color:var(--primary-text-color,#193549);font:15px/1.45 var(--ha-font-family-body,var(--primary-font-family,system-ui))}
    *{box-sizing:border-box;min-width:0}
    ha-card{display:block;background:var(--ha-card-background,var(--card-background-color,#fff));border-radius:var(--ha-card-border-radius,18px);padding:20px}
    [hidden]{display:none!important}
    header,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}
    h2{font-size:19px;margin:0;font-weight:600;letter-spacing:-.02em}
    header{margin-bottom:12px;flex-wrap:wrap}
    small,label{display:block;color:var(--secondary-text-color,#536e80);font-size:13px}
    .accent,button{color:var(--primary-color,#087b79)}
    .line{margin-top:14px;overflow-wrap:anywhere}
    b{font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
    .track{height:8px;border-radius:5px;overflow:hidden;background:var(--divider-color,#e4edf1);margin-top:6px}
    .bar{height:100%;background:#12998b;border-radius:inherit}
    .warn{color:var(--error-color,#ad3021);overflow-wrap:anywhere}
    button,input,select{background:var(--card-background-color,#fff);font:inherit;color:inherit;border:1px solid var(--divider-color,#bcced8);border-radius:9px;padding:10px}
    input,select{display:block;width:100%;margin:4px 0 10px;color:var(--primary-text-color,#193549);font-size:15px}
    .toggle{display:flex;align-items:center;gap:8px;margin:8px 0}
    .toggle input{width:18px;height:18px;margin:0}
    button{cursor:pointer;font-weight:600}
    button,summary{position:relative}
    button::after,summary::after{content:"";position:absolute;inset:-7px 0}
    summary::after{inset:-10px 0}
    button:disabled{opacity:.5;cursor:default}
    button.primary{background:var(--primary-color,#006b65);color:var(--text-primary-color,#fff);border-color:transparent}
    .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .panel{padding:15px;border-radius:12px;background:var(--secondary-background-color,#eff6f8);margin:14px 0}
    details{margin:12px 0}summary{cursor:pointer;margin-bottom:10px}
    h3,h4{margin:0;font-weight:600;font-size:15px}
    h3{font-size:17px}
    .heading{border-top:1px solid var(--divider-color,#e4edf1);margin:20px 0 12px;padding-top:14px;flex-wrap:wrap}
    .ranks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:16px}
    .ranking .line,.insights .line{margin-top:7px;font-size:14px}
    .ranking .track{height:5px;margin-top:3px}
    .ranking small,.insights small{margin-top:3px}
    .insights h4~h4,.note{margin-top:14px}
    .insights{margin-bottom:0}
    .table{display:grid;grid-template-columns:fit-content(55%) minmax(24px,1fr) max-content;gap:6px 10px;align-items:center}
    .table.usage{grid-template-columns:fit-content(50%) minmax(24px,1fr) max-content max-content}
    .table>div,.row{display:contents}
    .table span{overflow-wrap:anywhere}
    .table .kwh{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
    .table .track{margin:0}
    .table b{grid-column:3;text-align:right}
    .table .wide{grid-column:2/-1}
    .intervals{display:flex;flex-wrap:wrap;align-items:center;gap:6px 4px;margin-bottom:12px}
    .intervals>div{white-space:nowrap}
    .intervals button,.intervals input{padding:5px 6px;font-size:13px;line-height:20px}
    .intervals button{font-weight:400;color:var(--secondary-text-color,#536e80);border-color:transparent}
    .intervals button[aria-pressed=true]{border-color:currentColor}
    .intervals input{display:inline-block;width:56px;margin:0;appearance:textfield}
    .intervals input::-webkit-inner-spin-button{appearance:none}
    .intervals input::placeholder{color:var(--secondary-text-color,#536e80);opacity:1}
    .intervals .warn{width:100%;margin:0}
    button.sort{border:0;background:none;padding:4px 0;font-size:13px;font-weight:600;color:var(--secondary-text-color,#536e80);text-align:left}
    button.sort:first-child{grid-column:1/3}
    button.sort+button.sort,.table small{text-align:right}
    button[aria-pressed=true]{color:var(--primary-text-color,#193549);font-weight:600}
    button.more{display:block;width:100%;margin-top:10px;padding:6px;font-size:13px}
    .cycles{margin:12px 0;padding:14px 20px}
    .cycles details,.cycles details:not([open]) summary{margin:0}
    .cycles h3{display:inline}
    .cycles .line{margin-top:8px;font-size:14px}
    .strip{height:8px;border-radius:3px;margin:4px 0}
    .main{container-type:inline-size}
    @container (max-width:290px){
      .table.usage{grid-template-columns:minmax(0,1fr) 0 max-content max-content;column-gap:8px}
      .usage .track{display:none}
    }
    @media(max-width:520px){.pair{grid-template-columns:1fr}}
  `;
  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function group(cls, ...nodes) {
    const el = node("div", null, cls);
    el.append(...nodes);
    return el;
  }
  function bar(percent, color) {
    const fill = node("div", null, "bar");
    fill.style.width = Math.max(0, Math.min(100, percent)) + "%";
    if (color) fill.style.backgroundColor = color;
    return group("track", fill);
  }
  function button(label, fn) {
    const el = node("button", label);
    el.type = "button";
    el.onclick = fn;
    return el;
  }
  function units(hass, id) { return hass.states[id]?.attributes.unit_of_measurement; }
  function number(raw) {
    return raw == null || String(raw).trim() === "" || !Number.isFinite(+raw) ? null : +raw;
  }
  function reading(hass, id) { return number(hass.states[id]?.state); }
  function check(ok, message) { if (!ok) throw new Error(message); }
  function byUnit(hass, unit, domains = ["sensor"]) {
    return Object.keys(hass.states).filter(id => domains.includes(id.split(".")[0]) &&
      (!unit || units(hass, id) === unit)).sort();
  }
  function field(label, value, choices, edit, numeric = false, empty = "Choose…") {
    const el = node("label", label);
    const input = node(choices ? "select" : "input");
    input.setAttribute("aria-label", label);
    if (choices) {
      input.add(new Option(empty, ""));
      if (value && !choices.includes(value)) input.add(new Option(value + " (check)", value));
      for (const id of choices) input.add(new Option(id, id));
    } else if (numeric) {
      input.type = "number";
      input.step = "any";
    }
    input.value = value ?? "";
    input.oninput = () => edit(numeric ? number(input.value) : input.value);
    el.append(input);
    return el;
  }
  function toggle(label, on, edit) {
    const el = node("label",null,"toggle"), input = node("input");
    input.type = "checkbox";
    input.checked = on;
    input.onchange = () => edit(input.checked);
    el.append(input,label);
    return el;
  }
  class Editor extends HTMLElement {
    constructor() { super(); this.attachShadow({mode:"open"}); }
    setConfig(config) {

      this.draft = structuredClone(config);
      this.render();
    }
    set hass(value) {
      const first = !this.ha;
      this.ha = value;
      if (first) this.render();
      else if (this.validate) this.validate();
    }
    render() {
      if (!this.ha || !this.draft) return;
      const contents = node("div");
      const message = node("p");
      message.role = "status";
      const apply = button("Apply settings", () => {
        if (!this.validate()) return;
        this.dispatchEvent(new CustomEvent("config-changed", {
          detail: {config: structuredClone(this.draft)}, bubbles: true, composed: true
        }));
        message.textContent = "Applied to preview. Save the dashboard to keep these settings.";
      });
      apply.className = "primary";
      this.validate = () => {
        try {
          validate(this.ha, this.draft);
          if (apply.disabled || !message.textContent) message.textContent = "Check the suggested entities before saving.";
          message.className = "";
          apply.disabled = false;
          return true;
        } catch (err) {
          message.textContent = err.message;
          message.className = "warn";
          apply.disabled = true;
          return false;
        }
      };
      const bind = (obj, key, label, choices, numeric, empty) => field(label, obj[key], choices, value => {
        if (value === "" || value === null) delete obj[key];
        else obj[key] = value;
        message.textContent = "Apply these changes before saving.";
        this.validate();
      }, numeric, empty);
      // Sections are on by default, so only a hidden one needs a setting.
      const section = (key, label) => toggle(label,this.draft[key] !== false,on => {
        if (on) delete this.draft[key];
        else this.draft[key] = false;
        message.textContent = "Apply these changes before saving.";
        this.validate();
      });
      const detect = button("Detect sensors", () => {
        this.draft = {...this.draft, ...discover(this.ha)};
        this.render();
      });
      buildEditor(this, contents, bind, section);
      this.shadowRoot.replaceChildren(style.cloneNode(true), detect, contents, message, apply);
      this.validate();
    }
  }
  class Card extends HTMLElement {
    static getConfigElement() { return document.createElement(type + "-editor"); }
    static getStubConfig(hass) { return discover(hass ?? {states:{}}); }
    getCardSize() { return 12; }
    constructor() { super(); this.attachShadow({mode:"open"}); }
    connectedCallback() { this.render(); }

    disconnectedCallback() {
      clearTimeout(this.refresh);
      clearTimeout(this.cycles?.timer);
      this.stopUsage();
      this.insights = null;
    }
    stopUsage() { for (const {timer} of Object.values(this.usage ?? {})) clearTimeout(timer); }
    setConfig(config) {
      clearTimeout(this.refresh);
      clearTimeout(this.cycles?.timer);
      this.stopUsage();
      this.insights = null;
      this.graph?.remove?.();
      this.graph = null;
      this.cycles?.el?.remove();
      this.cycles = {open:this.cycles?.open ?? config.cycles_open === true};
      this.config = config;
      this.usage = {};
      this.pick = recall(config);
      this.view?.sync();
      this.view?.fill();
      this.render();
    }
    set hass(value) { this.ha = value; this.render(); }
    // The shell and its controls stay connected, so live updates cannot steal focus.
    render() {
      if (!this.config || !this.ha || !this.isConnected) return;
      const view = this.view ??= createView(this);
      let error = "";
      try {
        validate(this.ha, this.config);
        display(this, view);
      } catch (err) {
        error = err.message;
        view.status.replaceChildren();
        this.graph?.remove?.();
        this.cycles.el?.remove();
      }
      view.error.textContent = error;
      view.error.hidden = !error;
      view.main.hidden = !!error;
    }
  }

  const shown = 6;
  const names = new Intl.Collator(undefined,{numeric:true,sensitivity:"base"});

  const intervals = [[0,"Now"],[1,"1 h"],[24,"24 h"],[168,"7 d"],[720,"30 d"]];
  function validHours(n) { return Number.isInteger(n) && n >= 1 && n <= 720; }

  // Only the interval is remembered, so the list always opens in its default order.
  // A changed configuration has another key, so its defaults always apply.
  function recall(config) {
    const pick = {sort:config.sort || "power", hours:config.hours || 0, all:false};
    try { pick.hours = JSON.parse(sessionStorage.getItem(type + JSON.stringify(config)))?.hours ?? pick.hours; }
    catch {}
    return pick;
  }

  function createView(card) {
    const view = {status:node("div"), error:node("p",null,"warn"), main:node("div",null,"main"), energy:node("small","kWh"), rows:node("div"), rest:node("div")};
    const choose = change => {
      Object.assign(card.pick,change);
      try { sessionStorage.setItem(type + JSON.stringify(card.config),JSON.stringify({hours:card.pick.hours})); } catch {}
      view.sync();
      card.render();
    };
    const sorts = {name:button("",() => choose({sort:"name"})), power:button("",() => choose({sort:"power"}))};
    for (const el of Object.values(sorts)) el.className = "sort";
    const wrong = node("small","Enter a whole number from 1 to 720.","warn"), input = node("input");
    Object.assign(input,{type:"number",min:1,max:720,step:1,placeholder:"1–720"});
    input.setAttribute("aria-label","Interval in hours, 1 to 720");
    const mark = bad => {
      wrong.hidden = !bad;
      input.setAttribute("aria-invalid",bad);
    };
    wrong.setAttribute("role","alert");
    // Leaves the field alone unless the interval changes, so a sort keeps typed text.
    view.fill = () => {
      const {hours} = card.pick;
      input.value = intervals.some(([n]) => n === hours) ? "" : hours;
      mark(false);
    };
    const span = hours => { choose({hours}); view.fill(); };
    input.oninput = () => mark(false);
    const empty = () => !input.value && !input.validity.badInput;
    input.onblur = () => { if (empty()) view.fill(); };
    input.onchange = () => {
      if (empty()) return;
      if (validHours(+input.value)) span(+input.value);
      else mark(true);
    };
    const presets = intervals.map(([hours,label]) => button(label,() => span(hours)));
    const picker = group("intervals",...presets,group(null,input," h"),wrong);
    picker.setAttribute("role","group");
    picker.setAttribute("aria-label","Interval");
    view.more = button("",() => choose({all:!card.pick.all}));
    view.more.className = "more";
    view.sync = () => {
      const {sort,hours,all} = card.pick;
      presets.forEach((el,i) => el.setAttribute("aria-pressed",intervals[i][0] === hours));
      sorts.name.textContent = "Name" + (sort === "name" ? " ↑" : " ↕");
      sorts.power.textContent = (hours ? "Avg W" : "Power") + (sort === "power" ? " ↓" : " ↕");
      for (const [key,el] of Object.entries(sorts)) {
        el.setAttribute("aria-pressed",sort === key);
        el.setAttribute("aria-label","Sort by " + (hours && key === "power" ? "average " : "") + key);
      }
      view.more.setAttribute("aria-expanded",all);
    };
    view.sync();
    view.fill();
    const head = node("header"), body = node("ha-card");
    head.append(node("h2",title),view.status);
    view.table = group("table",group(null,sorts.name,sorts.power,view.energy),view.rows);
    view.main.append(picker,view.table,view.more,view.rest);
    body.append(head,view.error,view.main);
    card.shadowRoot.append(style.cloneNode(true),body);
    return view;
  }

  const palette = ["#217db6","#12998b","#e2a02f","#9771ce","#e57959"];
  function discover(hass) {
    const watts = byUnit(hass, "W").filter(id => {
      const cls = hass.states[id].attributes.device_class;
      return !cls || cls === "power";
    });
    const energy = byUnit(hass, "kWh").filter(id => {
      const attrs = hass.states[id].attributes;
      return (!attrs.device_class || attrs.device_class === "energy") &&
        (!attrs.state_class || ["total", "total_increasing"].includes(attrs.state_class)) &&
        !/_(returned|export|exported|production|produced|feed_in)(_|$)/.test(id) &&
        // TP-Link's daily and monthly meters reset, so they never count as cumulative.
        !(hass.entities?.[id]?.platform === "tplink" && /_(today_s|this_month_s)_consumption$/.test(id));
    });
    const totals = watts.filter(id => /(?:(?:load|home|house)_power|house_consumption|power_load_consumed)$/.test(id));
    const total = totals.length === 1 ? totals[0] : "";
    const plugs = [];
    const device = id => hass.entities?.[id]?.device_id;
    // Inverters and other whole-home meters can also expose switches.
    const switches = new Set(Object.keys(hass.states).filter(id => id.startsWith("switch.")).map(device).filter(Boolean));
    const outlets = new Set(Object.keys(hass.states).filter(id =>
      id.startsWith("switch.") && hass.states[id].attributes.device_class === "outlet"
    ).map(device).filter(Boolean));
    for (const power of watts) {
      // TP-Link needs its switch and lifetime total. No other meter can stand in.
      const kasa = hass.entities?.[power]?.platform === "tplink";
      if (kasa && !switches.has(device(power))) continue;
      const tplink = kasa && power.endsWith("_current_consumption");
      if (totals.includes(power) || !(/plug|socket|outlet/.test(power) || tplink || outlets.has(device(power)))) continue;
      const prefix = power.replace(/_(?:active_)?power$/, "");
      const matches = energy.filter(id => tplink ?
        id === power.replace(/_current_consumption$/, "_total_consumption") && device(id) === device(power) :
        id === prefix + "_energy" || id === prefix + "_total_energy");
      const same = energy.filter(id => device(power) && device(power) === device(id));
      const multiChannel = device(power) && watts.some(id =>
        id !== power && device(power) === device(id));
      const candidates = (matches.length || multiChannel || tplink ? matches : same).filter(id =>
        !device(power) || !device(id) || device(power) === device(id));
      if (candidates.length !== 1 || plugs.some(p => p.energy === candidates[0])) continue;
      const name = (hass.states[power].attributes.friendly_name || prefix.slice(7)).replace(/ (active )?power$/i, "");
      plugs.push({name, power, energy:candidates[0]});
    }
    return {total, plugs};
  }
  function validate(hass, c) {
    const seen = new Set();
    function meter(id, unit) {
      check(typeof id === "string" && id.startsWith("sensor.") && units(hass,id) === unit, "Choose a " + unit + " sensor for each required field.");
      check(!seen.has(id), "Each meter can appear only once.");
      seen.add(id);
    }
    check(!c.sort || ["power","name"].includes(c.sort), "Sort must be power or name.");
    check(!c.hours || validHours(c.hours), "Interval must be a whole number of hours from 1 to 720, or 0 for now.");
    check(c.max_plugs == null || (Number.isInteger(c.max_plugs) && c.max_plugs >= 0),
      "Plugs before Show all must be a whole number, or 0 for every plug.");
    function energyMeter(id) {
      meter(id, "kWh");
      const stateClass = hass.states[id].attributes.state_class;
      check(!stateClass || ["total","total_increasing"].includes(stateClass), "Choose cumulative kWh sensors.");
    }
    meter(c.total, "W");
    if (c.total_energy) {
      check(units(hass,c.total_energy) === "kWh","Choose a kWh sensor for whole-home energy, or leave it empty.");
      energyMeter(c.total_energy);
    }
    check(Array.isArray(c.plugs) && c.plugs.length, "Add a plug or detect compatible sensors.");
    for (const plug of c.plugs) {
      check(typeof plug?.name === "string" && plug.name.trim(), "Enter a label for every plug.");
      meter(plug.power, "W");
      energyMeter(plug.energy);
      const source = hass.entities?.[plug.power]?.device_id;
      const target = hass.entities?.[plug.energy]?.device_id;
      check(!source || !target || source === target, "Choose power and energy meters from the same device.");
      check(plug.cycle_watts == null || (Number.isFinite(plug.cycle_watts) && plug.cycle_watts > 0),
        "Cycle start must be a positive number of watts or empty.");
    }
  }
  function buildEditor(editor, root, bind, section) {
    const c = editor.draft;
    if (!Array.isArray(c.plugs)) c.plugs = [];
    const watts = byUnit(editor.ha,"W"), meters = byUnit(editor.ha,"kWh");
    root.append(node("p","Review detected pairs. Include each appliance once. History needs cumulative energy meters."),
      bind(c,"total","Whole-home power (W)",watts),
      bind(c,"total_energy","Whole-home energy (kWh), optional, for Other loads in intervals",meters,false,"None"));
    c.plugs.forEach((plug,i) => {
      const remove = button("Remove", () => { c.plugs.splice(i,1); editor.render(); });
      root.append(group("panel",group("line",node("b","Plug " + (i+1)), remove),
        bind(plug,"name","Display name"),bind(plug,"power","Power (W)",watts),bind(plug,"energy","Energy (kWh)",meters),
        bind(plug,"cycle_watts","Cycle start (W), empty for automatic",null,true)));
    });
    root.append(button("Add plug", () => {
      c.plugs.push({name:"",power:"",energy:""});
      editor.render();
    }),group("panel",node("h4","Display"),
      bind(c,"sort","Sort by",["power","name"],false,"Default (power)"),
      bind(c,"hours","Interval in hours, 1 to 720, empty for now",null,true),
      bind(c,"max_plugs","Plugs before Show all, empty for " + shown + ", 0 for every plug",null,true),
      section("show_insights","Show rankings and standby"),
      section("show_graph","Show the daily energy graph")));
  }
  const hour = 3600000;
  function median(values) {
    const sorted = [...values].sort((a,b) => a-b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
  }

  // Index by elapsed time so missing, duplicate or partial buckets never shift a window.
  function hourly(rows, end, count, step = hour) {
    const slots = Array(count).fill(null);
    if (!Array.isArray(rows)) return slots;
    for (const row of rows) {
      if (!Number.isFinite(row?.start) || row.end !== row.start + step) continue;
      const index = count + (row.start - end) / step;
      if (Number.isInteger(index) && index >= 0 && index < count)
        slots[index] = slots[index] === null ? row : undefined;
    }
    return slots;
  }

  function consumption(rows, end) {
    // Recorder sum already accounts for resets of total_increasing sensors.
    const sums = hourly(rows,end,169).map(row => row?.sum);
    const days = Array.from({length:7}, (_,day) => {
      const start = day * 24;
      for (let i = start; i <= start + 24; i++) {
        if (!Number.isFinite(sums[i]) || (i > start && sums[i] < sums[i-1])) return null;
      }
      return sums[start + 24] - sums[start];
    });
    const day = days[6];
    const week = days.every(Number.isFinite) ? sums[168] - sums[0] : null;
    const previous = days.slice(0,6).filter(Number.isFinite);
    if (day === null || previous.length < 4) return {day,week,high:null};
    const baseline = median(previous);
    const mad = median(previous.map(value => Math.abs(value - baseline)));
    const high = day - baseline > Math.max(0.1,baseline * 0.5,mad * 3) + 1e-9;
    return {day,week,high,baseline};
  }

  // Use over a chosen interval, from the row that ends at its start to the last row.
  // The sum is cumulative, so a gap between two rows hides no energy. Without the
  // first or last row, or after a decrease, only the observed part counts.
  function average(rows, end, hours, step) {
    const sums = hourly(rows,end,hours * hour / step + 1,step).map(row => row?.sum);
    let from = -1, to = -1;
    sums.forEach((sum,i) => {
      if (!Number.isFinite(sum)) return;
      if (from < 0 || sum < sums[to]) from = i;
      to = i;
    });
    if (from === to) return {value:null};
    const energy = sums[to] - sums[from], observed = (to - from) * step / hour;
    return {value:1000 * energy / observed, energy, observed, partial:observed < hours};
  }

  function standby(rows, end) {
    const power = hourly(rows,end,168).map(row => {
      if (!row || ![row.min,row.mean,row.max].every(Number.isFinite) ||
          row.min < 0 || row.min > row.mean + 1e-9 || row.mean > row.max + 1e-9) return null;
      return row;
    });
    const valid = power.filter(Boolean);
    if (valid.length < 48) return null;
    const low = row => row && row.min >= 0.3 && row.max <= 15 &&
      row.max - row.min <= Math.max(0.5,row.mean * 0.2);
    const candidates = valid.filter(low);
    if (candidates.length < 6) return false;
    const level = median(candidates.map(row => row.mean));
    // Require a distinct active state. A constant small load alone is ambiguous.
    if (valid.filter(row => row.mean >= Math.max(25,level * 3)).length < 2) return false;
    let run = 0;
    const observed = [], days = new Set();
    for (let i = 0; i < power.length; i++) {
      const row = power[i];
      if (!low(row) || Math.abs(row.mean - level) > Math.max(0.3,level * 0.2)) {
        run = 0;
        continue;
      }
      run++;
      if (run < 3) continue;
      for (let j = run === 3 ? i-2 : i; j <= i; j++) {
        observed.push(power[j].mean);
        days.add(Math.floor(j / 24));
      }
    }
    if (observed.length < 6 || days.size < 2) return false;
    const wh = observed.reduce((sum,n) => sum+n,0);
    return {watts:wh / observed.length, hours:observed.length, wh};
  }

  async function loadInsights(card, request) {
    const {plugs} = card.config;
    const {end} = request;
    await Promise.resolve();
    if (card.insights !== request) return;
    try {
      const stats = await card.ha.callWS({
        type:"recorder/statistics_during_period", period:"hour",
        statistic_ids:plugs.flatMap(p => card.config.show_insights === false ? p.energy : [p.energy,p.power]),
        start_time:new Date(end - 169 * hour).toISOString(), end_time:new Date(end).toISOString(),
        types:["sum","min","mean","max"], units:{energy:"kWh",power:"W"}
      });
      if (card.insights !== request) return;
      request.rows = plugs.map((plug,i) => ({
        name:plug.name, color:palette[i % palette.length],
        ...consumption(stats[plug.energy],end), idle:standby(stats[plug.power],end)
      }));
    } catch {
      if (card.insights !== request) return;
      request.failed = true;
      clearTimeout(card.refresh);
      card.refresh = setTimeout(() => {
        card.insights = null;
        card.render();
      },5 * 60000);
    }
    card.render();
  }

  function stamp(time) {
    return new Date(time).toLocaleString("en",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  }

  function amount(value) { return value > 0 && value < 0.01 ? "<0.01" : value.toFixed(2); }
  function kwh(value) {
    return amount(value) + " kWh";
  }

  function coverage(section, rows, count, history) {
    if (count === rows.length) return;
    const message = rows.length === 1 ? "Waiting for " + history :
      count + " of " + rows.length + " plugs with " + history;
    section.append(node("small",message));
  }

  function ranking(rows, key, label) {
    const ranked = rows.filter(row => row[key] !== null).sort((a,b) => b[key] - a[key]);
    const section = group("ranking",node("h4",label));
    for (const row of ranked.slice(0,3)) {
      section.append(group("line",node("span",row.name),node("b",kwh(row[key]))),
        bar(ranked[0][key] ? 100 * row[key] / ranked[0][key] : 0,row.color));
    }
    coverage(section,rows,ranked.length,"complete history");
    return section;
  }

  function showInsights(card, body) {
    // Allow Recorder five minutes to finish the hour, even on a quiet dashboard.
    const now = Date.now(), grace = 5 * 60000;
    const end = Math.floor((now - grace) / hour) * hour;
    if (card.insights?.end !== end) {
      clearTimeout(card.refresh);
      const request = card.insights = {end};
      card.refresh = setTimeout(() => card.render(),end + hour + grace - now);
      void loadInsights(card,request);
    }
    const {rows,failed} = card.insights, full = card.config.show_insights !== false;
    if (!rows) {
      if (full) body.append(node("small",failed ? "Plug statistics unavailable. Check Recorder access." :
        "Loading plug statistics…","note"));
      return;
    }
    if (full) body.append(group("line heading",node("h3","Top energy users"),node("small","Through " + stamp(end))),
      group("ranks",ranking(rows,"day","Last 24 hours"),ranking(rows,"week","Last 7 days")));
    const panel = group("panel insights",node("h4","Unusually high use · 24 h"));
    const comparable = rows.filter(r => r.high !== null), unusual = comparable.filter(r => r.high);
    for (const row of unusual) {
      panel.append(group("line",node("span",row.name),node("b",kwh(row.day))),
        node("small","Usual daily median " + kwh(row.baseline)));
    }
    // The warning itself shows even when the rest of the analysis is hidden.
    if (!full) {
      if (unusual.length) body.append(panel);
      return;
    }
    if (comparable.length && !unusual.length) panel.append(node("small","No unusual increases."));
    coverage(panel,rows,comparable.length,"enough daily history");
    panel.append(node("h4","Estimated standby · 7 days"));
    const detected = rows.filter(r => r.idle).sort((a,b) => b.idle.wh - a.idle.wh);
    for (const {name,idle} of detected) {
      panel.append(group("line",node("span",name),node("b",idle.watts.toFixed(1) + " W")),
        node("small",kwh(idle.wh / 1000) + " over " + idle.hours + " low-load hours"));
    }
    const measured = rows.filter(r => r.idle !== null).length;
    if (measured && !detected.length) panel.append(node("small","No consistent standby pattern."));
    coverage(panel,rows,measured,"enough power history");
    body.append(panel);
  }

  const slot = 5 * 60000, daySlots = 288;

  // An appliance can rest at a second, slightly higher level after working. Within
  // a run, treat 30 flat minutes near the start threshold as rest if the run peaks
  // at four times that level or more. Returns the active parts of the run.
  function splitRun(run, watts, start) {
    const load = watts.slice(run.from,run.to+1), peak = Math.max(...load), span = 6, cap = start * 1.5;
    const rest = Array(load.length).fill(false);
    for (let i = span; i <= load.length; i++) {
      const part = load.slice(i-span,i), high = Math.max(...part);
      if (high <= cap && high * 4 <= peak && high - Math.min(...part) <= Math.max(1,high * 0.2))
        rest.fill(true,i-span,i);
    }
    const parts = [];
    let part = null, need = start;
    rest.forEach((quiet,i) => {
      // Noise after a rest is not a new run. The load must cross the start threshold again,
      // or leave the range of resting levels if it rested above that threshold.
      if (quiet) {
        part = null;
        if (!rest[i-1]) need = start;
        if (load[i] >= start) need = cap;
      } else if (part) part.to = run.from + i;
      else if (load[i] >= need) parts.push(part = {from:run.from+i,to:run.from+i,late:run.late && !i});
    });
    // Only a part that reaches the end of the run shares its open or cut end.
    const last = parts.at(-1);
    if (last?.to === run.to) Object.assign(last,{cut:run.cut,ongoing:run.ongoing});
    return parts;
  }

  // Split 24 hours of five-minute mean power into runs separated by a resting level.
  function detectCycles(rows, end, limit) {
    const watts = hourly(rows,end,daySlots,slot).map(row =>
      // Tolerate meter noise around zero. A real negative reading is not consumption.
      Number.isFinite(row?.mean) && row.mean > -0.5 ? Math.max(0,row.mean) : null);
    const valid = watts.filter(n => n !== null), latest = watts[daySlots-1];
    const result = {watts, latest, runs:[]};
    // The resting level is the lowest load sustained for 15 minutes.
    let idle = Infinity;
    for (let i = 2; i < daySlots; i++) {
      const trio = watts.slice(i-2,i+1);
      if (!trio.includes(null)) idle = Math.min(idle,Math.max(...trio));
    }
    if (valid.length < 36 || idle === Infinity) return {...result,state:valid.length ? "short" : "none"};
    const start = limit ?? Math.max(idle + 10,idle * 2), stop = (idle + start) / 2;
    const runs = [];
    let run = null, quiet = 0, rested = false;
    const finish = extra => {
      const done = {...run,...extra};
      runs.push(...(limit == null ? splitRun(done,watts,start) : [done]));
      run = null;
    };
    watts.forEach((w,i) => {
      if (w === null) {
        if (run) finish({cut:true});
        rested = false;
        return;
      }
      if (run) {
        if (w >= stop) { run.to = i; quiet = 0; }
        else if (++quiet === 2) finish();
      } else if (w >= start) {
        // Without a preceding resting reading the real start is unknown.
        run = {from:i,to:i,late:!rested};
        quiet = 0;
      }
      if (w < stop) rested = true;
    });
    // A quiet newest reading means the appliance has probably just stopped.
    if (run) finish(quiet ? {} : {ongoing:true});
    let busy = 0;
    for (const r of runs) {
      const load = watts.slice(r.from,r.to+1);
      busy += load.length;
      r.minutes = load.length * 5;
      r.wh = load.reduce((sum,n) => sum+n,0) / 12;
      r.useful = r.wh - idle * load.length / 12 >= 5;
    }
    // Brief outages must not turn a constant load into a cycle.
    const constant = limit == null ? idle > 15 : idle >= limit;
    const on = valid.filter(n => n >= 0.3);
    result.level = on.reduce((sum,n) => sum+n,0) / on.length;
    if (constant || busy > valid.length * 0.9) {
      return {...result,state:latest === null ? "missing" : latest < 0.3 ? "off" : "constant"};
    }
    const kept = runs.filter(r => r.useful || r.ongoing);
    const current = kept.find(r => r.ongoing);
    return {...result,runs:kept,current,state:latest === null ? "missing" : current ? "running" :
      latest < 0.3 ? "off" : runs.length || on.length < valid.length ? "standby" : "constant"};
  }

  function duration(minutes) {
    const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
    return [h && h + " h",(m || !h) && m + " min"].filter(Boolean).join(" ");
  }

  function wattHours(wh) { return wh < 100 ? Math.round(wh) + " Wh" : kwh(wh / 1000); }

  function cycleStatus({state,current,latest,level}) {
    if (state === "running") return "Running " + (current.late ? "over " : "") + duration(current.minutes);
    if (state === "standby") return "Standby " + latest.toFixed(1) + " W";
    if (state === "constant") return "Always on " + level.toFixed(level < 15 ? 1 : 0) + " W";
    return {off:"Off",missing:"No recent data",short:"Not enough history",none:"No data"}[state];
  }

  function cycleDetail({runs,current}, end) {
    const clock = index => new Date(end + (index - daySlots) * slot)
      .toLocaleTimeString("en",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    const complete = runs.filter(r => !r.late && !r.cut && !r.ongoing), parts = [];
    if (current) parts.push(current.late ? wattHours(current.wh) + " observed" :
      "Since " + clock(current.from) + ", " + wattHours(current.wh) + " so far");
    if (complete.length > 2) {
      parts.push(complete.length + " cycles, typically " + duration(median(complete.map(r => r.minutes))) +
        " and " + wattHours(median(complete.map(r => r.wh))));
      const every = complete.slice(1).map((r,i) => (r.from - complete[i].from) * 5);
      const usual = median(every);
      if (every.length > 2 && median(every.map(n => Math.abs(n - usual))) <= usual * 0.25)
        parts.push("about every " + duration(usual));
    } else if (complete.length) {
      const last = complete.at(-1);
      parts.push((complete.length > 1 ? "2 cycles, last " : "1 cycle, ") + clock(last.from) + "–" + clock(last.to + 1) +
        ", " + duration(last.minutes) + ", " + wattHours(last.wh));
    }
    const partial = runs.filter(r => (r.late || r.cut) && !r.ongoing).length;
    if (partial) parts.push(partial + " partial");
    return parts.join(" · ");
  }

  function cycleStrip({watts,runs,name,color}) {
    const colors = watts.map(w => w === null ? "transparent" : "var(--divider-color,#d5e1e7)");
    for (const r of runs) colors.fill(color,r.from,r.to+1);
    const stops = [];
    for (let i = 0, from = 0; i < daySlots; i++) {
      if (colors[i] === colors[i+1]) continue;
      stops.push(`${colors[i]} ${100 * from / daySlots}% ${100 * (i+1) / daySlots}%`);
      from = i + 1;
    }
    const el = node("div",null,"strip");
    el.style.background = "linear-gradient(90deg," + stops.join() + ")";
    el.setAttribute("role","img");
    el.setAttribute("aria-label",name + " activity over 24 hours");
    return el;
  }

  function drawCycles(card, state) {
    if (!state.rows) {
      state.status.textContent = "Cycle history unavailable. Check Recorder access.";
      return;
    }
    const found = card.config.plugs.map((plug,i) => ({name:plug.name, color:palette[i % palette.length],
      ...detectCycles(state.rows[i],state.end,plug.cycle_watts ?? undefined)}));
    const rank = row => row.current ? 0 : row.runs.length ? 1 : 2;
    const running = found.filter(row => row.state === "running").length;
    const through = new Date(state.end).toLocaleTimeString("en",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    state.status.textContent = (state.failed ? "Update failed" : running + " running") + " · 24 hours through " + through;
    state.list.replaceChildren();
    // Plugs without activity take one line each to keep long lists short.
    for (const row of found.sort((a,b) => rank(a) - rank(b))) {
      state.list.append(group("line",node("span",row.name),node("b",cycleStatus(row))));
      if (row.runs.length) state.list.append(cycleStrip(row),node("small",cycleDetail(row,state.end)));
    }
    state.list.append(node("small","Estimated from 5-minute averages. Color: active, gray: resting, blank: no data.","note"));
  }

  // Loads a window of statistics, then keeps it current while active() holds.
  async function follow(card, state, active, draw) {
    clearTimeout(state.timer);
    if (!active()) return;
    // Recorder writes each period shortly after it ends.
    const {step,grace,count,ids,query} = state, now = Date.now();
    const end = Math.floor((now - grace) / step) * step;
    // Live updates also call this function, so keep the time of a pending retry.
    const next = end + step + grace, retry = state.retryAt ?? Infinity;
    state.timer = setTimeout(() => follow(card,state,active,draw),Math.max(0,Math.min(next,retry) - now));
    if (state.loading || (state.tried === end && now < retry)) return;
    state.retryAt = null;
    state.loading = true;
    state.tried = end;
    const first = end - count * step;
    // Later requests extend the cache and re-read one hour for late records.
    const from = state.rows ? Math.max(first,Math.min(state.end,end) - hour) : first;
    try {
      const stats = await card.ha.callWS({
        type:"recorder/statistics_during_period", ...query, statistic_ids:ids,
        start_time:new Date(from).toISOString(), end_time:new Date(end).toISOString()
      });
      state.rows = ids.map((id,i) => [
        ...(state.rows?.[i] ?? []).filter(row => row.start >= first && row.start < from),
        ...(stats[id] ?? [])
      ]);
      state.end = end;
      state.failed = false;
      // Recorder can lag behind. Show the previous period and read once more.
      if (!state.rows.some(rows => rows.some(row => row.start === end - step))) {
        state.end = end - step;
        if (state.retried !== end) state.retryAt = now + 30000;
        state.retried = end;
      }
    } catch {
      state.failed = true;
      state.retryAt = now + 5 * 60000;
    }
    state.loading = false;
    draw();
    void follow(card,state,active,draw);
  }

  function refreshCycles(card, state) {
    void follow(card,state,() => card.cycles === state && state.open && state.el.isConnected,
      () => { if (card.cycles === state) drawCycles(card,state); });
    if (state.loading && !state.rows) state.status.textContent = "Loading 24 hours…";
  }

  // One cached window per interval. A reply is stored under the interval it was
  // requested for, so switching quickly cannot show another interval's numbers.
  function loadUsage(card) {
    const {pick,config} = card, {hours} = pick, fine = hours <= 24, step = fine ? slot : hour;
    const state = card.usage[hours] ??= {step, grace:fine ? 60000 : 5 * 60000,
      ids:[...config.plugs.map(p => p.energy),...(config.total_energy ? [config.total_energy] : [])],
      // One more row for the start of the interval and one in case Recorder lags.
      count:hours * hour / step + 2, query:{period:fine ? "5minute" : "hour",types:["sum"],units:{energy:"kWh"}}};
    void follow(card,state,() => card.usage[card.pick.hours] === state && card.isConnected,() => {
      state.result = state.rows?.map(rows => average(rows,state.end,hours,step));
      if (card.usage[card.pick.hours] === state) card.render();
    });
    return state;
  }

  // Stays connected between renders, so live updates cannot close it or steal focus.
  function showCycles(card) {
    const state = card.cycles;
    if (!state.el) {
      // One more row than a day in case Recorder lags. Detection reads only a day before the end.
      Object.assign(state,{step:slot, grace:60000, count:daySlots + 1, ids:card.config.plugs.map(p => p.power),
        query:{period:"5minute",types:["mean"],units:{power:"W"}}});
      const details = node("details"), summary = node("summary");
      const closed = "Open to check the last 24 hours";
      state.status = node("small",closed);
      state.list = node("div");
      summary.append(node("h3","Appliance cycles"),state.status);
      details.append(summary,state.list);
      details.open = state.open;
      details.ontoggle = () => {
        state.open = details.open;
        // A collapsed section does not update, so do not leave old results in its title.
        if (!state.open) state.status.textContent = closed;
        else if (state.rows) drawCycles(card,state);
        refreshCycles(card,state);
      };
      state.el = node("ha-card",null,"cycles");
      state.el.append(details);
    }
    if (state.el.parentNode !== card.shadowRoot) card.shadowRoot.append(state.el);
    refreshCycles(card,state);
  }

  async function createGraph(card) {
    const config = card.config;
    card.graph = "loading";
    try {
      const helpers = await window.loadCardHelpers();
      const el = await helpers.createCardElement({
        type:"statistics-graph", title:"Daily energy", chart_type:"bar-stack",
        stat_types:["change"], period:"day", days_to_show:7,
        entities:config.plugs.map((p,i) => ({entity:p.energy,name:p.name,color:palette[i % palette.length]}))
      });
      if (card.config !== config) return;
      card.graph = el;
    } catch {
      if (card.config !== config) return;
      card.graph = "failed";
    }
    card.render();
  }
  function showRows(card, view, rows, scale, others) {
    const {sort,hours,all} = card.pick, limit = card.config.max_plugs ?? shown;
    rows.sort((a,b) => sort === "name" ? names.compare(a.name,b.name) : (b.value ?? -1) - (a.value ?? -1));
    // A short list by name would hide the largest loads, so only the power order folds.
    const long = sort === "power" && limit > 0 && rows.length > limit;
    view.table.hidden = !rows.length;
    view.table.classList.toggle("usage",hours > 0);
    view.energy.hidden = !hours;
    view.more.hidden = !long;
    view.more.textContent = all ? "Show fewer" : "Show all (" + rows.length + ")";
    const visible = long && !all ? rows.slice(0,limit) : rows, listed = [...visible];
    // Other loads takes its place by size, but it is not a plug name.
    if (others) {
      const place = sort === "power" ? visible.findIndex(row => (row.value ?? -1) < others.value) : -1;
      listed.splice(place < 0 ? listed.length : place,0,others);
    }
    view.rows.replaceChildren(...listed.map(({name,value,color,energy,partial}) => {
      const row = group("row",node("span",name + (partial ? "*" : "")));
      if (value === null) {
        row.append(node("b",hours ? "No history" : "Unavailable","wide"));
        return row;
      }
      const watts = hours && value > 0 && value < 9.95 ? value.toFixed(1) : Math.round(value);
      row.append(bar(value ? 100 * value / scale : 0,color),node("b",watts + (hours ? "" : " W")));
      if (hours) row.append(node("span",amount(energy),"kwh"));
      return row;
    }));
  }

  const otherLoads = {name:"Other loads",color:"#90a0ae"};
  // Allow for rounding when the plugs add up to the whole home.
  function fits(sum, total) { return sum <= total + 1e-6; }
  function showLive(card, view, plugs) {
    const total = reading(card.ha,card.config.total);
    const hasTotal = total !== null && total >= 0;
    const rows = plugs.map((plug,i) => {
      const value = reading(card.ha,card.config.plugs[i].power);
      return {...plug, value:value < 0 ? null : value};
    });
    const missing = rows.some(row => row.value === null);
    const sum = rows.reduce((all,row) => all + row.value,0);
    view.status.replaceChildren(hasTotal ? node("b",Math.round(total) + " W","accent") :
      node("small","Whole-home meter unavailable.","warn"));
    showRows(card,view,rows,Math.max(total,sum,1),
      hasTotal && !missing && fits(sum,total) && {...otherLoads,value:Math.max(0,total-sum)});
    return hasTotal && (missing || !fits(sum,total)) ? node("p",missing ? "Remainder hidden until all plugs report." :
      "Plug readings exceed the total. Check meter assignments and sampling times.","warn") : "";
  }

  function showUsage(card, view, plugs) {
    const {result,end,failed} = loadUsage(card);
    view.status.replaceChildren();
    const rows = result ? plugs.map((plug,i) => ({...plug,...result[i]})) : [];
    // Only complete readings of the same window can be subtracted.
    const home = result?.[plugs.length], whole = home && [home,...rows].every(row => row.value !== null && !row.partial);
    const left = key => Math.max(0,home[key] - rows.reduce((sum,row) => sum + row[key],0));
    const others = whole && fits(rows.reduce((sum,row) => sum + row.energy,0),home.energy) && {...otherLoads,value:left("value"),energy:left("energy")};
    showRows(card,view,rows,Math.max(...rows.map(row => row.value),others ? others.value : 0),others);
    if (!result) return failed ? node("p","Energy history unavailable. Check Recorder access.","warn") : node("small","Loading energy history…");
    const partial = rows.filter(row => row.partial).map(row => row.name + " " + duration(row.observed * 60));
    return node("small",(failed ? "Update failed · through " : "Through ") + stamp(end) +
      (partial.length ? " · * partial history: " + partial.join(", ") : ""),"note");
  }

  function display(card, view) {
    const rest = document.createDocumentFragment();
    const plugs = card.config.plugs.map(({name},i) => ({name,color:palette[i % palette.length]}));
    rest.append((card.pick.hours ? showUsage : showLive)(card,view,plugs));
    showInsights(card,rest);
    showCycles(card);
    if (!card.graph && card.config.show_graph !== false) void createGraph(card);
    if (typeof card.graph === "string") {
      rest.append(node("p",card.graph === "loading" ? "Loading history…" : "History unavailable."));
    } else if (card.graph) {
      card.graph.hass = card.ha;
      // Keep the graph connected when a power reading changes.
      if (card.graph.parentNode !== card.shadowRoot) card.shadowRoot.append(card.graph);
    }
    view.rest.replaceChildren(rest);
  }

  if (!customElements.get(type)) {
    customElements.define(type + "-editor", Editor);
    customElements.define(type, Card);
    window.customCards = window.customCards || [];
    window.customCards.push({type, name:title, description:"Rank plug energy use, detect appliance cycles, spot unusual increases and estimate standby power.", preview:true,
      documentationURL:"https://github.com/artemiuss/" + type});
  }
})();
