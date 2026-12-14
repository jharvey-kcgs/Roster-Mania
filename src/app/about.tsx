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
    a: 'Every team that has played at Worlds from 2014 to 2026, grouped by region. Teams from 2011 to 2013 are not included, because there are no stats to rate those players from.',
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
    q: 'Can I reroll the teams in the roster draft?',
    a: 'Yes, you get 3 rerolls for the whole draft, not per draw. A reroll swaps the three teams on offer for three others. Once you tap a team you are locked into it and must pick one of its players, and there is no going back. Your rerolls and picks are saved, so closing the app does not refresh them.',
  },
  {
    q: 'What is Fearless draft?',
    a: 'With Fearless draft on (the default, in Settings), a champion picked in any game of a series is locked for both teams for the rest of that series. Bans do not lock, and it resets for each new series. The draft screen lists the locked champions game by game.',
  },
  {
    q: 'What is the map in the match viewer?',
    a: 'A minimap that shows what the text is describing. Your ten champions hold lanes, push and defend towers, fall back when the base is sieged, and contest the dragon, Baron and other objectives, shown by their icons; fallen turrets fade. A game can only end by destroying the Nexus, which means breaking down a lane to its inhibitor turret, hitting a second lane, and taking both Nexus turrets first (6 to 11 towers). The text under it only shows the key moments, and the full timeline is on the recap.',
  },
  {
    q: 'Do objectives change who wins?',
    a: 'Yes, within limits. Your draft sets the odds, and the game then plays out. Void Grubs, the Rift Herald, drakes, Baron and the Elder Dragon each give the team that takes them a real advantage (Baron lasts 3 minutes, Elder 2:30 with an execute). A team that is ahead snowballs, and a team that is behind can still turn it around with a good Baron or Elder, but one objective will not flip a game by itself. Baron and Elder belong to the champions that were alive when it was taken: a champion who dies loses the buff, so the advantage shrinks as the team loses players. A team that wins a fight and wipes out the other side usually takes an objective that is up, or a tower, while the others are dead. Baron and Elder are all-in: the team that goes takes all five players, and the other side either fights for it at the pit or splits to take a Dragon or a tower. A team that is far behind is more likely to skip the fight and look for standing gold. Teams also pick by what is up: Elder, then Baron, then Herald or Grubs, then Dragon, and they farm and push towers when nothing is on the map. A team that is ahead fights for objectives to keep its lead; a team that is behind avoids risky fights and looks for safe gold.',
  },
  {
    q: 'How long is a game, and can I skip it?',
    a: 'Every game plays in the same real time whatever its length: about two minutes at 1x and one minute at 2x. You can skip to the recap at any time, or turn on Always skip in Settings. After a best-of series, the Series Recap lists every game with its Player of the Game and the Player of the Series. Any series can also be simulated after any game.',
  },
  {
    q: 'Are the ratings a judgement of real players?',
    a: 'No. Ratings are a game mechanic. They are calculated from public statistics relative to each player’s own year and role, so that every era plays fairly, and they are not an assessment of any real player’s ability or worth. Results, drafts and brackets are simulated.',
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
    a: 'Player statistics come from Oracle’s Elixir, and team logos from Liquipedia. Champion names and each player’s champion history come from Oracle’s Elixir too, and champion icons come from Riot’s Data Dragon. Team names and logos belong to their respective owners. All of it is bundled in the app. Riot-owned art (champion and role icons, the map and objective art) is shown only inside the game, and no Riot logos are used.',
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
          Roster Mania was created under Riot Games&apos; &quot;Legal Jibber Jabber&quot; policy using assets owned by
          Riot Games. Riot Games does not endorse or sponsor this project.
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
