import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { AppButton } from '@/components/AppButton';
import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { TeamCard } from '@/components/TeamCard';
import { REGIONS } from '@/data/regions';
import { ALL_TEAMS, getTeamsForRegion } from '@/data/teams';
import { drawTeams } from '@/engine/rosterDraw';
import { ratingTier, rosterOverall, synergyBonus, synergyPairs } from '@/engine/ratings';
import { startRun } from '@/state/currentRun';
import { REROLLS_PER_RUN, clearDraft, loadDraft, saveDraft } from '@/state/draftSave';
import { getSettings } from '@/state/settings';
import { colors } from '@/theme/colors';
import { ROLES, ROLE_LABELS, type Role, type RunPlayer } from '@/types/run';
import type { TeamEntry } from '@/types/team';

const REROLL_IMG = require('../../../assets/images/reroll.png');

// Roster draft: five draws, free choice of role. Each draw shows three
// different Worlds teams. Tap a team to open its five starters, tap one
// (any role you still need) to draft him, and you return to a fresh draw of
// three teams. Fill your five in any order.
//
// Teams come from the bundled Worlds JSON (src/data/teams.ts), filtered to the
// region picked on the map.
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
  const [rerollsLeft, setRerollsLeft] = useState(REROLLS_PER_RUN);
  const [openTeam, setOpenTeam] = useState<TeamEntry | null>(null);
  // The draft is saved after every change, so leaving the app can't be used to reroll or to back out of a team.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const saved = regionConfig ? await loadDraft(regionConfig.id) : null;
      if (!alive) return;
      if (saved) {
        const byId = new Map(pool.map((t) => [t.id, t]));
        const opts = saved.optionIds.map((id) => byId.get(id)).filter((t): t is TeamEntry => !!t);
        if (opts.length === saved.optionIds.length) {
          setPicks(saved.picks);
          setOptions(opts);
          setRerollsLeft(saved.rerollsLeft);
          setOpenTeam(saved.lockedTeamId ? byId.get(saved.lockedTeamId) ?? null : null);
        }
      }
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, [regionConfig, pool]);
  const [ratingHints, setRatingHints] = useState(false);
  useEffect(() => {
    void getSettings().then((s) => setRatingHints(s.ratingHints));
  }, []);

  useEffect(() => {
    if (!loaded || !regionConfig) return;
    saveDraft(regionConfig.id, { picks, optionIds: options.map((t) => t.id), lockedTeamId: openTeam?.id ?? null, rerollsLeft });
  }, [loaded, regionConfig, picks, options, openTeam, rerollsLeft]);

  // Once a team is chosen there is no way back: block the Android back button too.
  const locked = !!openTeam;
  useEffect(() => {
    if (!locked) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [locked]);

  const reroll = () => {
    if (rerollsLeft <= 0 || openTeam) return;
    // A fresh three, never the teams just shown when the pool is big enough.
    const fresh = pool.filter((t) => !options.some((o) => o.id === t.id));
    setOptions(drawTeams(fresh.length >= 3 ? fresh : pool, 3));
    setRerollsLeft((n) => n - 1);
  };

  const openRoles = ROLES.filter((r) => !picks.some((p) => p.role === r));
  const done = openRoles.length === 0;

  const draft = (role: Role) => {
    if (!openTeam) return;
    const player = openTeam.starters[role];
    setPicks((prev) => [
      ...prev,
      {
        role,
        playerId: player.playerId,
        handle: player.handle,
        teamId: openTeam.id,
        teamName: openTeam.name,
        year: openTeam.year,
        rating: player.rating,
      },
    ]);
    setOpenTeam(null);
    setOptions(drawTeams(pool, 3));
  };

  const pairs = done ? synergyPairs(picks, ALL_TEAMS) : [];

  if (!loaded) return <View style={styles.screen} />;

  if (openTeam && !done) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Stack.Screen options={{ title: `${openTeam.name} ${openTeam.year}`, headerBackVisible: false, gestureEnabled: false }} />
        <Text style={styles.title}>Choose a player</Text>
        <Text style={styles.muted}>You picked this team, so choose one of its players. Draw {picks.length + 1} of {ROLES.length}.</Text>
        <TeamCard team={openTeam} openRoles={openRoles} />
        {ROLES.map((r) => {
          const open = openRoles.includes(r);
          const taken = picks.find((p) => p.role === r);
          return (
            <Pressable
              key={r}
              disabled={!open}
              accessibilityRole="button"
              onPress={() => draft(r)}
              style={({ pressed }) => [styles.playerRow, !open && styles.playerRowClosed, pressed && styles.playerRowPressed]}
            >
              <LaneIcon role={r} dimmed={!open} />
              <View style={styles.playerRowText}>
                <Text style={styles.playerRowHandle} numberOfLines={1}>{openTeam.starters[r].handle}</Text>
                <Text style={styles.muted}>{open ? ROLE_LABELS[r] : `${ROLE_LABELS[r]} filled by ${taken?.handle}`}</Text>
              </View>
              {ratingHints && open ? (
                <Text style={styles.tier}>{ratingTier(openTeam.starters[r].rating)}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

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
              <LaneIcon role={r} dimmed={!picked} />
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
              Tap a team to pick it. You can't go back, so choose one of its players.
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={rerollsLeft <= 0}
            onPress={reroll}
            style={({ pressed }) => [styles.reroll, rerollsLeft <= 0 && styles.rerollEmpty, pressed && styles.playerRowPressed]}
          >
            <Image source={REROLL_IMG} style={styles.rerollIcon} />
            <Text style={styles.rerollText}>REROLL TEAMS</Text>
            <Text style={styles.rerollCount}>{rerollsLeft} / {REROLLS_PER_RUN}</Text>
          </Pressable>

          {options.map((team) => (
            <TeamCard key={team.id} team={team} openRoles={openRoles} onPress={() => setOpenTeam(team)} />
          ))}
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
                  <LaneIcon role={p.role} />
                  <Text style={styles.summaryHandle}>{p.handle}</Text>
                  <Text style={styles.muted}>
                    {p.teamName} {p.year}
                  </Text>
                  <Text style={styles.summaryRating}>{p.rating}</Text>
                </View>
              );
            })}
          </View>
          <View style={styles.summary}>
            <Text style={styles.title}>Team rating {rosterOverall(picks)}</Text>
            {pairs.length > 0 ? (
              <>
                <Text style={styles.muted}>
                  Chemistry +{synergyBonus(pairs.length)}: former teammates {pairs.map(([a, b]) => `${a} + ${b}`).join(', ')}.
                </Text>
              </>
            ) : (
              <Text style={styles.muted}>No chemistry bonus: none of your players were teammates.</Text>
            )}
          </View>
          <AppButton
            label="START SEASON"
            onPress={() => {
              if (!regionConfig) return;
              startRun(regionConfig.id, picks, REROLLS_PER_RUN - rerollsLeft);
              clearDraft(regionConfig.id);
              router.replace('/play/season');
            }}
          />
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
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    padding: 14,
  },
  reroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  rerollEmpty: { opacity: 0.4, borderColor: colors.border },
  rerollIcon: { width: 26, height: 26 },
  rerollText: { flex: 1, fontSize: 18, fontWeight: 'bold' },
  rerollCount: { fontSize: 20, fontWeight: 'bold', color: colors.accent },
  playerRowClosed: { opacity: 0.4, borderColor: colors.border },
  playerRowPressed: { opacity: 0.8 },
  playerRowText: { flex: 1 },
  playerRowHandle: { fontSize: 24, fontWeight: 'bold' },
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
  tier: { fontSize: 28, fontWeight: 'bold', color: colors.accent },
  summaryRating: { fontSize: 20, fontWeight: 'bold', color: colors.accent },
  summaryHandle: { fontSize: 20, fontWeight: 'bold', flexShrink: 1 },
});
