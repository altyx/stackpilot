import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { createStyles } from '../theme';
import { IconButton } from './IconButton';

/**
 * Favorite whose container no longer exists on the environment: nothing to
 * open, but it stays visible until removed, since its absence is news.
 */
export function MissingFavoriteRow({ name, onRemove }: { name: string; onRemove: () => void }) {
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.detail} numberOfLines={1}>
          {t('favorites.missing')}
        </Text>
      </View>
      <IconButton
        icon="star"
        active
        accessibilityLabel={t('favorites.removeNamed', { name })}
        onPress={onRemove}
      />
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(3),
    paddingVertical: theme.spacing(2),
  },
  text: { flex: 1, gap: theme.spacing(0.5) },
  name: { color: theme.colors.textMuted, fontSize: 14, fontWeight: '600' },
  detail: { color: theme.colors.warning, fontSize: 12 },
}));
