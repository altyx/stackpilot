import { Platform, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { HealthLogEntry } from '../api/types';
import { useFormat } from '../i18n/format';
import { createStyles } from '../theme';

/** One healthcheck run: when, whether it passed, and what the probe printed. */
export function HealthLogRow({ entry }: { entry: HealthLogEntry }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const f = useFormat();
  const passed = entry.ExitCode === 0;
  return (
    <View style={styles.row}>
      <View style={styles.header}>
        <Text style={styles.time}>{f.date(entry.Start)}</Text>
        <Text style={[styles.result, passed ? styles.passed : styles.failed]}>
          {passed
            ? t('container.details.checkPassed')
            : t('container.details.checkFailed', { code: entry.ExitCode })}
        </Text>
      </View>
      {entry.Output ? (
        <Text style={styles.output} selectable numberOfLines={6}>
          {entry.Output}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  row: {
    gap: theme.spacing(1),
    paddingVertical: theme.spacing(2),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing(2) },
  time: { color: theme.colors.textMuted, fontSize: 12 },
  result: { fontSize: 12, fontWeight: '600' },
  passed: { color: theme.colors.success },
  failed: { color: theme.colors.danger },
  output: {
    color: theme.colors.text,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontSize: 12,
    lineHeight: 17,
  },
}));
