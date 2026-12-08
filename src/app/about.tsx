import { ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';

import { Text } from '@/components/AppText';
import { colors } from '@/theme/colors';

// FAQ entries are added as each user-facing feature lands.
const FAQ: { q: string; a: string }[] = [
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
    a: 'Teams, players and ratings are based on publicly available esports statistics. Champion names and icons come from Riot Games’ public Data Dragon. All of it is bundled in the app.',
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
