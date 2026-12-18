import type { ComponentProps } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { createStyles, useTheme } from '../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** A settings row whose switch applies at once, laid out like `SettingsNavRow`. */
export function SettingsToggleRow({
  icon,
  label,
  hint,
  value,
  disabled = false,
  first = false,
  onChange,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  value: boolean;
  disabled?: boolean;
  first?: boolean;
  onChange: (next: boolean) => void;
}) {
  const theme = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.row, !first && styles.rowDivided]}>
      <Ionicons name={icon} size={20} color={theme.colors.accent} />
      {/* The switch carries the label and hint: read once, not twice. */}
      <View
        style={styles.rowText}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={hint}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ false: theme.colors.surfaceAlt, true: theme.colors.accentFill }}
      />
    </View>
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
  rowText: { flex: 1, gap: theme.spacing(0.5) },
  rowLabel: { color: theme.colors.text, fontSize: 15, fontWeight: '600' },
  rowHint: { color: theme.colors.textMuted, fontSize: 12, lineHeight: 17 },
}));
