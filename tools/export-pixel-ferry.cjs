#!/usr/bin/env node
// Offline deterministic export using the same generator functions as the Web workbench.
// Default is read-only verification; --out must name a new directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'image-tools');
const args = process.argv.slice(2);
if (args.length && !(args.length === 1 && args[0] === '--check') && !(args.length === 2 && args[0] === '--out')) {
  throw new Error('Usage: node tools/export-pixel-ferry.cjs [--check | --out NEW_DIRECTORY]');
}

// These modules only define generator functions; no browser events are dispatched.
// Keep the dependency order consistent with app.html.
global.window = globalThis;
global.addEventListener = () => {};
for (const name of ['icons', 'site-utilities', 'site-templates', 'site-admin', 'site-analytics', 'site-delivery', 'site-offers', 'site-url', 'site-builder', 'tools']) {
  require(path.join(root, 'js', name + '.js'));
}
const config = JSON.parse(fs.readFileSync(path.join(root, 'content/pixel-ferry.json'), 'utf8'));
assert.deepEqual(Object.keys(config).sort(), ['ga4MeasurementId', 'searchConsoleVerification']);
const draft = global.QuestSiteBuilder.imageStarter();
draft.domain = 'https://yuanqingsong2024.github.io/gefei-quest/image-tools/';
draft.analytics = {
  ga4: !!config.ga4MeasurementId,
  measurement: config.ga4MeasurementId,
  gsc: !!config.searchConsoleVerification,
  verification: config.searchConsoleVerification,
};
const files = global.QuestTools.files(draft);
const names = files.map(f => f.name);
assert.equal(new Set(names).size, names.length, 'Duplicate export paths');
assert(names.every(name => /^[a-z0-9.-]+(?:\/[a-z0-9.-]+)*$/.test(name) && name.split('/').every(part => part !== '.' && part !== '..')), 'Unsafe export path');
if (args[0] === '--out') {
  const out = path.resolve(args[1]);
  // Refuse to overwrite a previous export or the tracked site.
  fs.mkdirSync(out);
  for (const file of files) {
    const dest = path.join(out, file.name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, file.text, { flag: 'wx' });
  }
  console.log(`Exported ${files.length} files to ${out}`);
} else {
  const actual = fs.readdirSync(source, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => path.relative(source, path.join(entry.parentPath ?? entry.path, entry.name))).sort();
  assert.deepEqual(actual, names.sort(), 'Tracked file list and generated file list differ');
  for (const file of files) {
    assert(fs.readFileSync(path.join(source, file.name)).equals(Buffer.from(file.text)), `Generated content differs: ${file.name}`);
  }
  console.log(`Verified ${files.length} generated files byte-for-byte.`);
}
