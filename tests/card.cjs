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
    const page = await browser.newPage({offline:true,timezoneId:"UTC",viewport:{width:420,height:900}});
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
    // Appliance cycles: bucket i starts i*5 minutes after 18:25 on the previous day.
    await page.evaluate(() => {
      const loads = {
        Fridge:i => (i+6)%12 < 4 ? 80 : 1,
        Washer:i => i < 276 ? 0.5 : i < 280 ? 2000 : i === 280 ? 5 : 200,
        Dishwasher:i => i >= 180 && i < 204 && i !== 190 ? 240 : 0,
        Kettle:i => i === 150 ? 1200 : 0,
        Server:i => i > 60 && i < 64 ? 0 : i === 120 ? null : 100 + i%9,
        Router:i => i >= 50 && i < 54 ? 0 : 12,
        "Air conditioner":i => i%20 < 10 ? 200 : 900,
        Printer:i => i === 200 ? 8 : i < 100 || i > 110 ? 2 : i%3 ? 60 : 8,
        "Interrupted dryer":i => i === 105 ? null : i >= 100 && i <= 110 ? 500 : 1,
        "Overnight lamp":i => i <= 20 ? 40 : 0,
        "Lost plug":i => i > 284 ? null : 1,
        "Unrecorded plug":() => null,
        "New plug":i => i < 258 ? null : 1,
        Unused:() => 0,
        "Phone charger":i => i === 90 ? 20 : 3,
        "Desk fan":i => i >= 100 && i < 112 ? 9 : 2,
        Heater:i => i === 199 ? null : i < 199 ? 0 : 1000,
        "Noisy meter":() => -0.2
      };
      const zero = Date.parse("2026-12-01T18:25:00Z"), slot = 300000;
      const states = {"sensor.home":{state:"3000",attributes:{unit_of_measurement:"W"}}};
      window.cycleConfig = {total:"sensor.home",plugs:Object.keys(loads).map((name,i) => {
        const plug = {name,power:"sensor.p" + i,energy:"sensor.e" + i};
        states[plug.power] = {state:"10",attributes:{unit_of_measurement:"W"}};
        states[plug.energy] = {state:"1",attributes:{unit_of_measurement:"kWh"}};
        if (name === "Desk fan") plug.cycle_watts = 6;
        return plug;
      })};
      window.cycleRequests = [];
      window.cycleStats = request => {
        const from = (Date.parse(request.start_time) - zero) / slot, to = (Date.parse(request.end_time) - zero) / slot;
        return Object.fromEntries(cycleConfig.plugs.map(({name,power}) => {
          const rows = [];
          for (let i = from; i < to; i++) {
            const mean = loads[name](i);
            if (mean !== null) rows.push({start:zero+i*slot,end:zero+(i+1)*slot,mean});
          }
          return [power,rows];
        }).filter(([,rows]) => rows.length));
      };
      window.cycleHass = {states,callWS:async request => {
        if (request.period === "hour") return {};
        cycleRequests.push(request);
        return cycleStats(request);
      }};
      Date.now = () => Date.parse("2026-12-02T18:30:00Z");
      document.body.replaceChildren();
      document.body.style.cssText = "margin:12px;background:#eff4f7";
      window.probe = document.createElement(card.localName);
      probe.setConfig(cycleConfig);
      probe.hass = cycleHass;
      document.body.append(probe);
    });
    const toggle = page.locator(".cycles summary");
    const cycleText = () => page.locator(".cycles").innerText();
    const cycles = () => page.evaluate(() => Object.fromEntries(
      Array.from(probe.shadowRoot.querySelectorAll(".cycles .line"),line => {
        const [name,status] = Array.from(line.children,el => el.textContent);
        const strip = line.nextElementSibling;
        return [name,strip.matches(".strip") ? [status,strip.nextElementSibling.textContent] : [status]];
      })));
    const fetched = () => page.evaluate(() => cycleRequests.length);
    const at = (time, hass = "cycleHass") => page.evaluate(([time,hass]) => {
      Date.now = () => Date.parse(time);
      probe.hass = window[hass];
    },[time,hass]);
    // Collapsed by default and nothing is requested until the section opens.
    assert.match(await cycleText(),/Open to check/);
    assert.equal(await fetched(),0);
    await toggle.click();
    await page.getByText("2 running").waitFor();
    assert.match(await cycleText(),/2 running · 24 hours through 18:25/);
    const expected = {
      Washer:["Running 1 h","Since 17:25, 0.78 kWh so far"],
      Heater:["Running over 7 h 20 min","7.33 kWh observed"],
      Fridge:["Standby 1.0 W","24 cycles, typically 20 min and 27 Wh · about every 1 h"],
      Dishwasher:["Off","1 cycle, 09:25–11:25, 2 h, 0.46 kWh"],
      Kettle:["Off","1 cycle, 06:55–07:00, 5 min, 0.10 kWh"],
      Printer:["Standby 2.0 W","1 cycle, 02:45–03:40, 55 min, 42 Wh"],
      "Interrupted dryer":["Standby 1.0 W","2 partial"],
      "Overnight lamp":["Off","1 partial"],
      "Desk fan":["Standby 2.0 W","1 cycle, 02:45–03:45, 1 h, 9 Wh"],
      Server:["Always on 104 W"],
      Router:["Always on 12.0 W"],
      "Air conditioner":["Always on 540 W"],
      "Lost plug":["No recent data"],
      "Unrecorded plug":["No data"],
      "New plug":["Not enough history"],
      Unused:["Off"],
      "Phone charger":["Standby 3.0 W"],
      "Noisy meter":["Off"]
    };
    assert.deepEqual(await cycles(),expected);
    assert.deepEqual(Object.keys(await cycles()),Object.keys(expected));
    const [first] = await page.evaluate(() => cycleRequests);
    assert.deepEqual(first,{type:"recorder/statistics_during_period",period:"5minute",
      statistic_ids:await page.evaluate(() => cycleConfig.plugs.map(p => p.power)),
      start_time:"2026-12-01T18:25:00.000Z",end_time:"2026-12-02T18:25:00.000Z",types:["mean"],units:{power:"W"}});
    for (const width of [320,360,640]) {
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(() => {
        const el = probe.shadowRoot.querySelector(".cycles");
        return el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth;
      }));
    }
    await page.setViewportSize({width:360,height:900});
    const tall = await page.locator(".cycles").evaluate(el => el.offsetHeight);
    assert(tall < 1000,"18 plugs take " + tall + " px");
    if (process.env.GALLERY)
      await page.locator(".cycles").screenshot({path:path.join(process.env.GALLERY,"cycles-18.png")});
    // Live updates keep the section, its focus and the cached statistics.
    await toggle.focus();
    await at("2026-12-02T18:30:30Z");
    assert.equal(await page.evaluate(() => probe.shadowRoot.activeElement?.tagName),"SUMMARY");
    await toggle.click();
    await page.waitForTimeout(50);
    await at("2026-12-02T18:30:40Z");
    await toggle.click();
    await page.waitForTimeout(50);
    assert.equal(await fetched(),1);
    // The next period only requests the last hour and extends the cache.
    await at("2026-12-02T18:31:30Z");
    await page.getByText("through 18:30").waitFor();
    assert.equal(await fetched(),2);
    assert.equal(await page.evaluate(() => cycleRequests[1].start_time),"2026-12-02T17:25:00.000Z");
    assert.equal(await page.evaluate(() => cycleRequests[1].end_time),"2026-12-02T18:30:00.000Z");
    const later = await cycles();
    assert.deepEqual(later.Washer,["Running 1 h 5 min","Since 17:25, 0.80 kWh so far"]);
    assert.deepEqual(later.Dishwasher,expected.Dishwasher);
    // A failed update keeps earlier results and waits for the next period.
    await page.evaluate(() => {
      window.failingHass = {...cycleHass,callWS:async request => { cycleRequests.push(request); throw Error("denied"); }};
    });
    await at("2026-12-02T18:36:30Z","failingHass");
    await page.getByText("Update failed · 24 hours through 18:30").waitFor();
    await at("2026-12-02T18:36:40Z","failingHass");
    assert.equal(await page.evaluate(() => cycleRequests.filter(r => r.period === "5minute").length),3);
    assert.deepEqual((await cycles()).Washer,later.Washer);
    // A reply for a replaced configuration is ignored and the section stays open.
    await page.evaluate(() => {
      window.slowHass = {...cycleHass,callWS:request => request.period === "hour" ? Promise.resolve({}) :
        new Promise(resolve => { window.finishCycles = () => resolve(cycleStats(request)); })};
      probe.hass = slowHass;
      probe.setConfig(cycleConfig);
    });
    assert.match(await cycleText(),/Loading 24 hours/);
    await page.evaluate(() => {
      probe.hass = failingHass;
      probe.setConfig(cycleConfig);
      finishCycles();
    });
    await page.getByText("Cycle history unavailable").waitFor();
    assert.deepEqual(await cycles(),{});
    // Duplicate records count as missing. The section can start open.
    await page.evaluate(() => {
      const plugs = cycleConfig.plugs.slice(0,6).map(p => ({...p}));
      window.docsConfig = {...cycleConfig,cycles_open:true,plugs};
      window.duplicateHass = {...cycleHass,callWS:async request => {
        const stats = cycleStats(request);
        if (request.period !== "hour") stats["sensor.p2"].push({...stats["sensor.p2"][185]});
        return stats;
      }};
      const next = document.createElement(probe.localName);
      next.setConfig(docsConfig);
      Date.now = () => Date.parse("2026-12-02T18:30:00Z");
      next.hass = duplicateHass;
      probe.replaceWith(next);
      window.probe = next;
    });
    await page.getByText("1 running").waitFor();
    assert.deepEqual((await cycles()).Dishwasher,["Off","2 partial"]);
    if (process.env.CARD_PNG) {
      await page.evaluate(() => { probe.hass = cycleHass; probe.setConfig(docsConfig); });
      await page.getByText("1 running").waitFor();
      await page.setViewportSize({width:440,height:900});
      await page.locator(".cycles").screenshot({path:path.join(path.dirname(process.env.CARD_PNG),"cycles.png")});
    }
    // Reload with other loads. Appliances can rest at more than one level.
    const detect = (loads, limits = {}) => page.evaluate(async ([loads,limits]) => {
      const zero = Date.parse("2026-12-01T18:25:00Z"), slot = 300000, states = {...cycleHass.states};
      const plugs = Object.keys(loads).map((name,i) => ({name,power:"sensor.p" + i,energy:"sensor.e" + i,cycle_watts:limits[name]}));
      const next = document.createElement(probe.localName);
      next.setConfig({total:"sensor.home",cycles_open:true,plugs});
      next.hass = {states,callWS:async request => request.period === "hour" ? {} :
        Object.fromEntries(plugs.map(({name,power}) => [power,loads[name].flatMap(([mean,count]) => Array(count).fill(mean))
          .map((mean,i) => ({start:zero+i*slot,end:zero+(i+1)*slot,mean}))
          .filter(row => row.mean !== null && row.start >= Date.parse(request.start_time) && row.end <= Date.parse(request.end_time))]))};
      Date.now = () => Date.parse("2026-12-02T18:30:00Z");
      probe.replaceWith(next);
      window.probe = next;
      await new Promise(resolve => setTimeout(resolve,100));
    },[loads,limits]).then(cycles);
    const levels = {
      "Washer left on":[[0.5,204],[300,24],[6,60]],
      "Washer switched off later":[[0.5,204],[300,24],[6,24],[0.5,36]],
      "TV with network standby":[[0.5,150],[100,24],[11,36],[0.5,78]],
      Printer:[[1,60],[400,2],[8,12],[1,60],[400,2],[8,12],[1,60],[400,2],[8,12],[1,66]],
      "TV unplugged overnight":[[0,96],[12,104],[150,24],[12,64]],
      "Washer soaking":[[0.5,200],[300,6],[6,4],[300,6],[0.5,72]],
      "Dim lamp":[[0,200],[12,30],[0,58]]
    };
    assert.deepEqual(await detect(levels),{
      "Washer left on":["Standby 6.0 W","1 cycle, 11:25–13:25, 2 h, 0.60 kWh"],
      "Washer switched off later":["Standby 0.5 W","1 cycle, 11:25–13:25, 2 h, 0.60 kWh"],
      "TV with network standby":["Standby 0.5 W","1 cycle, 06:55–08:55, 2 h, 0.20 kWh"],
      Printer:["Standby 1.0 W","3 cycles, typically 10 min and 67 Wh"],
      "TV unplugged overnight":["Standby 12.0 W","1 cycle, 11:05–13:05, 2 h, 0.30 kWh"],
      "Washer soaking":["Standby 0.5 W","1 cycle, 11:05–12:25, 1 h 20 min, 0.30 kWh"],
      "Dim lamp":["Off","1 cycle, 11:05–13:35, 2 h 30 min, 30 Wh"]
    });
    // Small loads show what they draw now, and a finished appliance is not running.
    assert.deepEqual(await detect({
      "Late lamp":[[0,240],[7,48]],"Steady load":[[3,100],[1,3],[3,185]],
      "Finished kettle":[[0,286],[1200,1],[0,1]],"Running dryer":[[0,280],[900,8]]
    }),{
      "Late lamp":["Standby 7.0 W"],"Steady load":["Always on 3.0 W"],
      "Finished kettle":["Off","1 cycle, 18:15–18:20, 5 min, 0.10 kWh"],"Running dryer":["Running 40 min","Since 17:45, 0.60 kWh so far"]
    });
    // A closed section never shows an old running count.
    await toggle.click();
    await page.getByText("Open to check").waitFor();
    await toggle.click();
    await page.getByText("1 running · 24 hours through 18:25").waitFor();
    // While Recorder lags, show the previous period and read once more after 30 seconds.
    await page.evaluate(() => {
      window.lagRequests = [];
      window.lagging = true;
      const plugs = [cycleConfig.plugs[1]], next = document.createElement(probe.localName);
      next.setConfig({total:"sensor.home",cycles_open:true,plugs});
      next.hass = window.lagHass = {...cycleHass,callWS:async request => {
        if (request.period === "hour") return {};
        lagRequests.push(request.start_time);
        const stats = cycleStats(request), rows = stats[plugs[0].power];
        return {[plugs[0].power]:lagging ? rows.slice(0,-1) : rows};
      }};
      probe.replaceWith(next);
      window.probe = next;
    });
    await page.getByText("1 running · 24 hours through 18:20").waitFor();
    assert.deepEqual((await cycles()).Washer,["Running 55 min","Since 17:25, 0.77 kWh so far"]);
    // Live updates before the retry neither trigger nor cancel it.
    await at("2026-12-02T18:30:10Z","lagHass");
    await at("2026-12-02T18:30:29Z","lagHass");
    assert.equal(await page.evaluate(() => lagRequests.length),1);
    await page.evaluate(() => { lagging = false; });
    // No update arrives now. The timer set at 18:30:29 fires one second later.
    await page.evaluate(() => { Date.now = () => Date.parse("2026-12-02T18:30:30Z"); });
    await page.getByText("1 running · 24 hours through 18:25").waitFor();
    await at("2026-12-02T18:30:50Z","lagHass");
    assert.deepEqual(await page.evaluate(() => lagRequests),["2026-12-01T18:25:00.000Z","2026-12-02T17:20:00.000Z"]);
    await page.evaluate(() => {
      const invalid = structuredClone(docsConfig);
      invalid.plugs[0].cycle_watts = 0;
      probe.setConfig(invalid);
    });
    assert.match(await page.evaluate(() => probe.shadowRoot.textContent),/Cycle start must be a positive number/);
    assert.equal(await page.locator(".cycles").count(),0);
    console.log("PASS appliance cycles, constant loads, gaps, thresholds, caching and 18 plugs");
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
