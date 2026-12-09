import { Image, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/AppText';
import { LaneIcon } from '@/components/LaneIcon';
import { colors } from '@/theme/colors';
import { ROLES, ROLE_LABELS, type Role } from '@/types/run';
import type { TeamEntry } from '@/types/team';

type Props = {
  team: TeamEntry;
  /** Roles still open on the roster. When given, those players are tappable. */
  openRoles?: readonly Role[];
  /** The role of the player currently chosen on this card (gold). */
  selectedRole?: Role;
  onSelectPlayer?: (role: Role) => void;
  /** Makes the whole card tappable (used to open the team's player list). */
  onPress?: () => void;
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
};

function initials(name: string): string {
  const words = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;

// A team-year: logo, name, year, and the five starters with their lane icons
// (Top, Jungle, Mid on the first row; ADC, Support on the second).
export function TeamCard({ team, openRoles, selectedRole, onSelectPlayer, onPress, selected = false, style }: Props) {
  const label =
    `${team.name} ${team.year}. ` +
    ROLES.map((r) => `${ROLE_LABELS[r]}: ${team.starters[r].handle}`).join(', ');

  const card = (
    <View style={[styles.card, selected && styles.cardSelected, style]}>
      {CORNERS.map((c) => (
        <View key={c} pointerEvents="none" style={[styles.corner, cornerStyles[c]]} />
      ))}

      <View style={styles.header}>
        {team.logo ? (
          <View style={[styles.logoWrap, team.logoOnLight && styles.logoDisc]}>
            <Image source={team.logo} style={team.logoOnLight ? styles.logoInDisc : styles.logo} resizeMode="contain" />
          </View>
        ) : (
          <View style={[styles.logo, styles.monogram]}>
            <Text style={styles.monogramText}>{initials(team.name)}</Text>
          </View>
        )}
        <View style={styles.headerText}>
          <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {team.name.toUpperCase()}
          </Text>
          <Text style={styles.year}>{team.year}</Text>
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.players}>
        {ROLES.map((role) => {
          const open = !openRoles || openRoles.includes(role);
          const chosen = role === selectedRole;
          const tappable = !!onSelectPlayer && open;
          if (!onSelectPlayer) {
            return (
              <View key={role} style={styles.player}>
                <LaneIcon role={role} size={18} dimmed={!open} />
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.playerName, !open && styles.playerNameClosed]}>
                  {team.starters[role].handle}
                </Text>
              </View>
            );
          }
          return (
            <Pressable
              key={role}
              disabled={!tappable}
              accessibilityRole="button"
              accessibilityLabel={`${ROLE_LABELS[role]}: ${team.starters[role].handle}`}
              onPress={() => onSelectPlayer?.(role)}
              style={[styles.player, chosen && styles.playerChosen]}
            >
              <LaneIcon role={role} size={18} dimmed={!open} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={[styles.playerName, !open && styles.playerNameClosed, chosen && styles.playerNameHighlighted]}
              >
                {team.starters[role].handle}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  if (!onPress) return card;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      {card}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card.bg,
    borderColor: colors.card.border,
    borderWidth: 2,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  pressed: { opacity: 0.85 },
  cardSelected: { borderColor: colors.accent },
  corner: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderColor: colors.card.border,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 56, height: 56 },
  logoWrap: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  // Only for logos drawn for light backgrounds (logoOnLight in the JSON).
  logoDisc: { borderRadius: 28, backgroundColor: '#EAF0FF' },
  logoInDisc: { width: 42, height: 42 },
  monogram: {
    borderRadius: 28,
    borderWidth: 2,
    borderColor: colors.card.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monogramText: { fontSize: 22, fontWeight: 'bold', color: colors.accent },
  headerText: { flex: 1 },
  name: { fontSize: 26, fontWeight: 'bold', letterSpacing: 1, color: colors.card.text },
  year: { fontSize: 22, fontWeight: 'bold', color: colors.card.muted },
  divider: { height: 1, backgroundColor: colors.card.divider, marginVertical: 12 },
  players: { flexDirection: 'row', flexWrap: 'wrap' },
  player: {
    width: '33.33%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingRight: 4,
    paddingLeft: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  playerChosen: { borderColor: colors.accent },
  playerNameClosed: { opacity: 0.4 },
  playerName: { flexShrink: 1, fontSize: 17, color: colors.card.text },
  playerNameHighlighted: { fontWeight: 'bold', color: colors.accent },
});

// Little gold brackets just inside each corner of the frame.
const cornerStyles = StyleSheet.create({
  tl: { top: 6, left: 6, borderTopWidth: 2, borderLeftWidth: 2 },
  tr: { top: 6, right: 6, borderTopWidth: 2, borderRightWidth: 2 },
  bl: { bottom: 6, left: 6, borderBottomWidth: 2, borderLeftWidth: 2 },
  br: { bottom: 6, right: 6, borderBottomWidth: 2, borderRightWidth: 2 },
});
