import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth, type Server } from '../src/auth/AuthContext';
import { ActionRow } from '../src/components/ActionRow';
import { Card } from '../src/components/Card';
import { ServerEditSheet, type ServerEditOutcome } from '../src/components/ServerEditSheet';
import { ServerRow } from '../src/components/ServerRow';
import { MAX_SERVERS } from '../src/lib/servers';
import { useServerNavigation } from '../src/navigation/useServerNavigation';
import { createStyles } from '../src/theme';

/** The servers the app knows: name them, sign out, forget them. */
export default function ServersScreen() {
  const styles = useStyles();
  const { t } = useTranslation();
  const router = useRouter();
  const { servers, activeBaseUrl, renameServer } = useAuth();
  const navigation = useServerNavigation();
  const [editing, setEditing] = useState<Server | null>(null);
  const full = servers.length >= MAX_SERVERS;

  function apply(server: Server, outcome: ServerEditOutcome) {
    if (outcome === 'signIn') {
      void navigation.openServer(server);
    } else if (outcome === 'signOut') {
      void navigation.signOut(server.baseUrl);
    } else {
      void navigation.remove(server.baseUrl);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card style={styles.card}>
        {servers.map((server, index) => (
          <ServerRow
            key={server.baseUrl}
            server={server}
            active={server.baseUrl === activeBaseUrl}
            first={index === 0}
            trailing="chevron"
            onPress={() => setEditing(server)}
          />
        ))}
      </Card>
      {full ? (
        <Text style={styles.hint}>{t('servers.full', { max: MAX_SERVERS })}</Text>
      ) : (
        <ActionRow
          icon="add"
          label={t('servers.add')}
          hint={t('servers.addHint')}
          onPress={() => router.push('/add-server')}
        />
      )}
      <Text style={styles.hint}>{t('servers.footnote')}</Text>

      <ServerEditSheet
        server={editing}
        onRename={(label) => {
          if (editing) void renameServer(editing.baseUrl, label);
        }}
        onClose={() => setEditing(null)}
        onOutcome={apply}
      />
    </ScrollView>
  );
}

const useStyles = createStyles((theme) => ({
  content: { padding: theme.spacing(4), gap: theme.spacing(4), paddingBottom: theme.spacing(8) },
  card: { padding: 0, overflow: 'hidden' },
  hint: {
    color: theme.colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: theme.spacing(1),
  },
}));
