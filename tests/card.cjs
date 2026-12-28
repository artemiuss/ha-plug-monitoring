const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const manifest = require("../hacs.json");
const type = "ha-plug-monitoring";
assert.equal(manifest.filename, type + ".js");
assert.equal(manifest.content_in_root,true);

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({offline:true,viewport:{width:420,height:900}});
    const errors = [];
    page.setDefaultTimeout(5000);
    page.on("pageerror",err => errors.push(err.message));
    await page.setContent('<body style="margin:14px;background:#eff4f7"></body>');
    await page.coverage.startJSCoverage({reportAnonymousScripts:true});
    await page.addScriptTag({path:path.resolve(__dirname, "..", manifest.filename)});
    await page.evaluate(type => {
      const Card = customElements.get(type);
      const states = {};
      const add = (id,value,unit,extra={}) => {
        states[id] = {state:String(value),attributes:{unit_of_measurement:unit,...extra}};
      };
      add("sensor.inverter_load_power",721,"W");
      ["Office","Kitchen","Laundry","Studio"].forEach((name,i) => {
        add("sensor.plug" + i + "_power",[300,180,95,40][i],"W",{friendly_name:name + " Power"});
        add("sensor.plug" + i + "_energy",10,"kWh",{state_class:"total_increasing"});
      });
      add("sensor.plug_missing_power",25,"W");
      window.loadCardHelpers = async () => ({
        createCardElement: spec => { window.spec = spec; return document.createElement("section"); }
      });
      window.ha = {states, callApi:async (_,url) => {
        if (!url.includes("filter_entity_id=sensor.inverter_load_power&")) throw Error("wrong sensor");
        return [[{state:"720",last_changed:new Date(Date.now()-3600000).toISOString()}]];
      }};
      add("sensor.inverter_power",700,"W");
      add("sensor.inverter_energy",200,"kWh");
      add("switch.inverter_mode","off");
      add("sensor.plug_wrong_power",10,"W");
      add("sensor.plug_wrong_energy",1,"kWh");
      ha.entities = {
        "sensor.inverter_power":{device_id:"inverter"},
        "sensor.inverter_energy":{device_id:"inverter"},
        "switch.inverter_mode":{device_id:"inverter"},
        "sensor.plug_wrong_power":{device_id:"a"},
        "sensor.plug_wrong_energy":{device_id:"b"}
      };
      window.config = {type:"custom:" + type,...Card.getStubConfig(ha)};
      window.card = new Card();
      card.setConfig(config);
      card.hass = ha;
      document.body.append(card);
      window.editor = Card.getConfigElement();
      editor.setConfig(config);
      editor.hass = ha;
      editor.addEventListener("config-changed",e => { window.result = e.detail.config; });
    },type);
    const text = () => page.evaluate(() => card.shadowRoot.querySelector("ha-card").innerText);
    assert.equal(await page.evaluate(() => window.customCards[0].type),type);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => config.plugs.length),4);
    assert.equal(await page.evaluate(() => {
      const extra = {
        states:{...ha.states, "switch.study":{state:"on",attributes:{device_class:"outlet"}},
          "sensor.study_power":{state:"4",attributes:{unit_of_measurement:"W"}},
          "sensor.study_energy":{state:"1",attributes:{unit_of_measurement:"kWh"}}},
        entities:{...ha.entities,"switch.study":{device_id:"study"},
          "sensor.study_power":{device_id:"study"},"sensor.study_energy":{device_id:"study"}}
      };
      return card.constructor.getStubConfig(extra).plugs.length;
    }),5);
    assert.deepEqual(await page.evaluate(() => {
      const states = {}, entities = {};
      const add = (suffix, unit, device, state_class) => {
        const id = "sensor." + suffix;
        entities[id] = {device_id:device};
        states[id] = {state:"1",attributes:{unit_of_measurement:unit,state_class}};
      };
      add("tapo_current_consumption","W","desk-wifi");
      entities["sensor.tapo_current_consumption"].platform = "tplink";
      entities["switch.desk"] = {device_id:"desk-wifi"};
      states["switch.desk"] = {state:"on",attributes:{}};
      for (const meter of ["today_s","this_month_s","total"]) {
        add("tapo_" + meter + "_consumption","kWh","desk-wifi","total_increasing");
      }
      add("shellyplug_desk_power","W","desk");
      add("shellyplug_desk_energy_returned","kWh","desk","total");
      add("kasa_plug_power","W","kasa");
      add("kasa_consumption","kWh","kasa","total_increasing");
      add("kasa_instant","kWh","kasa","measurement");
      add("strip_socket_a_power","W","strip");
      add("strip_socket_b_power","W","strip");
      add("strip_socket_b_energy","kWh","strip","total");
      return card.constructor.getStubConfig({states,entities}).plugs.map(p => [p.power,p.energy]);
    }),[["sensor.kasa_plug_power","sensor.kasa_consumption"],
        ["sensor.strip_socket_b_power","sensor.strip_socket_b_energy"],
        ["sensor.tapo_current_consumption","sensor.tapo_total_consumption"]]);
    assert.match(await text(),/106 W/);
    assert.equal(await page.evaluate(() => spec.entities.length),4);
    assert.equal(await page.evaluate(() => spec.entities[0].entity),"sensor.plug0_energy");
    // Render the shipped component at a narrow viewport in both color schemes.
    const host = page.locator(type);
    for (const mode of ["light","dark"]) {
      await page.setViewportSize({width:360,height:800});
      await page.emulateMedia({colorScheme:mode});
      await page.evaluate(dark => {
        document.body.style.cssText = dark ?
          "margin:12px;background:#0b1720;--primary-text-color:#eef7fa;--secondary-text-color:#acc6d5;--card-background-color:#142835;--secondary-background-color:#1e3b4b;--divider-color:#345263;--primary-color:#5ed5be" :
          "margin:12px;background:#eff4f7";
      },mode === "dark");
      assert(await host.evaluate(el => el.shadowRoot.querySelector("ha-card").scrollWidth <= el.clientWidth));
      if (process.env.GALLERY) {
        await host.screenshot({path:path.join(process.env.GALLERY, type + "-" + mode + ".png")});
      }
    }
    if (process.env.CARD_PNG) await page.locator(type).screenshot({path:process.env.CARD_PNG});
    await page.evaluate(() => {
      ha.states["sensor.plug0_power"].state = "unavailable";
      card.hass = ha;
    });
    assert.match(await text(),/Remainder hidden/);
    await page.evaluate(() => {
      ha.states["sensor.plug0_power"].state = "900";
      card.hass = ha;
    });
    assert.match(await text(),/exceed/);
    await page.evaluate(() => {
      const draft = structuredClone(config);
      draft.plugs[0].name = "Office <b>desk</b>";
      card.setConfig(draft);
    });
    assert.match(await text(),/Office <b>desk<\/b>/);
    await page.evaluate(() => {
      const draft = structuredClone(config);
      draft.plugs[0].energy = draft.plugs[1].energy;
      card.setConfig(draft);
    });
    assert.match(await text(),/only once/);
    await page.evaluate(() => {
      ha.states["sensor.plug0_energy"].attributes.state_class = "measurement";
      card.setConfig(config);
    });
    assert.match(await text(),/cumulative/);
    await page.evaluate(() => {
      ha.states["sensor.plug0_energy"].attributes.state_class = "total_increasing";
      ha.states["sensor.plug0_power"].state = "300";
      card.setConfig(config);
      document.body.append(editor);
    });
    const apply = page.getByRole("button",{name:"Apply settings"});
    assert(await apply.isEnabled());
    await apply.click();
    assert.equal(await page.evaluate(() => result.type),"custom:" + type);
    await page.locator("select").first().selectOption("");
    assert(await apply.isDisabled());
    await page.getByRole("button",{name:"Detect sensors"}).click();
    assert(await apply.isEnabled());
    await page.getByRole("button",{name:"Add plug"}).click();
    assert(await apply.isDisabled());
    await page.getByRole("button",{name:"Remove"}).last().click();
    await page.getByLabel("Power (W)",{exact:true}).first().selectOption("sensor.plug1_power");
    assert(await apply.isDisabled());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    const scripts = await page.coverage.stopJSCoverage();
    const source = require("node:fs").readFileSync(path.resolve(__dirname, "..", manifest.filename), "utf8");
    const entry = scripts.find(s => s.source?.startsWith(source));
    assert(entry, "Missing coverage for the shipped module");
    const functions = entry.functions.filter(f => f.ranges[0].startOffset !== 0);
    const covered = functions.filter(f => f.ranges[0].count > 0).length;
    const summary = "Chromium function coverage for " + type + " " + covered + "/" +
      functions.length + " (" + (100*covered/functions.length).toFixed(1) + "%)";
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY)
      require("node:fs").appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
    assert(functions.length > 20 && covered > 0, "Coverage did not capture the card functions");
    assert.deepEqual(errors,[]);
    console.log("PASS dashboard card, discovery, editor validation and unavailable readings");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
