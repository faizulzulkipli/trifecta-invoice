// Saved settings written by the first-run setup page (data/config.json).
// An environment variable always wins over this file.
const fs = require('fs');
const path = require('path');

const DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DIR, 'config.json');

function load() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch (e) { return {}; }
}
function save(obj) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(obj, null, 2), { mode: 0o600 });
}
module.exports = { load, save, FILE };
