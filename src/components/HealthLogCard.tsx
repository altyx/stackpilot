import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ContainerInspect } from '../api/types';
import { healthLog } from '../lib/inspect';
import { createStyles } from '../theme';
import { Card } from './Card';
import { HealthLogRow } from './HealthLogRow';

/**
 * The last healthcheck runs with what the probe printed: the "unhealthy"
 * status alone doesn't say what failed.
 */
export function HealthLogCard({ inspect }: { inspect: ContainerInspect }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const health = inspect.State.Health;
  if (!health) return null;
  const entries = healthLog(inspect);
  return (
    <Card style={styles.card}>
      <Text style={styles.title}>{t('container.details.healthcheck')}</Text>
      {health.FailingStreak > 0 ? (
        <Text style={styles.streak}>
          {t('container.details.failingStreak', { count: health.FailingStreak })}
        </Text>
      ) : null}
      {entries.length === 0 ? (
        <Text style={styles.muted}>{t('container.details.noCheckYet')}</Text>
      ) : (
        entries.map((entry) => <HealthLogRow key={entry.Start} entry={entry} />)
      )}
    </Card>
  );
}

const useStyles = createStyles((theme) => ({
  card: { gap: theme.spacing(1) },
  title: { color: theme.colors.text, fontSize: 14, fontWeight: '600' },
  streak: { color: theme.colors.warning, fontSize: 13 },
  muted: { color: theme.colors.textMuted, fontSize: 13 },
}));
