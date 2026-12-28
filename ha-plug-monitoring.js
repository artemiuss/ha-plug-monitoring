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
    getCardSize() { return 5; }
    constructor() { super(); this.attachShadow({mode:"open"}); }
    connectedCallback() { this.render(); }

    setConfig(config) {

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
    check(total !== null && total >= 0, "Whole-home meter unavailable.");
    head.append(node("b",Math.round(total) + " W","accent"));
    let sum = 0, missing = false;
    const rows = c.plugs.map((plug,i) => {
      const value = reading(h,plug.power);
      if (value === null || value < 0) missing = true;
      else sum += value;
      return {name:plug.name, value, color:palette[i % palette.length]};
    });
    if (!missing && total >= sum) rows.push({name:"Other loads",value:total-sum,color:"#90a0ae"});
    for (const {name,value,color} of rows) {
      const valid = value !== null && value >= 0;
      body.append(group("line",node("span",name),node("b",valid ? Math.round(value) + " W" : "Unavailable")));
      if (valid) body.append(bar(100 * value / Math.max(total,sum,1),color));
    }
    if (missing || sum > total) body.append(node("p",missing ? "Remainder hidden until all plugs report." :
      "Plug readings exceed the total. Check meter assignments and sampling times.","warn"));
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
    window.customCards.push({type, name:title, description:"Compare live power and a week of plug energy readings.", preview:true,
      documentationURL:"https://github.com/artemiuss/" + type});
  }
})();
