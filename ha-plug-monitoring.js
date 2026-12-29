// Single-file Home Assistant module. No external scripts or credential storage.
(() => {
  "use strict";
  const type = "ha-plug-monitoring", title = "Plug Monitoring";
  const style = document.createElement("style");
  style.textContent = `
    :host{display:block;color:var(--primary-text-color,#193549);font:15px/1.45 var(--primary-font-family,system-ui)}
    *{box-sizing:border-box;min-width:0}
    ha-card{display:block;background:var(--ha-card-background,var(--card-background-color,#fff));border-radius:var(--ha-card-border-radius,18px);padding:20px}
    header,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}
    h2{font-size:19px;margin:0;font-weight:600;letter-spacing:-.02em}
    header{margin-bottom:18px;flex-wrap:wrap}
    strong{display:block;font-size:30px;letter-spacing:-.035em;font-variant-numeric:tabular-nums}
    small,label{display:block;color:var(--secondary-text-color,#536e80);font-size:13px}
    .accent,button{color:var(--primary-color,#087b79)}
    .line{margin-top:14px;overflow-wrap:anywhere}
    b{font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
    .track{height:8px;border-radius:5px;overflow:hidden;background:var(--divider-color,#e4edf1);margin-top:6px}
    .bar{height:100%;background:#12998b;border-radius:inherit}
    .warn{color:var(--error-color,#ad3021);overflow-wrap:anywhere}
    button,input,select{background:var(--card-background-color,#fff);font:inherit;color:inherit;border:1px solid var(--divider-color,#bcced8);border-radius:9px;padding:10px}
    input,select{display:block;width:100%;margin:4px 0 10px;color:var(--primary-text-color,#193549);font-size:15px}
    button{cursor:pointer;font-weight:600}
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
    @media(max-width:520px){.pair{grid-template-columns:1fr}strong{font-size:25px}}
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
  function field(label, value, choices, edit, numeric = false) {
    const el = node("label", label);
    const input = node(choices ? "select" : "input");
    input.setAttribute("aria-label", label);
    if (choices) {
      input.add(new Option("Choose…", ""));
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
      const bind = (obj, key, label, choices, numeric) => field(label, obj[key], choices, value => {
        obj[key] = value;
        message.textContent = "Apply these changes before saving.";
        this.validate();
      }, numeric);
      const detect = button("Detect sensors", () => {
        this.draft = {...this.draft, ...discover(this.ha)};
        this.render();
      });
      buildEditor(this, contents, bind);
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
      this.insights = null;
    }
    setConfig(config) {
      clearTimeout(this.refresh);
      this.insights = null;
      this.graph?.remove?.();
      this.graph = null;
      this.config = config;
      this.render();
    }
    set hass(value) { this.ha = value; this.render(); }
    render() {
      if (!this.config || !this.ha || !this.isConnected) return;
      const body = node("ha-card");
      const head = node("header");
      head.append(node("h2", title));
      body.append(head);
      try {
        validate(this.ha, this.config);
        display(this, body, head);
      } catch (err) {
        body.append(node("div", err.message, "warn"));
      }
      if (body.querySelector(".warn") && !body.querySelector(".track")) this.graph?.remove?.();
      const previous = this.shadowRoot.querySelector("ha-card");
      if (previous) previous.replaceWith(body);
      else this.shadowRoot.prepend(style.cloneNode(true), body);
    }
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
        !/_(returned|export|exported|production|produced|feed_in)(_|$)/.test(id);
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
      const tplink = hass.entities?.[power]?.platform === "tplink" &&
        power.endsWith("_current_consumption") && switches.has(device(power));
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
    meter(c.total, "W");
    check(Array.isArray(c.plugs) && c.plugs.length, "Add a plug or detect compatible sensors.");
    for (const plug of c.plugs) {
      check(typeof plug?.name === "string" && plug.name.trim(), "Enter a label for every plug.");
      meter(plug.power, "W");
      meter(plug.energy, "kWh");
      const source = hass.entities?.[plug.power]?.device_id;
      const target = hass.entities?.[plug.energy]?.device_id;
      check(!source || !target || source === target, "Choose power and energy meters from the same device.");
      const stateClass = hass.states[plug.energy].attributes.state_class;
      check(!stateClass || ["total","total_increasing"].includes(stateClass), "Choose cumulative kWh sensors.");
    }
  }
  function buildEditor(editor, root, bind) {
    const c = editor.draft;
    if (!Array.isArray(c.plugs)) c.plugs = [];
    const watts = byUnit(editor.ha,"W"), meters = byUnit(editor.ha,"kWh");
    root.append(node("p","Review detected pairs. Include each appliance once. History needs cumulative energy meters."),
      bind(c,"total","Whole-home power (W)",watts));
    c.plugs.forEach((plug,i) => {
      const remove = button("Remove", () => { c.plugs.splice(i,1); editor.render(); });
      root.append(group("panel",group("line",node("b","Plug " + (i+1)), remove),
        bind(plug,"name","Display name"),bind(plug,"power","Power (W)",watts),bind(plug,"energy","Energy (kWh)",meters)));
    });
    root.append(button("Add plug", () => {
      c.plugs.push({name:"",power:"",energy:""});
      editor.render();
    }));
  }
  const hour = 3600000;
  function median(values) {
    const sorted = [...values].sort((a,b) => a-b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
  }

  // Index by elapsed hour so missing, duplicate or partial buckets never shift a window.
  function hourly(rows, end, count) {
    const slots = Array(count).fill(null);
    if (!Array.isArray(rows)) return slots;
    for (const row of rows) {
      if (!Number.isFinite(row?.start) || row.end !== row.start + hour) continue;
      const index = count + (row.start - end) / hour;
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
        statistic_ids:plugs.flatMap(p => [p.energy,p.power]),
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

  function kwh(value) {
    return value > 0 && value < 0.01 ? "<0.01 kWh" : value.toFixed(2) + " kWh";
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
    const {rows,failed} = card.insights;
    if (!rows) {
      body.append(node("small",failed ? "Plug statistics unavailable. Check Recorder access." :
        "Loading plug statistics…","note"));
      return;
    }
    const when = new Date(end).toLocaleString("en",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    body.append(group("line heading",node("h3","Top energy users"),node("small","Through " + when)),
      group("ranks",ranking(rows,"day","Last 24 hours"),ranking(rows,"week","Last 7 days")));
    const panel = group("panel insights",node("h4","Unusually high use · 24 h"));
    const comparable = rows.filter(r => r.high !== null);
    for (const row of comparable.filter(r => r.high)) {
      panel.append(group("line",node("span",row.name),node("b",kwh(row.day))),
        node("small","Usual daily median " + kwh(row.baseline)));
    }
    if (comparable.length && !comparable.some(r => r.high)) panel.append(node("small","No unusual increases."));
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
  function display(card, body, head) {
    const c = card.config, h = card.ha;
    const total = reading(h,c.total);
    const hasTotal = total !== null && total >= 0;
    if (hasTotal) head.append(node("b",Math.round(total) + " W","accent"));
    else body.append(node("small","Whole-home meter unavailable.","warn"));
    let sum = 0, missing = false;
    const rows = c.plugs.map((plug,i) => {
      const value = reading(h,plug.power);
      if (value === null || value < 0) missing = true;
      else sum += value;
      return {name:plug.name, value, color:palette[i % palette.length]};
    });
    if (hasTotal && !missing && total >= sum) rows.push({name:"Other loads",value:total-sum,color:"#90a0ae"});
    for (const {name,value,color} of rows) {
      const valid = value !== null && value >= 0;
      body.append(group("line",node("span",name),node("b",valid ? Math.round(value) + " W" : "Unavailable")));
      if (valid) body.append(bar(100 * value / Math.max(total,sum,1),color));
    }
    if (hasTotal && (missing || sum > total)) body.append(node("p",missing ? "Remainder hidden until all plugs report." :
      "Plug readings exceed the total. Check meter assignments and sampling times.","warn"));
    showInsights(card,body);
    if (!card.graph) void createGraph(card);
    if (typeof card.graph === "string") {
      body.append(node("p",card.graph === "loading" ? "Loading history…" : "History unavailable."));
    } else {
      card.graph.hass = h;
      // Keep the graph connected when a power reading changes.
      if (card.graph.parentNode !== card.shadowRoot) card.shadowRoot.append(card.graph);
    }
  }

  if (!customElements.get(type)) {
    customElements.define(type + "-editor", Editor);
    customElements.define(type, Card);
    window.customCards = window.customCards || [];
    window.customCards.push({type, name:title, description:"Rank plug energy use, spot unusual increases and estimate standby power.", preview:true,
      documentationURL:"https://github.com/artemiuss/" + type});
  }
})();
