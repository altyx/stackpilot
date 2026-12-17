import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { PublishedPort } from '../lib/inspect';
import { createStyles } from '../theme';
import { IconButton } from './IconButton';

/** Container port on the left, where the host publishes it on the right. */
export function PortRow({ port, url }: { port: PublishedPort; url: string | null }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const host =
    port.hostPort === null
      ? t('container.details.notPublished')
      : port.hostIp === null
        ? String(port.hostPort)
        : `${port.hostIp}:${port.hostPort}`;

  function open(target: string) {
    Linking.openURL(target).catch(() =>
      Alert.alert(t('common.cannotOpenLink'), t('common.noAppForLink')),
    );
  }

  return (
    <View style={styles.row}>
      <Text style={styles.container}>{`${port.containerPort}/${port.protocol}`}</Text>
      <Text style={[styles.host, port.hostPort === null && styles.muted]} numberOfLines={1}>
        {host}
      </Text>
      {url ? (
        <IconButton
          icon="open-outline"
          accessibilityLabel={t('container.details.openPort', { url })}
          onPress={() => open(url)}
        />
      ) : null}
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(3),
    minHeight: theme.spacing(11),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  container: { color: theme.colors.textMuted, fontSize: 13, fontVariant: ['tabular-nums'] },
  host: {
    color: theme.colors.text,
    fontSize: 13,
    flex: 1,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  muted: { color: theme.colors.textMuted },
}));
