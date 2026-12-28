const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const {pathToFileURL} = require("node:url");

async function run() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({offline: true, viewport: {width: 1180, height: 880}});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", req => { if (/^https?:/.test(req.url())) errors.push("external request"); });
    await page.goto(pathToFileURL(path.resolve(__dirname, "../setup.html")).href);
    const policy = await page.locator("meta[http-equiv]").getAttribute("content");
    assert.equal((policy.match(/sha256-/g) || []).length, 2);
    assert(!policy.includes("unsafe-inline"));
    assert(policy.includes("default-src 'none'"));
    const read = () => page.locator("#preview").inputValue();
    const enabled = () => page.locator("#download").isEnabled();
    const output = async () => {
      const result = {};
      for (const filename of await page.locator("#file option").allTextContents()) {
        await page.selectOption("#file", filename);
        assert(await enabled(), await page.locator("#status").textContent());
        const download = page.waitForEvent("download");
        await page.click("#download");
        const item = await download;
        assert.equal(item.suggestedFilename(), filename);
        result[filename] = fs.readFileSync(await item.path(), "utf8");
        assert.equal(result[filename], await read());
      }
      return result;
    };
    assert(await enabled(), JSON.stringify(errors));
    if (process.env.SETUP_SCREENSHOT) await page.screenshot({path: process.env.SETUP_SCREENSHOT, fullPage: true});
    const defaults = await output();
    await page.setViewportSize({width: 360, height: 760});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.fill("#power", "sensor.office_power");
    assert(!(await enabled()) && (await read()) === "");
    await page.fill("#power", "sensor.home_watts");
    await page.fill("#energy", "sensor.home_kwh");
    for (let i = 0; i < 4; i++) await page.locator(".row button").first().click();
    assert(!(await enabled()));
    await page.click("#add");
    await page.fill(".name", 'Lab: "A" #1 <b>');
    await page.fill(".power", "switch.lab");
    await page.fill(".energy", "sensor.lab_energy");
    assert(!(await enabled()));
    await page.fill(".power", "sensor.lab_power");
    const custom = await output();
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({defaults, custom}));
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
