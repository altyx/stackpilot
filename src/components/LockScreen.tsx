import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { createStyles, useTheme } from '../theme';
import { Button } from './Button';

export function LockScreen({
  busy,
  error,
  onUnlock,
  style,
}: {
  busy: boolean;
  error: 'lockout' | 'failed' | null;
  onUnlock: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <View style={[styles.screen, style]} accessibilityViewIsModal>
      <Ionicons name="lock-closed" size={48} color={theme.colors.accent} />
      <Text accessibilityRole="header" style={styles.title}>
        {t('lock.title')}
      </Text>
      <Text style={styles.hint}>{t('lock.hint')}</Text>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {t(`lock.errors.${error}`)}
        </Text>
      ) : null}
      <Button label={t('lock.unlock')} loading={busy} onPress={onUnlock} style={styles.button} />
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  screen: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing(3),
    padding: theme.spacing(8),
    backgroundColor: theme.colors.bg,
  },
  title: { color: theme.colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  hint: { color: theme.colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  error: { color: theme.colors.danger, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: theme.spacing(3) },
}));
