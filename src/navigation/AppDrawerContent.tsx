import { useState } from 'react';
import { Pressable, StyleSheet, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePathname, useRouter, type Href } from 'expo-router';
import type { DrawerContentComponentProps } from 'expo-router/drawer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEndpoints } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { BuildInfo } from '../components/BuildInfo';
import { ServerSwitcherSheet, type ServerSwitcherChoice } from '../components/ServerSwitcherSheet';
import { serverName } from '../lib/servers';
import { useTranslation } from 'react-i18next';
import { createStyles, useTheme } from '../theme';
import { useCurrentEndpoint } from './CurrentEndpoint';
import { DrawerLink, type IconName } from './DrawerLink';
import { useServerNavigation } from './useServerNavigation';

/** Side drawer: the app's main navigation. */
export function AppDrawerContent({ navigation }: DrawerContentComponentProps) {
  const theme = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const { servers, activeBaseUrl } = useAuth();
  const serverNavigation = useServerNavigation();
  const [switching, setSwitching] = useState(false);
  const activeServer = servers.find((server) => server.baseUrl === activeBaseUrl);
  const { endpointId } = useCurrentEndpoint();
  const { data: endpoints } = useEndpoints();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const endpointName = endpoints?.find((endpoint) => endpoint.Id === endpointId)?.Name;
  const endpointBase = endpointId === null ? null : `/endpoints/${endpointId}`;

  function go(href: Href) {
    router.navigate(href);
    navigation.closeDrawer();
  }

  function choose(choice: ServerSwitcherChoice) {
    navigation.closeDrawer();
    if (choice.kind === 'server') void serverNavigation.openServer(choice.server);
    else router.push(choice.kind === 'add' ? '/add-server' : '/servers');
  }

  function item(label: string, icon: IconName, path: string | null) {
    return (
      <DrawerLink
        label={label}
        icon={icon}
        active={path !== null && pathname === path}
        onPress={path === null ? undefined : () => go(path)}
      />
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.brand}>
        <Text style={styles.brandName}>StackPilot</Text>
        {activeServer ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('servers.switchFrom', { name: serverName(activeServer) })}
            onPress={() => setSwitching(true)}
            style={({ pressed }) => [styles.server, pressed && styles.pressed]}>
            <Ionicons name="server-outline" size={16} color={theme.colors.accent} />
            <Text style={styles.serverName} numberOfLines={1}>
              {serverName(activeServer)}
            </Text>
            <Ionicons name="chevron-expand" size={16} color={theme.colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.items} alwaysBounceVertical={false}>
        {item(t('nav.environments'), 'server-outline', '/endpoints')}

        <Text style={styles.caption} numberOfLines={1}>
          {endpointBase === null
            ? t('nav.noEnvironmentOpen')
            : (endpointName ?? t('nav.environment'))}
        </Text>
        {item(t('nav.overview'), 'speedometer-outline', endpointBase && `${endpointBase}/overview`)}
        {item(t('nav.containers'), 'cube-outline', endpointBase)}
        {item(t('nav.stacks'), 'apps-outline', endpointBase && `${endpointBase}/stacks`)}
        {item(t('nav.images'), 'layers-outline', endpointBase && `${endpointBase}/images`)}
        {item(t('nav.volumes'), 'save-outline', endpointBase && `${endpointBase}/volumes`)}
        {item(t('nav.networks'), 'git-network-outline', endpointBase && `${endpointBase}/networks`)}

        <View style={styles.separator} />
        {item(t('nav.settings'), 'settings-outline', '/settings')}
      </ScrollView>

      <View style={styles.footer}>
        <DrawerLink
          label={t('nav.signOut')}
          icon="log-out-outline"
          tone="danger"
          onPress={() => void serverNavigation.signOut()}
        />
        <BuildInfo />
      </View>

      <ServerSwitcherSheet
        visible={switching}
        onClose={() => setSwitching(false)}
        onChoose={choose}
      />
    </View>
  );
}

const useStyles = createStyles((theme) => ({
  container: { flex: 1, backgroundColor: theme.colors.surface },
  brand: {
    paddingHorizontal: theme.spacing(5),
    paddingTop: theme.spacing(4),
    paddingBottom: theme.spacing(4),
    borderBottomColor: theme.colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: theme.spacing(1),
  },
  brandName: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  // The switch reads as a control: a chip under the brand, 44 pt high.
  server: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(2),
    minHeight: theme.spacing(11),
    marginHorizontal: -theme.spacing(2),
    paddingHorizontal: theme.spacing(2),
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceAlt,
  },
  serverName: { flex: 1, color: theme.colors.text, fontSize: 14, fontWeight: '600' },
  pressed: { opacity: 0.75 },
  items: { padding: theme.spacing(3), gap: theme.spacing(1) },
  caption: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: theme.spacing(3),
    paddingTop: theme.spacing(4),
    paddingBottom: theme.spacing(1),
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing(2),
    marginHorizontal: theme.spacing(3),
  },
  footer: {
    paddingHorizontal: theme.spacing(3),
    paddingTop: theme.spacing(2),
    borderTopColor: theme.colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
}));
