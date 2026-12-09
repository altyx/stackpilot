import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Server } from '../auth/AuthContext';
import { serverName } from '../lib/servers';
import { createStyles, useTheme } from '../theme';

/**
 * A known server in a list: its name, its address when a name hides it, and
 * whether opening it needs a sign-in. Rows are separated by a top border,
 * like the settings rows: `first` avoids a line under the card's edge.
 */
export function ServerRow({
  server,
  active = false,
  first = false,
  trailing = 'none',
  onPress,
}: {
  server: Server;
  /** The server open right now: marked, and announced as selected. */
  active?: boolean;
  first?: boolean;
  /** `chevron` when the tap opens a screen or sheet about the server. */
  trailing?: 'none' | 'chevron';
  onPress: () => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const name = serverName(server);
  const address = server.label ? server.baseUrl : null;
  const status = server.connected
    ? null
    : server.expired
      ? t('servers.expired')
      : t('servers.signedOut');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={[name, address, status].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !first && styles.rowDivided, pressed && styles.pressed]}>
      <Ionicons
        name="server-outline"
        size={20}
        color={active ? theme.colors.accent : theme.colors.textMuted}
      />
      <View style={styles.text}>
        <Text style={[styles.name, active && styles.nameActive]} numberOfLines={1}>
          {name}
        </Text>
        {address ? (
          <Text style={styles.hint} numberOfLines={1}>
            {address}
          </Text>
        ) : null}
        {status ? <Text style={styles.status}>{status}</Text> : null}
      </View>
      {active ? <Ionicons name="checkmark" size={20} color={theme.colors.accent} /> : null}
      {trailing === 'chevron' ? (
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
      ) : null}
    </Pressable>
  );
}

const useStyles = createStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(3),
    minHeight: theme.spacing(12),
    paddingHorizontal: theme.spacing(4),
    paddingVertical: theme.spacing(3),
  },
  rowDivided: { borderTopColor: theme.colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  pressed: { opacity: 0.75 },
  text: { flex: 1, gap: theme.spacing(0.5) },
  name: { color: theme.colors.text, fontSize: 15, fontWeight: '600' },
  nameActive: { color: theme.colors.accent },
  hint: { color: theme.colors.textMuted, fontSize: 12 },
  status: { color: theme.colors.warning, fontSize: 12, fontWeight: '600' },
}));
