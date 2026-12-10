import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { ChampionIcon } from '@/components/ChampionIcon';
import { LaneIcon } from '@/components/LaneIcon';
import { DRAFT_STEPS } from '@/engine/draft';
import { clearSpectate, useSpectate } from '@/state/spectate';
import { colors } from '@/theme/colors';
import { SIDE_COLOR } from '@/theme/sides';
import { ROLES, type Role } from '@/types/run';
import type { Side } from '@/types/season';

const STEP_MS = 1000; // 20 steps, about 20 seconds

type DraftEvent = { kind: 'ban' | 'pick'; side: Side; champion: string; role?: Role };

// Replay of an AI-vs-AI champion draft: bans and picks appear in the real order.
export default function SpectateDraftScreen() {
  const router = useRouter();
  const spec = useSpectate();
  const [step, setStep] = useState(0);
  const token = spec?.token;

  const events: DraftEvent[] = useMemo(() => {
    if (!spec) return [];
    const used = { ban: { blue: 0, red: 0 }, pick: { blue: 0, red: 0 } };
    return DRAFT_STEPS.map((s) => {
      const i = used[s.kind][s.side]++;
      if (s.kind === 'ban') return { kind: 'ban', side: s.side, champion: spec.draft.bans[s.side][i] };
      const p = spec.draft.picks[s.side][i];
      return { kind: 'pick', side: s.side, champion: p.champion, role: p.role };
    });
  }, [spec]);

  useEffect(() => {
    setStep(0);
  }, [token]);

  useEffect(() => {
    if (!events.length || step >= events.length) return;
    const id = setTimeout(() => setStep((s) => s + 1), STEP_MS);
    return () => clearTimeout(id);
  }, [step, events.length]);

  if (!spec) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Nothing to watch.</Text>
        <AppButton label="BACK" onPress={() => router.back()} />
      </View>
    );
  }

  const shown = events.slice(0, step);
  const done = step >= events.length;
  const side: Side[] = ['blue', 'red'];
  const last = shown[shown.length - 1];

  const bansOf = (s: Side) => shown.filter((e) => e.kind === 'ban' && e.side === s);
  const pickAt = (s: Side, r: Role) => shown.find((e) => e.kind === 'pick' && e.side === s && e.role === r);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>
        {spec.label} · Game {spec.gameNumber} of {spec.gameCount}
      </Text>
      <Text style={styles.status}>
        {done
          ? 'DRAFT COMPLETE'
          : last
            ? `${spec.names[last.side].toUpperCase()} ${last.kind === 'ban' ? 'BANS' : 'PICKS'} ${last.champion.toUpperCase()}`
            : 'DRAFT STARTING…'}
      </Text>

      <View style={styles.bans}>
        {side.map((s) => (
          <View key={s} style={styles.banRow}>
            <Text style={[styles.banLabel, { color: SIDE_COLOR[s] }]}>Bans</Text>
            <View style={styles.banIcons}>
              {bansOf(s).map((e) => (
                <ChampionIcon key={e.champion} champion={e.champion} size={30} />
              ))}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.cols}>
        {side.map((s) => (
          <View key={s} style={styles.col}>
            <Text style={[styles.colTitle, { color: SIDE_COLOR[s] }]} numberOfLines={1} adjustsFontSizeToFit>
              {spec.names[s]}
            </Text>
            {ROLES.map((r) => {
              const p = spec.draft.players[s].find((x) => x.role === r);
              const pick = pickAt(s, r);
              return (
                <View key={r} style={styles.slot}>
                  {pick ? <ChampionIcon champion={pick.champion} size={30} /> : <LaneIcon role={r} size={26} />}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.slotName}>
                      {p?.handle}
                    </Text>
                    <Text numberOfLines={1} style={[styles.slotChamp, !pick && styles.muted]}>
                      {pick?.champion ?? '—'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        ))}
      </View>

      {done ? (
        <AppButton label="WATCH MATCH" onPress={() => router.replace('/play/match')} />
      ) : (
        <AppButton variant="secondary" label="SKIP DRAFT" onPress={() => setStep(events.length)} />
      )}
      <AppButton
        variant="secondary"
        label="BACK"
        onPress={() => {
          clearSpectate();
          router.back();
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { padding: 16, gap: 14 },
  muted: { fontSize: 16, color: colors.textMuted },
  status: { fontSize: 20, fontWeight: 'bold', letterSpacing: 1, textAlign: 'center' },
  bans: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10, gap: 8 },
  banRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34 },
  banLabel: { width: 44, fontSize: 14, fontWeight: 'bold' },
  banIcons: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  cols: { flexDirection: 'row', gap: 10 },
  col: { flex: 1, gap: 6 },
  colTitle: { fontSize: 16, fontWeight: 'bold' },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, borderRadius: 8, padding: 6 },
  slotName: { fontSize: 15, fontWeight: 'bold' },
  slotChamp: { fontSize: 13 },
});
