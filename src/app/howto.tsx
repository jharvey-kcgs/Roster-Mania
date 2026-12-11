import { ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/AppText';
import { colors } from '@/theme/colors';

// Keep this screen in step with the game: when a step is built, flip its
// `ready` flag to true. (README, "Docs to update when something changes".)
type Step = { title: string; body: string; ready: boolean };

const STEPS: Step[] = [
  {
    title: 'Pick a region',
    body:
      'Choose one of six regions: North America, Europe, Korea, China, Asia-Pacific or Brazil. ' +
      'Your whole run happens in that region, and every team you draft from has been to Worlds.',
    ready: true,
  },
  {
    title: 'Draft your roster',
    body:
      'You build a five-player roster in five draws, and you choose the order. ' +
      'Each draw shows three team cards from past years, such as MAD Lions 2021. Every card shows the ' +
      'team, the year and all five starters with their lane icons. Tap the team you ' +
      'like and you are locked into it: there is no going back to the list, so pick one of its five ' +
      'starters for any role you still need (a Mid first and a Jungle next is fine; filled roles are dimmed). ' +
      'After each pick you get three new teams. Don\'t like the three on offer? You have 3 rerolls for the ' +
      'whole draft, so use them wisely.',
    ready: true,
  },
  {
    title: 'Know your ratings',
    body:
      'Every player is rated from 60 to 99 for their own year and role, so a star from 2014 and a star ' +
      'from 2025 compete on even terms. The numbers are hidden while you draft: you choose using what you ' +
      'know about the players. (Settings has an optional Rating hints switch that shows a tier from S to D.) ' +
      'When your roster is complete you see every rating, your team rating, and a chemistry bonus if any of ' +
      'your players were teammates.',
    ready: true,
  },
  {
    title: 'Play the regional season',
    body:
      'Your roster plays a season of best-of-three series against randomly built squads from your region: each opponent is five players from random Worlds teams, ' +
      'so everyone starts on an even footing. ' +
      'The number of series matches the real league: for example 7 in North America and 26 in Korea. ' +
      'Each series is a Season Hub visit: see your next opponent, then play it, or simulate it to save time ' +
      '(handy in a 26-series Korean season). Finish in the top spots of the standings to reach the playoffs. ' +
      '(The playoffs themselves are coming soon; for now a season ends with the standings.)',
    ready: true,
  },
  {
    title: 'Draft champions before every game',
    body:
      'Before every game you take part in a pro-style champion draft. Bans are automatic. You pick your ' +
      'champions and the other side picks theirs. With Fearless draft on (the default), a champion played in one game of a series ' +
      'is locked for the rest of that series, for both sides. A gold Fearless Bans box at the top of the draft screen lists them game by game, ' +
      'with icons, yours and theirs side by side in lane order from Top to Support. Your players play best on champions they were good ' +
      'on that year, so picks matter. Filter by role or type in the search box, tap a champion, then choose which of your players takes it. ' +
      'After the draft you can watch the game play out (speed it up or skip ahead); banners flash for Aces, Pentakills, Baron and Elder. When it ends you stay on the ' +
      'map until you tap View Recap, which shows your win chance, every player’s kills, deaths and ' +
      'assists, and the full game timeline. After a best-of series you also get a Series Recap with every game and the Player of the Series.',
    ready: true,
  },
  {
    title: 'Win the playoffs',
    body:
      'The top teams of the season (6 in the smaller leagues, 8 in the bigger ones) play a double-elimination ' +
      'bracket: you can lose one best-of-five and still fight on through the lower bracket, but a second loss ' +
      'ends your run. Your final placement decides ' +
      'Worlds: the top 3 qualify from North America, Europe and Asia-Pacific, the top 4 from Korea and China, ' +
      'and the top 2 from Brazil. A higher placement means a better start at Worlds. You can play every ' +
      'series or simulate it.',
    ready: true,
  },
  {
    title: 'Go to Worlds',
    body:
      '19 teams: 3 each from North America, Europe and Asia-Pacific, 4 each from Korea and China, 2 from ' +
      'Brazil. The other teams are random squads, just like yours. The Play-Ins are 4 teams (one each from ' +
      'NA, EU, Asia-Pacific and Brazil) in a best-of-three double-elimination bracket, and one advances. ' +
      'The Swiss stage has 16 teams: best-of-one, but best-of-three when a team is one win from advancing ' +
      'or one loss from going out. Three wins advance, three losses are out, and 8 teams move on to a ' +
      'best-of-five double-elimination Knockout. Win it all and you’re champion. Worlds starts at the ' +
      'very first Play-In game, even if you are not in it, and nothing is skipped unless you skip it: see ' +
      'both rosters, then watch the bans, picks and match, skip a game, or skip the rest of the stage ' +
      '(Play-Ins, Swiss or Knockout) without touching the next one.',
    ready: true,
  },
  {
    title: 'Play or sim, your call',
    body:
      'Every series is optional. Play game 1 yourself, then tap SIM REST OF SERIES to skip the rest, or ' +
      'sim a whole series from the draft screen or the hub. Mix and match as you like.',
    ready: true,
  },
  {
    title: 'Every run ends somewhere',
    body:
      'Win or lose, your run is saved on the home screen with where it ended, such as ' +
      '“Lost in Playoffs” or “Champion”. Then start again with a new region or a new draft.',
    ready: true,
  },
];

export default function HowToPlayScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.intro}>
        Draft a roster from past Worlds teams, play a season, and try to win Worlds.
      </Text>

      {STEPS.map((step, i) => (
        <View key={step.title} style={styles.card}>
          <View style={styles.row}>
            <View style={styles.number}>
              <Text style={styles.numberText}>{i + 1}</Text>
            </View>
            <Text style={styles.title}>{step.title}</Text>
          </View>
          <Text style={styles.body}>{step.body}</Text>
          <Text style={[styles.pill, step.ready ? styles.pillReady : styles.pillSoon]}>
            {step.ready ? 'PLAYABLE NOW' : 'COMING SOON'}
          </Text>
        </View>
      ))}

      <Text style={styles.footnote}>
        Roster Mania is still being built. Steps marked Coming Soon describe how the game will work.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  intro: { fontSize: 20, color: colors.textMuted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  number: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: { fontSize: 18, fontWeight: 'bold', color: colors.accentText },
  title: { flex: 1, fontSize: 22, fontWeight: 'bold' },
  body: { fontSize: 18 },
  pill: { fontSize: 13, fontWeight: 'bold', letterSpacing: 1.5 },
  pillReady: { color: colors.accent },
  pillSoon: { color: colors.textMuted },
  footnote: { fontSize: 16, color: colors.textMuted, textAlign: 'center', marginTop: 4 },
});
