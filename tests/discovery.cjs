const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const card = JSON.parse(fs.readFileSync(0, "utf8"));
function render(name, states) {
  const expression = card[name];
  assert.ok(expression.startsWith("${") && expression.endsWith("}"));
  const value = vm.runInNewContext(expression.slice(2, -1), { states }, { timeout: 1000 });
  return JSON.parse(JSON.stringify(value));
}

const states = {
  "sensor.inverter_load_power": { state: "721" },
  "sensor.shellyplug_a_power": { state: "unavailable" },
  "sensor.shellyplug_b_power": { state: "175" },
  "sensor.shellyplug_c_power": { state: "260", attributes: { friendly_name: "Office Power" } },
  "sensor.shellyplug_c_energy": { state: "12" },
  "sensor.unrelated_power": { state: "1000" },
};
const nodes = render("nodes", states);
assert.deepEqual(nodes.map(n => n.id), [
  "sensor.inverter_load_power", "sensor.shellyplug_c_power", "sensor.shellyplug_b_power",
  "sensor.shellyplug_a_power", "plug_other"
]);
assert.equal(nodes[1].name, "Office");
assert.equal(nodes.at(-1).type, "remaining_parent_state");
assert.deepEqual(render("links", states), nodes.slice(1).map(n => ({
  source: nodes[0].id, target: n.id
})));
assert.equal(render("height", {}), 360);
assert.equal(render("nodes", {}).length, 2);
for (let i = 0; i < 17; i++) states["sensor.shellyplug_" + i + "_power"] = { state: "0" };
assert.equal(render("height", states), 1130);
assert.equal(render("links", states).length, 21);
console.log("PASS discovery filtering, sorting, missing readings, labels and resizing");
