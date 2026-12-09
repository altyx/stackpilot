import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { createStyles, useTheme } from '../theme';

/** Star of a screen header, pinning what the screen shows to the overview. */
export function HeaderFavoriteButton({
  active,
  onPress,
  disabled,
}: {
  active: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? t('favorites.remove') : t('favorites.add')}
      accessibilityState={{ disabled: !!disabled, selected: active }}
      disabled={disabled}
      hitSlop={12}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || disabled) && styles.dimmed]}>
      <Ionicons
        name={active ? 'star' : 'star-outline'}
        size={22}
        color={active ? theme.colors.accent : theme.colors.text}
      />
    </Pressable>
  );
}

const useStyles = createStyles((theme) => ({
  button: { paddingHorizontal: theme.spacing(1) },
  dimmed: { opacity: 0.45 },
}));
