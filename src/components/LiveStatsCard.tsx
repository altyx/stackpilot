import { Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useLiveContainerStats } from '../api/hooks';
import { useFormat } from '../i18n/format';
import {
  chartCeiling,
  latestValue,
  LIVE_SAMPLE_INTERVAL_MS,
  LIVE_WINDOW_MS,
  LIVE_WINDOW_SLOTS,
} from '../lib/liveStats';
import { createStyles, useTheme } from '../theme';
import { Card } from './Card';
import { InlineStatus } from './InlineStatus';
import { Sparkline } from './Sparkline';
import { useAppActive } from './useAppActive';

/**
 * Lowest top of each chart's scale: below it, an idle container's noise
 * would fill the chart and look like activity. A tenth of a core, and 32 MiB.
 */
const CPU_FLOOR = 10;
const MEMORY_FLOOR = 32 * 1024 * 1024;

/**
 * CPU and memory of a running container, read every few seconds and drawn
 * over the last couple of minutes. Polling stops while another screen is on
 * top or the app is in the background: nobody is looking, and each reading
 * costs the host a second of sampling.
 */
export function LiveStatsCard({
  endpointId,
  containerId,
}: {
  endpointId: number;
  containerId: string;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const f = useFormat();
  const focused = useIsFocused();
  const active = useAppActive();
  const stats = useLiveContainerStats(endpointId, containerId, { enabled: focused && active });

  const samples = stats.data ?? [];
  if (samples.length === 0) {
    return (
      <Card style={styles.card}>
        <Text style={styles.title}>{t('container.live.title')}</Text>
        <InlineStatus
          loading={t('container.live.measuring')}
          error={stats.error}
          onRetry={() => void stats.refetch()}
        />
      </Card>
    );
  }

  const cpuValues = samples.map((sample) => sample.cpu);
  const memoryValues = samples.map((sample) => sample.memory);
  const cpu = latestValue(cpuValues);
  const memory = latestValue(memoryValues);
  const limit = samples[samples.length - 1].memoryLimit;
  const memoryLabel =
    memory === null
      ? '—'
      : limit === null
        ? f.bytes(memory)
        : t('container.live.memoryOfLimit', { used: f.bytes(memory), limit: f.bytes(limit) });

  return (
    <Card style={styles.card}>
      <Text style={styles.title}>{t('container.live.title')}</Text>

      <View style={styles.metric}>
        <View style={styles.header} accessible>
          <Text style={styles.label}>{t('container.live.cpu')}</Text>
          <Text style={styles.value}>{cpu === null ? '—' : f.percent(cpu)}</Text>
        </View>
        <Sparkline
          values={cpuValues}
          slots={LIVE_WINDOW_SLOTS}
          ceiling={chartCeiling(cpuValues, CPU_FLOOR)}
          color={theme.colors.series[0]}
        />
      </View>

      <View style={styles.metric}>
        <View style={styles.header} accessible>
          <Text style={styles.label}>{t('container.live.memory')}</Text>
          <Text style={styles.value}>{memoryLabel}</Text>
        </View>
        <Sparkline
          values={memoryValues}
          slots={LIVE_WINDOW_SLOTS}
          ceiling={chartCeiling(memoryValues, MEMORY_FLOOR)}
          color={theme.colors.series[1]}
        />
      </View>

      {stats.error ? <Text style={styles.warning}>{t('container.live.readingFailed')}</Text> : null}
      <Text style={styles.footnote}>
        {t('container.live.footnote', {
          seconds: LIVE_SAMPLE_INTERVAL_MS / 1000,
          count: LIVE_WINDOW_MS / 60_000,
        })}
      </Text>
    </Card>
  );
}

const useStyles = createStyles((theme) => ({
  card: { gap: theme.spacing(4) },
  title: { color: theme.colors.text, fontSize: 14, fontWeight: '600' },
  metric: { gap: theme.spacing(2) },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing(2) },
  label: { color: theme.colors.text, fontSize: 13, fontWeight: '600' },
  value: { color: theme.colors.textMuted, fontSize: 13, fontVariant: ['tabular-nums'] },
  warning: { color: theme.colors.warning, fontSize: 12 },
  footnote: { color: theme.colors.textMuted, fontSize: 11, lineHeight: 16 },
}));
