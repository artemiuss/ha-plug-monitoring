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
      Date.now = () => Date.parse("2026-12-02T18:30:00Z");
      window.requests = [];
      window.sample = request => {
        const start = Date.parse(request.start_time), hour = 3600000;
        const stats = {};
        for (const [j,plug] of config.plugs.entries()) {
          let sum = 1000 - 100 * j;
          stats[plug.power] = [];
          stats[plug.energy] = [];
          for (let i = 0; i <= 168; i++) {
            const bucket = {start:start+i*hour,end:start+(i+1)*hour};
            const mean = [i > 144 ? 150 : 37.5,100,50,(i-1)%24 < 16 ? 3.5 : 70][j];
            stats[plug.power].push({...bucket,min:mean-0.1,mean,max:mean+0.1});
            sum += mean / 1000;
            stats[plug.energy].push({...bucket,state:i < 100 ? sum : sum-500,sum});
          }
        }
        return stats;
      };
      ha.callWS = async request => {
        requests.push(request);
        return sample(request);
      };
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
    const [request] = await page.evaluate(() => requests);
    assert.equal(request.type,"recorder/statistics_during_period");
    assert.equal(request.period,"hour");
    assert.equal(request.start_time,"2026-11-25T17:00:00.000Z");
    assert.equal(request.end_time,"2026-12-02T18:00:00.000Z");
    assert.deepEqual(request.units,{energy:"kWh",power:"W"});
    assert.deepEqual(request.types,["sum","min","mean","max"]);
    assert.deepEqual(request.statistic_ids,await page.evaluate(() => config.plugs.flatMap(p => [p.energy,p.power])));
    const rankings = () => page.evaluate(() => Array.from(card.shadowRoot.querySelectorAll(".ranking"),
      section => Array.from(section.querySelectorAll(".line"),line => line.textContent)));
    assert.deepEqual(await rankings(),[
      ["Office3.60 kWh","Kitchen2.40 kWh","Laundry1.20 kWh"],
      ["Kitchen16.80 kWh","Office9.00 kWh","Laundry8.40 kWh"]
    ]);
    assert.match(await text(),/Usual daily median 0.90 kWh/);
    assert.match(await text(),/3.5 W\s+0.39 kWh over 112 low-load hours/);
    if (process.env.CARD_PNG) {
      await page.setViewportSize({width:640,height:1000});
      await page.locator(type).screenshot({path:process.env.CARD_PNG});
    }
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
    await page.evaluate(() => {
      ha.states[config.total].state = "unavailable";
      card.hass = ha;
    });
    assert.match(await text(),/Whole-home meter unavailable/);
    assert.doesNotMatch(await text(),/Other loads|exceed/);
    assert.equal((await rankings())[1][0],"Kitchen16.80 kWh");
    await page.evaluate(() => {
      ha.states[config.total].state = "721";
      Date.now = () => Date.parse("2026-12-02T19:03:00Z");
      card.hass = ha;
    });
    assert.equal(await page.evaluate(() => requests.length),1);
    await page.evaluate(() => {
      Date.now = () => Date.parse("2026-12-02T19:06:00Z");
      card.hass = ha;
    });
    assert.equal(await page.evaluate(() => requests[1].end_time),"2026-12-02T19:00:00.000Z");
    // Losing the middle of a day invalidates that window, even with both endpoints.
    await page.evaluate(() => {
      ha.callWS = async request => {
        const stats = sample(request), [office,kitchen,laundry,studio] = config.plugs;
        stats[office.energy].splice(150,1);
        stats[kitchen.energy][5].sum = null;
        stats[laundry.energy][160].sum = 0;
        stats[studio.energy].push(stats[studio.energy][161]);
        // Two hours between gaps never count as a sustained low state.
        stats[studio.power] = stats[studio.power].filter((_,i) => i%3);
        return stats;
      };
      card.setConfig(config);
    });
    assert.deepEqual(await rankings(),[["Kitchen2.40 kWh"],[]]);
    assert.match(await text(),/No consistent standby pattern/);
    assert.match(await text(),/1 of 4 plugs with enough daily history/);
    assert.doesNotMatch(await text(),/Usual daily median|low-load hours/);
    // Preserve valid recent energy but suppress comparisons with too little history.
    await page.evaluate(() => {
      ha.callWS = async request => {
        const stats = sample(request);
        for (const p of config.plugs) {
          stats[p.energy] = stats[p.energy].slice(-97).reverse();
          stats[p.power] = stats[p.power].slice(-47);
        }
        return stats;
      };
      card.setConfig(config);
    });
    assert.equal((await rankings())[0][0],"Office3.60 kWh");
    assert.match(await text(),/0 of 4 plugs with enough daily history/);
    assert.match(await text(),/0 of 4 plugs with enough power history/);
    assert.doesNotMatch(await text(),/No unusual|Usual daily median|No consistent|low-load hours/);
    await page.evaluate(() => {
      ha.callWS = async request => {
        const stats = sample(request);
        for (const [i,p] of config.plugs.entries()) {
          // Constant low load, off, one spike and unstable low load.
          for (const [j,row] of stats[p.power].entries()) {
            const mean = i === 1 ? 0 : (i === 2 && j === 99 || i === 3 && j > 150) ? 100 : 3;
            Object.assign(row,{min:mean,mean,max:i === 3 ? 200 : mean});
          }
          // A single past outlier must not drive the baseline.
          if (i === 0) for (const row of stats[p.energy].slice(22)) row.sum += 20;
        }
        return stats;
      };
      card.setConfig(config);
    });
    assert.match(await text(),/Usual daily median 0.90 kWh/);
    assert.match(await text(),/No consistent standby pattern/);
    assert.doesNotMatch(await text(),/low-load hours/);
    // A variable baseline, small changes near zero and the threshold itself are quiet.
    await page.evaluate(() => {
      ha.callWS = async request => {
        const stats = sample(request);
        const amounts = [[1,4,1,4,1,4,5],[0,0,0,0,0,0,0.09],[1,1,1,1,1,1,1.5],[0,0,0,0,0,0,0]];
        for (const [i,p] of config.plugs.entries()) {
          let sum = 0;
          stats[p.energy].forEach((row,j) => {
            if (j) sum += amounts[i][Math.floor((j-1)/24)] / 24;
            row.sum = sum;
          });
        }
        return stats;
      };
      card.setConfig(config);
    });
    assert.match(await text(),/No unusual increases/);
    assert.doesNotMatch(await text(),/Usual daily median/);
    // An old request may finish after a configuration change.
    await page.evaluate(() => {
      ha.callWS = request => new Promise(resolve => { window.finish = () => resolve(sample(request)); });
      card.setConfig(config);
    });
    await page.evaluate(() => {
      ha.callWS = async () => { throw Error("denied"); };
      card.setConfig(config);
      finish();
    });
    assert.match(await text(),/Plug statistics unavailable/);
    assert.match(await text(),/106 W/);
    assert.deepEqual(await rankings(),[]);
    await page.evaluate(() => {
      ha.callWS = async request => sample(request);
      card.setConfig(config);
    });
    assert.equal((await rankings())[0].length,3);
    console.log("PASS hourly rankings, usage alerts, standby, partial data and stale replies");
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
