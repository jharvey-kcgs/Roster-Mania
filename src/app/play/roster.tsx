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

// Roster draft: five draws, free choice of role. Each draw shows three
// different Worlds teams; tap any player on any card whose role is still open,
// confirm, and three new teams appear. Fill your five in any order.
//
// Teams come from the bundled Worlds JSON (src/data/teams.ts), filtered to the
// region picked on the map.
type Choice = { teamId: string; role: Role };

export default function RosterDraftScreen() {
  const router = useRouter();
  const { region } = useLocalSearchParams<{ region?: string }>();
  const regionConfig = REGIONS.find((r) => r.id === region);

  const pool = useMemo(
    () => (regionConfig ? getTeamsForRegion(regionConfig.id) : ALL_TEAMS),
    [regionConfig],
  );

  const [picks, setPicks] = useState<RunPlayer[]>([]);
  const [options, setOptions] = useState<TeamEntry[]>(() => drawTeams(pool, 3));
  const [choice, setChoice] = useState<Choice | null>(null);

  const openRoles = ROLES.filter((r) => !picks.some((p) => p.role === r));
  const done = openRoles.length === 0;

  const chosenTeam = choice ? options.find((t) => t.id === choice.teamId) : undefined;
  const chosenPlayer = chosenTeam && choice ? chosenTeam.starters[choice.role] : undefined;

  const confirm = () => {
    if (!chosenTeam || !choice || !chosenPlayer) return;
    setPicks((prev) => [
      ...prev,
      {
        role: choice.role,
        playerId: chosenPlayer.playerId,
        handle: chosenPlayer.handle,
        teamId: chosenTeam.id,
        teamName: chosenTeam.name,
        year: chosenTeam.year,
      },
    ]);
    setChoice(null);
    setOptions(drawTeams(pool, 3));
  };

  const restart = () => {
    setPicks([]);
    setChoice(null);
    setOptions(drawTeams(pool, 3));
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {regionConfig && (
        <Text style={styles.muted}>
          {regionConfig.league} · {regionConfig.name} · {pool.length} Worlds teams to draw from
        </Text>
      )}

      {/* Your five: filled slots show the handle, open slots are dimmed. */}
      <View style={styles.slots}>
        {ROLES.map((r) => {
          const picked = picks.find((p) => p.role === r);
          return (
            <View key={r} style={styles.slot}>
              <LaneIcon role={r} size={40} dimmed={!picked} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                style={[styles.slotText, !picked && styles.muted]}
              >
                {picked ? picked.handle : ROLE_LABELS[r]}
              </Text>
            </View>
          );
        })}
      </View>

      {!done ? (
        <>
          <View>
            <Text style={styles.title}>
              Draw {picks.length + 1} of {ROLES.length}
            </Text>
            <Text style={styles.muted}>
              Tap a player on any team to pick them for an open role.
            </Text>
          </View>

          {options.map((team) => (
            <TeamCard
              key={team.id}
              team={team}
              openRoles={openRoles}
              selectedRole={choice?.teamId === team.id ? choice.role : undefined}
              selected={choice?.teamId === team.id}
              onSelectPlayer={(role) => setChoice({ teamId: team.id, role })}
            />
          ))}

          <AppButton
            label={
              chosenPlayer && choice
                ? `DRAFT ${chosenPlayer.handle.toUpperCase()} AS ${ROLE_LABELS[choice.role].toUpperCase()}`
                : 'PICK A PLAYER'
            }
            onPress={confirm}
            style={!chosenPlayer ? styles.disabled : undefined}
          />
        </>
      ) : (
        <>
          <Text style={styles.title}>Roster complete</Text>
          <View style={styles.summary}>
            {ROLES.map((r) => {
              const p = picks.find((x) => x.role === r);
              if (!p) return null;
              return (
                <View key={p.role} style={styles.summaryRow}>
                  <LaneIcon role={p.role} size={24} />
                  <Text style={styles.summaryHandle}>{p.handle}</Text>
                  <Text style={styles.muted}>
                    {p.teamName} {p.year}
                  </Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.muted}>The regular season comes next (not built yet).</Text>
          <AppButton label="DRAFT AGAIN" onPress={restart} />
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
  disabled: { opacity: 0.4 },
  slots: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  slot: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: 2 },
  slotText: { fontSize: 15, fontWeight: 'bold', maxWidth: '100%' },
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
