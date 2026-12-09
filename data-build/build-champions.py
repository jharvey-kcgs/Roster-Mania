"""Builds data-src/champion-stats.json from Oracle's Elixir CSVs.

Run on a machine that has the yearly CSVs (path = first argument, default
the folder this script was first run in):
  python scripts/data-build/build-champions.py <csv-folder> [worlds-teams.json]

Output: the champion list, each champion's usual role, and for every player
on a Worlds team that year, the champions they played (games, wins). The game
uses this for champion comfort and for the AI opponent's picks.
"""
import csv, glob, re, json, collections, sys, os

folder = sys.argv[1] if len(sys.argv) > 1 else '/mnt/user-data/uploads/'
teams_path = sys.argv[2] if len(sys.argv) > 2 else 'data-src/worlds-teams.json'
OUT = 'data-src/champion-stats.json'
POS = {'top': 'top', 'jng': 'jungle', 'mid': 'mid', 'bot': 'adc', 'sup': 'support'}
TOP_N = 10

def slug(s):
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', s.lower()))

worlds = json.load(open(teams_path, encoding='utf-8'))
wanted = collections.defaultdict(set)  # year -> player slugs
for y, regions in worlds['years'].items():
    for reg, teams in regions.items():
        for tid, t in teams.items():
            for p in t['players']:
                wanted[int(y)].add(slug(p['username']))

files = {}
for f in glob.glob(os.path.join(folder, '*LoL_esports_match_data*.csv')):
    m = re.search(r'(20\d\d)_LoL', os.path.basename(f))
    if m: files[int(m.group(1))] = f

players = {}
champ_roles = collections.defaultdict(collections.Counter)
champ_games = collections.Counter()
for y in sorted(files):
    if y not in wanted: continue
    per = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0]))
    for r in csv.DictReader(open(files[y], encoding='utf-8', errors='replace')):
        pos = POS.get(r['position'])
        c = r['champion']
        if not pos or not c: continue
        champ_roles[c][pos] += 1
        champ_games[c] += 1
        s = slug(r['playername'])
        if s in wanted[y]:
            e = per[s][c]
            e[0] += 1
            e[1] += 1 if r['result'] == '1' else 0
    for s, cs in per.items():
        top = sorted(cs.items(), key=lambda kv: -kv[1][0])[:TOP_N]
        players[f'{y}|{s}'] = {c: v for c, v in top}

# keep champions with a meaningful sample so the pick list is not full of one-offs
champs = sorted(c for c, n in champ_games.items() if n >= 15)
roles = {c: champ_roles[c].most_common(1)[0][0] for c in champs}
out = {'schemaVersion': 1, 'champions': champs, 'roles': roles,
       'plays': {c: champ_games[c] for c in champs},
       'players': {k: {c: v for c, v in d.items() if c in roles} for k, d in players.items()}}
json.dump(out, open(OUT, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
tot = sum(len(v) for v in wanted.values())
print(f'champions {len(champs)}; player-years with data {len(players)} of {tot}; size {os.path.getsize(OUT)//1024} KB')
