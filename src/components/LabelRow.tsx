import { StyleSheet, Text, View } from 'react-native';
import { createStyles } from '../theme';

/** A label, key above value: both are often too long to share a line. */
export function LabelRow({ name, value }: { name: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.name} selectable>
        {name}
      </Text>
      <Text style={styles.value} selectable numberOfLines={4}>
        {value || '—'}
      </Text>
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  row: {
    gap: theme.spacing(0.5),
    paddingVertical: theme.spacing(2),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  name: { color: theme.colors.textMuted, fontSize: 12 },
  value: { color: theme.colors.text, fontSize: 13 },
}));
