import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { createStyles, useTheme } from '../theme';
import { Card } from './Card';

/**
 * Card whose content opens on demand: for long lists (variables, labels)
 * that would otherwise push everything below them out of sight.
 */
export function CollapsibleCard({
  title,
  count,
  children,
}: {
  title: string;
  /** Shown next to the title, so the closed card still says how much it holds. */
  count?: number;
  children: ReactNode;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <Card style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        hitSlop={8}
        style={({ pressed }) => pressed && styles.pressed}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          {count !== undefined ? <Text style={styles.count}>{count}</Text> : null}
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={theme.colors.textMuted}
          />
        </View>
      </Pressable>
      {open ? <View>{children}</View> : null}
    </Card>
  );
}

const useStyles = createStyles((theme) => ({
  card: { gap: theme.spacing(2) },
  header: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing(2) },
  title: { color: theme.colors.text, fontSize: 14, fontWeight: '600', flex: 1 },
  count: { color: theme.colors.textMuted, fontSize: 13, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.75 },
}));
