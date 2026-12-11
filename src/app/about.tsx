import { ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';

import { Text } from '@/components/AppText';
import { colors } from '@/theme/colors';

// FAQ entries are added as each user-facing feature lands.
const FAQ: { q: string; a: string }[] = [
  {
    q: 'How do I play?',
    a: 'Tap How to Play on the home screen for a step-by-step walkthrough. In short: pick a region, draft five players from past Worlds teams, play the season (every game starts with a champion draft), win the double-elimination playoffs, and try to win Worlds.',
  },
  {
    q: 'Which teams and years are in the game?',
    a: 'Every team that has played at Worlds from 2014 to 2026, grouped by region. Teams from the earliest years (2011 to 2013) are not included yet.',
  },
  {
    q: 'How are players rated?',
    a: 'Each player gets a rating from 60 to 99 based on their stats compared with other players in the same role and year, plus a small bonus for how far their team went at Worlds. That keeps different eras fair. The numbers are hidden while you draft, so you pick using what you know about the players; they are revealed when your roster is complete. Settings has an optional Rating hints switch that shows a tier from S to D.',
  },
  {
    q: 'Do I lose my run if I close the app?',
    a: 'No. Your run is saved automatically after every pick, game and series, and a Continue Run button appears on the home screen. You can keep one run going in each region at the same time (say LCK and LEC) and switch between them from the Continue Run screen. The roster draft is saved too, including your rerolls left and a team you have already picked, so closing the app does not change your options. A run that has ended (missed the playoffs, or finished Worlds) is not kept; a run that has qualified for Worlds stays saved until Worlds is over.',
  },
  {
    q: 'What is the map in the match viewer?',
    a: 'A minimap that shows what the text is describing. Your ten champions hold lanes, push and defend towers, fall back when the base is sieged, and contest the dragon, Baron and other objectives, shown by their icons; fallen turrets fade. A game can only end by destroying the Nexus, which means breaking down a lane to its inhibitor turret, hitting a second lane, and taking both Nexus turrets first (6 to 11 towers). The text under it only shows the key moments, and the full timeline is on the recap.',
  },
  {
    q: 'Do objectives change who wins?',
    a: 'Yes, within limits. Your draft sets the odds, and the game then plays out. Void Grubs, the Rift Herald, drakes, Baron and the Elder Dragon each give the team that takes them a real advantage (Baron lasts 3 minutes, Elder 2:30 with an execute). A team that is ahead snowballs, and a team that is behind can still turn it around with a good Baron or Elder, but one objective will not flip a game by itself.',
  },
  {
    q: 'Is Roster Mania free?',
    a: 'Yes, and it will stay free. No ads, no purchases, no accounts.',
  },
  {
    q: 'Does it collect my data?',
    a: 'No. The app makes no network requests. Your run history and settings stay on your device.',
  },
  {
    q: 'Where does the data come from?',
    a: 'Player statistics come from Oracle’s Elixir, and team logos from Liquipedia. Champion names and each player’s champion history come from Oracle’s Elixir too, and champion icons come from Riot’s Data Dragon. Team names and logos belong to their respective owners. All of it is bundled in the app.',
  },
  {
    q: 'Is this an official Riot Games app?',
    a: 'No. It is an unofficial fan project. See the disclaimer below.',
  },
];

export default function AboutScreen() {
  const version = Constants.expoConfig?.version ?? 'unknown';
  const variant = Constants.expoConfig?.extra?.variant === 'store' ? 'Release' : 'UAT';

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.heading}>ROSTER MANIA</Text>
        <Text style={styles.body}>
          Draft a five-player roster from past Worlds teams, play a season with a full champion draft
          before every game, and try to win Worlds. Every run ends somewhere. Then start again.
        </Text>
        <Text style={styles.muted}>
          Version {version} ({variant})
        </Text>
      </View>

      {FAQ.map((item) => (
        <View key={item.q} style={styles.card}>
          <Text style={styles.question}>{item.q}</Text>
          <Text style={styles.body}>{item.a}</Text>
        </View>
      ))}

      <View style={styles.card}>
        <Text style={styles.question}>Disclaimer</Text>
        <Text style={styles.body}>
          Roster Mania isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of
          Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot
          Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 8,
  },
  heading: { fontSize: 28, fontWeight: 'bold', letterSpacing: 2, color: colors.accent },
  question: { fontSize: 20, fontWeight: 'bold' },
  body: { fontSize: 18 },
  muted: { fontSize: 16, color: colors.textMuted },
});
