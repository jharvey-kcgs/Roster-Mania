// Bumps the user-facing app version in version.json.
//
//   node scripts/bump-version.js            -> patch (0.1.0 -> 0.1.1)
//   node scripts/bump-version.js minor      -> minor (0.1.1 -> 0.2.0)
//   node scripts/bump-version.js major      -> major (0.2.0 -> 1.0.0)
//   node scripts/bump-version.js 2.0.0      -> set an exact version
//
// The build NUMBER is separate: EAS increments that itself (autoIncrement).

const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'version.json');
const arg = (process.argv[2] || 'patch').trim();

const current = JSON.parse(fs.readFileSync(file, 'utf8')).version;
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(current);
if (!match) {
  console.error(`version.json has an invalid version: "${current}" (expected x.y.z)`);
  process.exit(1);
}

let [major, minor, patch] = match.slice(1).map(Number);
let next;

if (arg === 'patch') {
  next = `${major}.${minor}.${patch + 1}`;
} else if (arg === 'minor') {
  next = `${major}.${minor + 1}.0`;
} else if (arg === 'major') {
  next = `${major + 1}.0.0`;
} else if (/^\d+\.\d+\.\d+$/.test(arg)) {
  next = arg;
} else {
  console.error(`Unknown argument "${arg}". Use patch, minor, major, or an exact x.y.z.`);
  process.exit(1);
}

fs.writeFileSync(file, JSON.stringify({ version: next }, null, 2) + '\n');
console.log(`version: ${current} -> ${next}`);
