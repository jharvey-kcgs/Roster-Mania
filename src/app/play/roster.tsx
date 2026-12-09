import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { TeamCard } from '@/components/TeamCard';
import { REGIONS } from '@/data/regions';
import { ALL_TEAMS, getTeamsForRegion } from '@/data/teams';
import { drawTeams } from '@/engine/rosterDraw';
import { colors } from '@/theme/colors';
import { ROLES, ROLE_LABELS, type Role, type RunPlayer } from '@/types/run';
import type { TeamEntry } from '@/types/team';

// Roster draft: five draws in a fixed order (Top, Jungle, Mid, ADC, Support).
// Each draw shows three different team-years; tapping a card takes that
// team's player for the role being drafted.
//
// Teams come from the bundled Worlds JSON (src/data/teams.ts), filtered to the
// region picked on the map.
export default function RosterDraftScreen() {
  const router = useRouter();
  const { region } = useLocalSearchParams<{ region?: string }>();
  const regionConfig = REGIONS.find((r) => r.id === region);

  const [picks, setPicks] = useState<RunPlayer[]>([]);
  const role: Role | undefined = ROLES[picks.length];

  // A fresh set of three whenever the role being drafted changes.
  const pool = useMemo(
    () => (regionConfig ? getTeamsForRegion(regionConfig.id) : ALL_TEAMS),
    [regionConfig],
  );
  const options = useMemo(() => (role ? drawTeams(pool, 3) : []), [role, pool]);

  const pick = (team: TeamEntry) => {
    if (!role) return;
    const player = team.starters[role];
    setPicks((prev) => [
      ...prev,
      {
        role,
        playerId: player.playerId,
        handle: player.handle,
        teamId: team.id,
        teamName: team.name,
        year: team.year,
      },
    ]);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {regionConfig && (
        <Text style={styles.muted}>
          {regionConfig.league} · {regionConfig.name} · {pool.length} team-years
        </Text>
      )}

      {/* Your five: filled slots show the handle, empty slots are dimmed. */}
      <View style={styles.slots}>
        {ROLES.map((r) => {
          const picked = picks.find((p) => p.role === r);
          const current = r === role;
          return (
            <View key={r} style={[styles.slot, current && styles.slotCurrent]}>
              <LaneIcon role={r} size={40} dimmed={!picked} />
              <Text numberOfLines={1} style={[styles.slotText, !picked && styles.muted]}>
                {picked ? picked.handle : ROLE_LABELS[r]}
              </Text>
            </View>
          );
        })}
      </View>

      {role ? (
        <>
          <View>
            <Text style={styles.title}>
              Draw {picks.length + 1} of {ROLES.length}
            </Text>
            <Text style={styles.muted}>Pick a team to get its {ROLE_LABELS[role]}.</Text>
          </View>

          {options.map((team) => (
            <TeamCard key={team.id} team={team} highlightRole={role} onPress={() => pick(team)} />
          ))}
        </>
      ) : (
        <>
          <Text style={styles.title}>Roster complete</Text>
          <View style={styles.summary}>
            {picks.map((p) => (
              <View key={p.role} style={styles.summaryRow}>
                <LaneIcon role={p.role} size={24} />
                <Text style={styles.summaryHandle}>{p.handle}</Text>
                <Text style={styles.muted}>
                  {p.teamName} {p.year}
                </Text>
              </View>
            ))}
          </View>
          <Text style={styles.muted}>The regular season comes next (not built yet).</Text>
          <AppButton label="DRAFT AGAIN" onPress={() => setPicks([])} />
          <AppButton label="HOME" variant="secondary" onPress={() => router.replace('/')} />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14 },
  title: { fontSize: 26, fontWeight: 'bold' },
  muted: { fontSize: 16, color: colors.textMuted },
  slots: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  slot: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  slotCurrent: { borderBottomColor: colors.accent },
  slotText: { fontSize: 15, fontWeight: 'bold' },
  summary: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryHandle: { fontSize: 20, fontWeight: 'bold', flexShrink: 1 },
});
