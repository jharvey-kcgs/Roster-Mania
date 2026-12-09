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
      'team, the year and all five starters with their lane icons. Tap any player on any card whose ' +
      'role you still need (he turns gold), then press the draft button. You can take a Mid first and a ' +
      'Jungle next, whatever you like. Roles you have already filled are dimmed. After each pick you ' +
      'get three new teams.',
    ready: true,
  },
  {
    title: 'Know your ratings',
    body:
      'Every player is rated from 60 to 99 for their own year and role, so a star from 2014 and a star ' +
      'from 2025 compete on even terms. Players who have played together get a small bonus, ' +
      'so a roster of teammates can beat a roster of strangers.',
    ready: false,
  },
  {
    title: 'Play the regional season',
    body:
      'Your roster plays a season of best-of-three series against random teams from your region. ' +
      'The number of series matches the real league: for example 7 in North America and 26 in Korea. ' +
      'Finish high enough and you reach the playoffs.',
    ready: false,
  },
  {
    title: 'Draft champions before every game',
    body:
      'Before every game you take part in a pro-style champion draft. Bans are automatic. You pick your ' +
      'champions and the other side picks theirs. Your players play best on champions they were good ' +
      'on that year, so picks matter.',
    ready: false,
  },
  {
    title: 'Win the playoffs',
    body:
      'The playoffs are single-elimination, best-of-five. Finish in your region’s Worlds spots ' +
      'to qualify. The better your placement, the better your start at Worlds.',
    ready: false,
  },
  {
    title: 'Go to Worlds',
    body:
      'Worlds has three stages: Play-Ins (best-of-three), the Swiss stage (best-of-one, with a ' +
      'best-of-three when a team is one game from advancing or going out), and the Knockouts ' +
      '(best-of-five). Win it all and you’re champion.',
    ready: false,
  },
  {
    title: 'Every run ends somewhere',
    body:
      'Win or lose, your run is saved on the home screen with where it ended, such as ' +
      '“Lost in Playoffs” or “Champion”. Then start again with a new region or a new draft.',
    ready: false,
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
