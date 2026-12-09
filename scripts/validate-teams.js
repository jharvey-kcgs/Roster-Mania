// Usage: node scripts/validate-teams.js
// Checks data-src/worlds-teams.json (years > region > teamId) and prints coverage.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, process.argv[2] || 'data-src/worlds-teams.json'), 'utf8'));
const REGIONS = ['NA', 'EU', 'KR', 'CN', 'LCP', 'BR'];
const ROLES = ['Top', 'Jungle', 'Mid', 'ADC', 'Support'];
const FINISHES = ['PlayIns', 'Groups', 'Swiss', 'Quarterfinals', 'Semifinals', 'Finalist', 'Champion'];
const errors = [], warnings = [], counts = {};
for (const [year, regions] of Object.entries(data.years || {})) {
  const y = Number(year);
  if (!(y >= 2011 && y <= 2026)) errors.push(`year ${year}: must be 2011-2026`);
  for (const [region, teams] of Object.entries(regions)) {
    if (!REGIONS.includes(region)) errors.push(`${year}/${region}: region must be one of ${REGIONS.join(', ')}`);
    for (const [id, t] of Object.entries(teams)) {
      const where = `${year}/${region}/${id}`;
      counts[region] = (counts[region] || 0) + 1;
      if (!t.name) errors.push(`${where}: missing name`);
      if (t.worldsFinish && !FINISHES.includes(t.worldsFinish)) errors.push(`${where}: bad worldsFinish`);
      const players = t.players || [];
      ROLES.forEach((r) => {
        const n = players.filter((p) => p.role === r).length;
        if (n !== 1) errors.push(`${where}: needs exactly one ${r} (found ${n})`);
      });
      players.forEach((p) => {
        if (!p.username) errors.push(`${where}: player missing username`);
        if (p.rating != null && (p.rating < 60 || p.rating > 99)) errors.push(`${where}: ${p.username} rating outside 60-99`);
      });
      if (!t.logo) warnings.push(`${where}: no logo (monogram will show)`);
      else if (!fs.existsSync(path.join(root, 'assets/images/teams', t.logo))) warnings.push(`${where}: logo file not found (${t.logo})`);
    }
  }
}
console.log('Team-years per region:', REGIONS.map((r) => `${r} ${counts[r] || 0}`).join(' | '));
warnings.slice(0, 15).forEach((w) => console.log('warn:', w));
if (warnings.length > 15) console.log(`...and ${warnings.length - 15} more warnings`);
errors.forEach((e) => console.log('ERROR:', e));
process.exit(errors.length ? 1 : 0);
