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
    // A real origin, so the card can use session storage.
    await page.route("**/*",route => route.fulfill({contentType:"text/html",body:'<body style="margin:14px;background:#eff4f7"></body>'}));
    await page.goto("http://card.test/");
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
      start_time:"2026-12-01T18:20:00.000Z",end_time:"2026-12-02T18:25:00.000Z",types:["mean"],units:{power:"W"}});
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
    // After a rest only the start threshold, here 10 W, opens another cycle. Noise below it does not.
    const noise = Array(6).fill([[6,1],[9,1]]).flat();
    assert.deepEqual(await detect({
      "Noisy panel":[[0,200],[200,6],[6,6],...noise,[0,64]],
      "Noisy panel left on":[[0,264],[200,6],[6,6],...noise],
      // Resting at 11 W is already above the threshold, so 14 W does not cross it.
      "Noisy standby":[[0,200],[200,6],[11,6],...Array(6).fill([[11,1],[14,1]]).flat(),[0,64]],
      "Uneven standby":[[0,200],[200,6],[11,6],...Array(6).fill([[9,1],[12,1]]).flat(),[0,64]],
      "Second wash":[[0,194],[200,6],[6,6],...noise,[200,6],[0,64]]
    }),{
      "Noisy panel":["Off","1 cycle, 11:05–11:35, 30 min, 0.10 kWh"],
      "Noisy panel left on":["Standby 9.0 W","1 cycle, 16:25–16:55, 30 min, 0.10 kWh"],
      "Noisy standby":["Off","1 cycle, 11:05–11:35, 30 min, 0.10 kWh"],
      "Uneven standby":["Off","1 cycle, 11:05–11:35, 30 min, 0.10 kWh"],
      "Second wash":["Off","2 cycles, last 12:35–13:05, 30 min, 0.10 kWh"]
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
    assert.deepEqual(await page.evaluate(() => lagRequests),["2026-12-01T18:20:00.000Z","2026-12-02T17:20:00.000Z"]);
    // The previous period is a full day too. Its first slot holds the only rest before the kettle.
    const midnight = (until, loads) => page.evaluate(async ([until,loads]) => {
      const end = Date.parse("2026-12-02T00:00:00Z"), slot = 300000, next = document.createElement(probe.localName);
      next.setConfig({total:"sensor.home",cycles_open:true,plugs:cycleConfig.plugs.slice(0,1)});
      next.hass = {...cycleHass,callWS:async request => request.period === "hour" ? {} :
        {"sensor.p0":Array.from({length:600},(_,i) => ({start:end-(i+1)*slot,end:end-i*slot,mean:loads[i] ?? 0})).reverse()
          .filter(row => row.end <= Date.parse(until) && row.start >= Date.parse(request.start_time) && row.end <= Date.parse(request.end_time))}};
      Date.now = () => Date.parse("2026-12-02T00:01:00Z");
      probe.replaceWith(next);
      window.probe = next;
      await new Promise(resolve => setTimeout(resolve,100));
    },[until,loads]).then(cycles);
    // Index 0 is the slot that ends at midnight.
    assert.deepEqual(await midnight("2026-12-01T23:55:00Z",{287:1200}),{Fridge:["Off","1 cycle, 00:00–00:05, 5 min, 0.10 kWh"]});
    assert.match(await cycleText(),/24 hours through 23:55/);
    // Without a delay the window is still 288 slots, so the slot before it does not count.
    assert.deepEqual(await midnight("2026-12-02T00:00:00Z",{288:1200}),{Fridge:["Off"]});
    assert.deepEqual(await midnight("2026-12-02T00:00:00Z",{287:1200}),{Fridge:["Off","1 partial"]});
    assert.match(await cycleText(),/24 hours through 00:00/);
    await page.evaluate(() => {
      const invalid = structuredClone(docsConfig);
      invalid.plugs[0].cycle_watts = 0;
      probe.setConfig(invalid);
    });
    assert.match(await page.evaluate(() => probe.shadowRoot.textContent),/Cycle start must be a positive number/);
    assert.equal(await page.locator(".cycles").count(),0);
    console.log("PASS appliance cycles, constant loads, gaps, thresholds, caching and 18 plugs");
    // Sorting and intervals. Every plug keeps the color of its place in the configuration.
    await page.evaluate(() => {
      const minute = 60000, hour = 60 * minute;
      window.newest = Date.parse("2026-12-02T18:30:00Z");
      const ago = hours => newest - hours * hour, colors = ["#217db6","#12998b","#e2a02f","#9771ce","#e57959"];
      // Live watts, average watts, then what is wrong with the history.
      const loads = {
        "AC 2":[100,500], "Network 2":[12,10], AC:[1500,900,{reset:ago(12)}],
        Network:[14,12,{skip:t => t >= ago(10) && t < ago(8), blank:t => t >= ago(11) && t < ago(10)}],
        Heater:[null,1200,{skip:t => t < Date.parse("2026-11-29T18:00:00Z")}],
        Pump:[300,60,{drop:Date.parse("2026-12-02T14:00:00Z")}],
        Spare:[0,0,{skip:() => true}], Home:[0,2000], Lamp:[40,40,{skip:t => t >= Date.parse("2026-12-02T16:00:00Z")}]
      };
      const states = {"sensor.home":{state:"3000",attributes:{unit_of_measurement:"W"}}};
      states["sensor.home_energy"] = {state:"1",attributes:{unit_of_measurement:"kWh"}};
      window.loads = loads;
      window.useConfig = {total:"sensor.home",show_insights:false,plugs:Object.entries(loads).filter(([name]) => name !== "Home").map(([name,[watts]],i) => {
        states["sensor.w" + i] = {state:String(watts ?? "unavailable"),attributes:{unit_of_measurement:"W"}};
        states["sensor.k" + i] = {state:"1",attributes:{unit_of_measurement:"kWh"}};
        return {name,power:"sensor.w" + i,energy:"sensor.k" + i};
      })};
      // Rows of one meter. Like Recorder, the sum carries on when the meter state resets.
      window.meterRows = (name, period, from, to) => {
        const [,watts,{reset,skip,blank,drop} = {}] = loads[name], step = period === "hour" ? hour : 5 * minute, rows = [];
        for (let start = from; start + step <= to; start += step) {
          const energy = 700 + watts * (start + step - Date.parse("2026-10-01T00:00:00Z")) / hour / 1000;
          if (skip?.(start)) continue;
          rows.push({start,end:start+step,state:start >= reset ? energy - 700 : energy,
            sum:blank?.(start) ? null : energy - (start >= drop ? 50 : 0)});
        }
        return rows;
      };
      // Home Assistant's rule for the "change" statistic, which its statistics graph adds up:
      // each sum minus the previous one, starting from the last sum before the period.
      window.graphTotal = (name, period, from, to) => {
        let last = meterRows(name,period,from - 48 * hour,from).filter(row => row.sum !== null).at(-1).sum, total = 0;
        for (const {sum} of meterRows(name,period,from,to)) {
          if (sum === null) continue;
          total += sum - last;
          last = sum;
        }
        return total;
      };
      window.useRequests = [];
      window.useStats = request => Object.fromEntries([...useConfig.plugs,{name:"Home",energy:"sensor.home_energy"}]
        .filter(({energy}) => request.statistic_ids.includes(energy)).map(({name,energy}) =>
        [energy,meterRows(name,request.period,Date.parse(request.start_time),Date.parse(request.end_time))]).filter(([,rows]) => rows.length));
      // The hourly analysis asks for several types. Count interval requests separately.
      window.analysis = [];
      window.answer = reply => async request => {
        if (request.types.length > 1) { analysis.push(request); return useStats(request); }
        useRequests.push(request);
        return reply(request);
      };
      window.useHass = {states,callWS:answer(useStats)};
      window.show = (config, hass = useHass) => {
        const next = document.createElement(probe.localName);
        next.setConfig(config);
        next.hass = hass;
        probe.replaceWith(next);
        window.probe = next;
      };
      window.list = () => Array.from(probe.shadowRoot.querySelectorAll(".row"),row => {
        const fill = row.querySelector(".bar"), index = useConfig.plugs.findIndex(p => p.name === row.firstChild.textContent.replace("*",""));
        const probeColor = document.createElement("i");
        probeColor.style.color = index < 0 ? "#90a0ae" : colors[index % 5];
        if (fill && fill.style.backgroundColor !== probeColor.style.color) throw Error("wrong color for " + row.textContent);
        return Array.from(row.children).filter(el => !el.matches(".track")).map(el => el.textContent).join(" ");
      });
      Date.now = () => newest;
      document.body.replaceChildren(probe);
      show({...useConfig,max_plugs:0});
    });
    const main = () => page.evaluate(() => probe.shadowRoot.querySelector("ha-card").innerText);
    const list = () => page.evaluate(() => list());
    const asked = () => page.evaluate(() => useRequests.length);
    const press = name => page.getByRole("button",{name,exact:true}).click();
    const pressed = () => page.evaluate(() => Array.from(probe.shadowRoot.querySelectorAll("[aria-pressed=true]"),el => el.textContent));
    const update = (time = "2026-12-02T18:30:00Z", hass = "useHass") => at(time,hass);
    const byPower = ["AC 1500 W","Pump 300 W","AC 2 100 W","Lamp 40 W","Network 14 W","Network 2 12 W","Spare 0 W","Heater Unavailable"];
    assert.deepEqual(await list(),byPower);
    assert.deepEqual(await pressed(),["Now","Power ↓"]);
    await press("Sort by name");
    assert.deepEqual(await list(),["AC 1500 W","AC 2 100 W","Heater Unavailable","Lamp 40 W","Network 14 W","Network 2 12 W","Pump 300 W","Spare 0 W"]);
    assert.deepEqual(await pressed(),["Now","Name ↑"]);
    // By name Other loads stays last. By power it takes its place by size.
    await page.evaluate(() => {
      window.fullHass = {...useHass,states:{...useHass.states,"sensor.w4":{state:"20",attributes:{unit_of_measurement:"W"}}}};
      probe.hass = fullHass;
    });
    assert.equal((await list()).at(-1),"Other loads 1014 W");
    await press("Sort by power");
    assert.deepEqual((await list()).slice(0,3),["AC 1500 W","Other loads 1014 W","Pump 300 W"]);
    const watts = (await list()).map(row => parseInt(row.match(/(\d+) W$/)[1],10));
    assert.deepEqual(watts,[...watts].sort((a,b) => b - a));
    await page.evaluate(() => show({...useConfig,sort:"name",max_plugs:3}));
    // A short list by name would hide the largest loads.
    assert.equal((await list()).length,8);
    await press("Sort by power");
    assert.deepEqual(await list(),["AC 1500 W","Pump 300 W","AC 2 100 W"]);
    assert.equal(await asked(),0);

    // An interval reads the energy meters only. 5-minute rows up to 24 hours.
    await page.evaluate(() => show({...useConfig,max_plugs:0}));
    await press("24 h");
    await page.getByText("Through Dec 2, 18:25").waitFor();
    assert.deepEqual(await page.evaluate(() => useRequests),[{type:"recorder/statistics_during_period",period:"5minute",
      types:["sum"],units:{energy:"kWh"},statistic_ids:await page.evaluate(() => useConfig.plugs.map(p => p.energy)),
      start_time:"2026-12-01T18:15:00.000Z",end_time:"2026-12-02T18:25:00.000Z"}]);
    // A gap between two readings loses nothing. A drop, a missing end or no rows never count as zero.
    assert.deepEqual(await list(),["Heater 1200 28.80","AC 900 21.60","AC 2 500 12.00","Pump* 60 0.26","Lamp* 40 0.86",
      "Network 12 0.29","Network 2 10 0.24","Spare No history"]);
    assert.match(await main(),/Through Dec 2, 18:25 · \* partial history: Pump 4 h 20 min, Lamp 21 h 35 min/);
    assert.doesNotMatch(await main(),/Other loads|3000 W|Remainder/);
    const equal = async (period, hours, end) => assert.deepEqual(await page.evaluate(([period,hours,end]) => {
      const to = Date.parse(end), from = to - hours * 3600000, wrong = [];
      const shown = Array.from(probe.shadowRoot.querySelectorAll(".row"),row => row.textContent);
      for (const name of ["AC 2","Network 2","AC","Network"]) {
        const total = graphTotal(name,period,from,to), expected = name + (total / hours * 1000).toFixed(0) + total.toFixed(2);
        if (!shown.includes(expected)) wrong.push(expected);
      }
      return wrong;
    },[period,hours,end]),[]);
    await equal("5minute",24,"2026-12-02T18:25:00Z");
    // A plug added three days ago is averaged over the time it has been measured.
    await press("7 d");
    await page.getByText("Through Dec 2, 18:00").waitFor();
    assert.deepEqual(await page.evaluate(() => [useRequests[1].period,useRequests[1].start_time,useRequests[1].end_time]),
      ["hour","2026-11-25T16:00:00.000Z","2026-12-02T18:00:00.000Z"]);
    assert.equal((await list())[0],"Heater* 1200 85.20");
    assert.match(await main(),/Heater 71 h/);
    await equal("hour",168,"2026-12-02T18:00:00Z");
    if (process.env.CARD_PNG) {
      await page.setViewportSize({width:440,height:900});
      await page.locator("ha-card").first().screenshot({path:path.join(path.dirname(process.env.CARD_PNG),"interval.png")});
    }
    await press("Sort by name");
    assert.deepEqual((await list()).map(row => row.replace(/[* ]+[\d.]+ [\d.]+$/,"")),
      ["AC","AC 2","Heater","Lamp","Network","Network 2","Pump","Spare No history"]);
    await press("Sort by average power");
    // Cached intervals and live updates request nothing.
    await press("24 h");
    await press("Now");
    assert.deepEqual(await list(),byPower);
    await press("7 d");
    await update("2026-12-02T18:30:20Z");
    assert.equal(await asked(),2);
    // The next period only reads the last hour. An hourly interval waits for the next hour.
    await press("24 h");
    await update("2026-12-02T18:31:30Z");
    await page.getByText("Through Dec 2, 18:30").waitFor();
    assert.deepEqual(await page.evaluate(() => useRequests.slice(2).map(r => [r.start_time,r.end_time])),
      [["2026-12-02T17:25:00.000Z","2026-12-02T18:30:00.000Z"]]);
    await equal("5minute",24,"2026-12-02T18:30:00Z");
    await press("7 d");
    await update("2026-12-02T19:04:00Z");
    assert.equal(await asked(),3);
    await update("2026-12-02T19:05:30Z");
    await page.getByText("Through Dec 2, 19:00").waitFor();
    assert.equal(await asked(),4);
    await equal("hour",168,"2026-12-02T19:00:00Z");
    console.log("PASS sorting, intervals, resets, gaps, partial history and caching");

    // A slow reply for another interval or configuration never replaces the shown one.
    await page.evaluate(() => {
      window.waiting = {};
      window.heldHass = {...useHass,callWS:answer(request => new Promise(resolve => {
        waiting[Date.parse(request.end_time) - Date.parse(request.start_time)] = () => resolve(useStats(request));
      }))};
      window.release = (hours, step) => waiting[(hours * 12 + 2 * step) * 300000]();
      Date.now = () => newest;
      show({...useConfig,max_plugs:0},heldHass);
    });
    await press("7 d");
    await press("1 h");
    assert.match(await main(),/Loading energy history/);
    assert.deepEqual(await list(),[]);
    await page.evaluate(() => release(168,12));
    await page.waitForTimeout(20);
    assert.match(await main(),/Loading energy history/);
    await page.evaluate(() => release(1,1));
    await page.getByText("Through Dec 2, 18:25").waitFor();
    assert.equal((await list())[0],"Heater 1200 1.20");
    // The late reply was kept for its own interval.
    const before = await asked();
    await press("7 d");
    assert.equal((await list())[0],"Heater* 1200 85.20");
    assert.equal(await asked(),before);
    await press("30 d");
    await page.evaluate(() => { probe.setConfig({...useConfig,hours:24}); release(720,12); });
    await page.waitForTimeout(20);
    assert.match(await main(),/Loading energy history/);
    assert.deepEqual(await pressed(),["24 h","Avg W ↓"]);
    // A failure is retried after five minutes and never clears earlier results.
    await page.evaluate(() => { window.brokenHass = {...useHass,callWS:answer(() => { throw Error("denied"); })}; });
    await page.evaluate(() => { useRequests.length = 0; show({...useConfig,hours:168},brokenHass); });
    await page.getByText("Energy history unavailable").waitFor();
    await update("2026-12-02T18:34:50Z","brokenHass");
    assert.equal(await asked(),1);
    await update("2026-12-02T18:35:00Z");
    await page.getByText("Through Dec 2, 18:00").waitFor();
    await update("2026-12-02T19:05:30Z","brokenHass");
    await page.getByText("Update failed · through Dec 2, 18:00").waitFor();
    assert.equal((await list())[0],"Heater* 1200 85.20");
    assert.equal(await asked(),3);
    // While Recorder lags, show the previous period in full and read once more.
    await page.evaluate(() => {
      useRequests.length = 0;
      window.late = true;
      Date.now = () => newest;
      window.lateHass = {...useHass,callWS:answer(request => {
        const stats = useStats(request);
        if (late) for (const rows of Object.values(stats)) if (rows.at(-1).end === Date.parse(request.end_time)) rows.pop();
        return stats;
      })};
      show({...useConfig,hours:1},lateHass);
    });
    await page.getByText("Through Dec 2, 18:20").waitFor();
    assert.equal((await list())[0],"Heater 1200 1.20");
    await update("2026-12-02T18:30:20Z","lateHass");
    assert.equal(await asked(),1);
    await page.evaluate(() => { late = false; });
    await update("2026-12-02T18:30:30Z","lateHass");
    await page.getByText("Through Dec 2, 18:25").waitFor();
    assert.equal(await asked(),2);
    // Still missing on the second read: keep the complete previous period.
    await page.evaluate(() => {
      useRequests.length = 0;
      late = true;
      Date.now = () => newest;
      show({...useConfig,hours:1,max_plugs:0},lateHass);
    });
    await page.getByText("Through Dec 2, 18:20").waitFor();
    const complete = await list();
    await update("2026-12-02T18:30:30Z","lateHass");
    await page.waitForTimeout(20);
    assert.equal(await asked(),2);
    await page.getByText("Through Dec 2, 18:20").waitFor();
    assert.deepEqual(await list(),complete);
    console.log("PASS interval stale replies, retries and Recorder lag");

    // Live updates arrive between keystrokes. Focus and half-typed text stay.
    await page.evaluate(() => { useRequests.length = 0; Date.now = () => newest; show({...useConfig,max_plugs:2}); });
    const hours = page.getByLabel("Interval in hours, 1 to 720");
    const focused = () => page.evaluate(() => probe.shadowRoot.activeElement?.getAttribute("aria-label") ?? probe.shadowRoot.activeElement?.textContent);
    await hours.focus();
    for (const key of "168") {
      await page.keyboard.press(key);
      await update();
    }
    assert.equal(await hours.inputValue(),"168");
    assert.equal(await focused(),"Interval in hours, 1 to 720");
    assert.equal(await asked(),0);
    // A typed preset selects its button. Any other length stays in the field.
    await page.keyboard.press("Enter");
    await page.getByText("Through Dec 2, 18:00").waitFor();
    assert.deepEqual(await pressed(),["7 d","Avg W ↓"]);
    // The folded list still names hidden plugs with partial history.
    assert.equal((await list()).length,2);
    assert.match(await main(),/Lamp 166 h/);
    assert.equal(await hours.inputValue(),"");
    await hours.pressSequentially("6");
    await page.keyboard.press("Enter");
    await page.getByText("Through Dec 2, 18:25").waitFor();
    assert.deepEqual(await pressed(),["Avg W ↓"]);
    assert.equal((await list())[1],"AC 900 5.40");
    for (const bad of ["0","721","1.5","-3","e"]) {
      await hours.press("Control+a");
      await hours.pressSequentially(bad);
      await page.keyboard.press("Enter");
      await update();
      assert.equal(await hours.getAttribute("aria-invalid"),"true",bad);
      assert.match(await main(),/Enter a whole number from 1 to 720/);
    }
    assert.equal(await asked(),2);
    // An emptied field returns to the interval in use.
    await hours.press("Control+a");
    await hours.press("Backspace");
    await page.keyboard.press("Tab");
    assert.equal(await hours.inputValue(),"6");
    assert.doesNotMatch(await main(),/whole number/);
    // Keyboard only: sort and expand keep focus across updates.
    assert.equal(await focused(),"Sort by name");
    await page.keyboard.press("Space");
    await update();
    assert.equal(await focused(),"Sort by name");
    assert.equal((await list()).length,8);
    await press("Sort by average power");
    assert.equal((await list()).length,2);
    const more = page.getByRole("button",{name:/^Show/});
    await more.focus();
    await page.keyboard.press("Enter");
    await update();
    assert.equal(await focused(),"Show fewer");
    assert.equal(await more.getAttribute("aria-expanded"),"true");
    assert.equal((await list()).length,8);

    // Switching dashboard tabs builds a new card. It keeps the interval, but opens in the default order.
    await press("Sort by name");
    // A changed configuration starts from its own defaults.
    await page.evaluate(() => show({...useConfig,max_plugs:2}));
    assert.deepEqual(await pressed(),["Avg W ↓"]);
    assert.equal(await hours.inputValue(),"6");
    assert.equal((await list()).length,2);
    await page.evaluate(() => show({...useConfig,max_plugs:2,hours:24}));
    assert.deepEqual(await pressed(),["24 h","Avg W ↓"]);
    await page.evaluate(() => show({...useConfig,max_plugs:2,hours:0,sort:"name"}));
    assert.deepEqual(await pressed(),["Now","Name ↑"]);
    // The card still works where the browser blocks storage.
    await page.evaluate(() => {
      window.storage = Object.getOwnPropertyDescriptor(window,"sessionStorage");
      Object.defineProperty(window,"sessionStorage",{configurable:true,get() { throw Error("blocked"); }});
      show({...useConfig,max_plugs:2});
    });
    await press("1 h");
    await page.getByText("Through Dec 2, 18:25").waitFor();
    await page.evaluate(() => Object.defineProperty(window,"sessionStorage",storage));
    console.log("PASS typed intervals, keyboard use, live updates and remembered interval");

    // A finger needs about 40 px, whatever the visible size.
    const small = await page.evaluate(() => [...probe.shadowRoot.querySelectorAll("button,summary")].filter(item => item.checkVisibility() && !item.closest(".day"))
      .map(item => [item.textContent,item.getBoundingClientRect().height - 2 * parseFloat(getComputedStyle(item,"::after").top)]).filter(([,height]) => height < 40));
    assert.deepEqual(small,[]);
    // On a narrow card the field sits under the buttons and still gets its own taps.
    await page.setViewportSize({width:320,height:800});
    assert(await hours.evaluate(el => {
      const box = el.getBoundingClientRect();
      return [1,box.height / 2,box.height - 1].every(y => el.getRootNode().elementFromPoint(box.left + box.width / 2,box.top + y) === el);
    }));
    await page.setViewportSize({width:420,height:900});
    // 18 plugs on one line each, without overflow, in readable colors.
    await page.evaluate(() => {
      window.manyConfig = {...cycleConfig,show_insights:false,hours:0};
      window.manyHass = {...cycleHass,states:Object.fromEntries(Object.entries(cycleHass.states).map(([id,state],i) =>
        [id,id.startsWith("sensor.p") ? {...state,state:String(i * 70)} : id === "sensor.home" ? {...state,state:"30000"} : state])),
        callWS:async request => Object.fromEntries(cycleConfig.plugs.map(({energy},i) => {
          const step = request.period === "hour" ? 3600000 : 300000, rows = [];
          for (let start = Date.parse(request.start_time); start < Date.parse(request.end_time); start += step)
            rows.push({start,end:start+step,sum:500 + (i + 1) * (start - newest) / 3600000 * 0.12});
          return [energy,rows];
        }))};
      show(manyConfig,manyHass);
    });
    // Other loads stays visible next to the first six plugs.
    const rowNames = () => page.evaluate(() => Array.from(probe.shadowRoot.querySelectorAll(".row"),row => row.firstChild.textContent));
    assert.equal((await rowNames()).length,7);
    assert((await rowNames()).includes("Other loads"));
    await press("Show all (18)");
    assert.equal((await page.evaluate(() => probe.shadowRoot.querySelectorAll(".row").length)),19);
    for (const mode of ["light","dark"]) {
      await page.evaluate(dark => {
        document.body.style.cssText = dark ?
          "margin:12px;background:#0b1720;--primary-text-color:#eef7fa;--secondary-text-color:#acc6d5;--card-background-color:#142835;--secondary-background-color:#1e3b4b;--divider-color:#345263;--primary-color:#5ed5be" :
          "margin:12px;background:#eff4f7";
      },mode === "dark");
      for (const name of ["Now","30 d"]) {
        await press(name);
        if (name !== "Now") await page.getByText("Through Dec 2, 18:00").waitFor();
        for (const width of [320,360,500]) {
          await page.setViewportSize({width,height:900});
          const size = await page.evaluate(() => {
            const root = probe.shadowRoot, table = root.querySelector(".table");
            const inside = Array.from(table.querySelectorAll("*")).every(el => el.getBoundingClientRect().right <= table.getBoundingClientRect().right + 1);
            const rgb = text => text.match(/[\d.]+/g).slice(0,3).map(Number);
            const light = color => rgb(color).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
              .reduce((sum,n,i) => sum + n * [0.2126,0.7152,0.0722][i],0);
            const back = light(getComputedStyle(root.querySelector("ha-card")).backgroundColor);
            const contrast = Math.min(...Array.from(root.querySelectorAll("button,.intervals input,.row span,.row b"),el => {
              const text = light(getComputedStyle(el).color);
              return (Math.max(text,back) + 0.05) / (Math.min(text,back) + 0.05);
            }));
            return {inside,contrast,table:table.offsetHeight,overflow:document.documentElement.scrollWidth > innerWidth || root.querySelector("ha-card").scrollWidth > root.querySelector("ha-card").clientWidth,
              buttons:Math.min(...Array.from(root.querySelectorAll("ha-card:not(.cycles) button"),el => el.offsetHeight))};
          });
          const label = [mode,name,width,JSON.stringify(size)].join(" ");
          assert(size.inside && !size.overflow,label);
          assert(size.contrast >= 4.5,label);
          assert(size.buttons >= 24,label);
          // The old two-line rows took about 950 px.
          if (width > 320) assert(size.table < 580,label);
          if (process.env.GALLERY)
            await page.locator(type).screenshot({path:path.join(process.env.GALLERY,["plugs",name.replace(" ",""),mode,width].join("-") + ".png")});
        }
      }
    }
    await press("Show fewer");
    assert.equal((await page.evaluate(() => probe.shadowRoot.querySelectorAll(".row").length)),6);
    console.log("PASS 18 one-line plugs, contrast and widths from 320 px");

    // Other loads of an interval come from the whole-home energy meter, when there is one.
    const withHome = (change = {}, name = "24 h") => page.evaluate(([change,name]) => {
      useRequests.length = 0;
      const complete = useConfig.plugs.filter(p => ["AC 2","Network 2","AC","Network"].includes(p.name));
      show({...useConfig,total_energy:"sensor.home_energy",plugs:complete,max_plugs:2,hours:name === "24 h" ? 24 : 168,...change});
    },[change,name]).then(() => page.getByText(name === "24 h" ? "Through Dec 2, 18:25" : "Through Dec 2, 18:00").waitFor());
    const names = () => page.evaluate(() => Array.from(probe.shadowRoot.querySelectorAll(".row"),row => row.textContent));
    await withHome();
    assert.equal(await page.evaluate(() => useRequests[0].statistic_ids.at(-1)),"sensor.home_energy");
    assert.deepEqual(await names(),["AC90021.60","Other loads57813.87","AC 250012.00"]);
    await press("Sort by name");
    assert.equal((await names()).at(-1),"Other loads57813.87");
    await withHome({},"7 d");
    assert.equal((await names())[1],"Other loads57897.10");
    // Hidden without the meter, with an incomplete plug or home meter, or when plugs exceed it.
    await withHome({total_energy:""});
    assert.doesNotMatch(await main(),/Other loads/);
    await withHome({plugs:await page.evaluate(() => useConfig.plugs)});
    assert.doesNotMatch(await main(),/Other loads/);
    await withHome({plugs:await page.evaluate(() => useConfig.plugs.filter(p => !["Heater","Pump","Lamp"].includes(p.name)))});
    assert.doesNotMatch(await main(),/Other loads/);
    for (const home of [[0,1000],[0,2000,{drop:Date.parse("2026-12-02T14:00:00Z")}]]) {
      await page.evaluate(home => { loads.Home = home; },home);
      await withHome();
      assert.deepEqual(await names(),["AC90021.60","AC 250012.00"]);
    }
    console.log("PASS other loads from the whole-home energy meter");

    // Readings that add up to the total leave no remainder, whatever floating point makes of the sum.
    const live = async total => {
      await page.evaluate(total => {
        const watts = (id, value) => ({[id]:{state:String(value),attributes:{unit_of_measurement:"W"}}});
        show({...useConfig,hours:0,plugs:useConfig.plugs.slice(0,2)},{...useHass,states:{...useHass.states,
          ...watts("sensor.home",total),...watts("sensor.w0",35.1),...watts("sensor.w1",18.3)}});
      },total);
      await press("Now");
      return [await names(),/exceed the total/.test(await main())];
    };
    assert(35.1 + 18.3 > 53.4);
    assert.deepEqual(await live(53.4),[["AC 235 W","Network 218 W","Other loads0 W"],false]);
    assert.deepEqual(await live(53.3),[["AC 235 W","Network 218 W"],true]);
    console.log("PASS live readings equal to the total");

    // An unusual increase is a warning, so it stays when the analysis is hidden.
    await page.evaluate(() => {
      ha.states["sensor.plug0_energy"].attributes.state_class = "total_increasing";
      window.analysisIds = [];
      show({...config,show_insights:false},{...ha,callWS:async request => {
        if (request.types.length > 1) analysisIds.push(...request.statistic_ids);
        return sample({...request,start_time:"2026-11-25T17:00:00.000Z"});
      }});
    });
    for (const name of ["Now","7 d"]) {
      await press(name);
      await page.getByText("Unusually high use").waitFor();
      assert.match(await main(),/Usual daily median 0.90 kWh/);
      assert.doesNotMatch(await main(),/Top energy users|standby|No unusual|plugs with/);
    }
    assert.deepEqual(await page.evaluate(() => analysisIds),await page.evaluate(() => config.plugs.map(p => p.energy)));

    // Hidden sections leave no trace when there is nothing to report.
    const sections = async config => {
      await page.evaluate(config => {
        window.spec = null;
        analysis.length = 0;
        show({...useConfig,show_insights:true,...config});
      },config);
      await page.waitForTimeout(20);
      return [await page.evaluate(() => analysis[0].statistic_ids.length),await page.evaluate(() => !!spec),/Top energy users/.test(await main()),
        /Unusually high/.test(await main())];
    };
    assert.deepEqual(await sections({}),[16,true,true,true]);
    assert.deepEqual(await sections({show_insights:false}),[8,true,false,false]);
    assert.deepEqual(await sections({show_graph:false}),[16,false,true,true]);
    for (const [bad,message] of [[{sort:"size"},/Sort must be/],[{hours:1.5},/from 1 to 720/],[{hours:721},/from 1 to 720/],
        [{total_energy:"sensor.home"},/Choose a kWh sensor/],[{total_energy:"sensor.k0"},/only once/],
        [{hours:"24"},/from 1 to 720/],[{max_plugs:-1},/Plugs before Show all/]]) {
      await page.evaluate(bad => show({...useConfig,...bad}),bad);
      assert.match(await main(),message);
      assert.equal(await page.getByRole("button").count(),0);
    }
    await page.evaluate(() => {
      const states = {...useHass.states,"sensor.home_energy":{state:"1",attributes:{unit_of_measurement:"kWh",state_class:"measurement"}}};
      show({...useConfig,total_energy:"sensor.home_energy"},{...useHass,states});
    });
    assert.match(await main(),/cumulative/);
    // The editor writes only the settings that differ from the defaults.
    await page.evaluate(() => {
      const next = probe.constructor.getConfigElement();
      next.setConfig(useConfig);
      next.hass = useHass;
      next.addEventListener("config-changed",e => { window.result = e.detail.config; });
      probe.replaceWith(next);
    });
    const edited = async () => {
      await page.getByRole("button",{name:"Apply settings"}).click();
      return page.evaluate(() => { const {total,plugs,...rest} = result; return rest; });
    };
    await page.getByLabel("Sort by").selectOption("name");
    await page.getByLabel(/^Interval in hours/).fill("48");
    await page.getByLabel(/^Plugs before Show all/).fill("0");
    await page.getByLabel(/^Show rankings and standby/).check();
    await page.getByLabel(/^Show the daily/).uncheck();
    await page.getByLabel(/^Whole-home energy/).selectOption("sensor.home_energy");
    assert.deepEqual(await edited(),{total_energy:"sensor.home_energy",sort:"name",hours:48,max_plugs:0,show_graph:false});
    await page.getByLabel(/^Interval in hours/).fill("800");
    assert(await page.getByRole("button",{name:"Apply settings"}).isDisabled());
    await page.getByLabel(/^Interval in hours/).fill("");
    await page.getByLabel(/^Plugs before Show all/).fill("");
    await page.getByLabel("Sort by").selectOption("");
    await page.getByLabel(/^Whole-home energy/).selectOption("");
    await page.getByLabel(/^Show the daily/).check();
    assert.deepEqual(await edited(),{});
    console.log("PASS section options, invalid settings and editor fields");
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
