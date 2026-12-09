import { useState } from 'react';
import { ScrollView } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAuth, type Server } from '../auth/AuthContext';
import { MAX_SERVERS } from '../lib/servers';
import { createStyles } from '../theme';
import { ActionRow } from './ActionRow';
import { BottomSheet } from './BottomSheet';
import { Card } from './Card';
import { ServerRow } from './ServerRow';
import { SheetHeader } from './SheetHeader';

export type ServerSwitcherChoice =
  { kind: 'server'; server: Server } | { kind: 'add' } | { kind: 'manage' };

/**
 * Quick server switch, from the drawer. The choice fires once the sheet has
 * closed: navigating, or presenting another modal, while it retracts would
 * be lost on iOS.
 */
export function ServerSwitcherSheet({
  visible,
  onClose,
  onChoose,
}: {
  visible: boolean;
  onClose: () => void;
  onChoose: (choice: ServerSwitcherChoice) => void;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { servers, activeBaseUrl } = useAuth();
  const [choice, setChoice] = useState<ServerSwitcherChoice | null>(null);
  const full = servers.length >= MAX_SERVERS;

  return (
    <BottomSheet
      visible={visible && choice === null}
      onRequestClose={onClose}
      onClosed={() => {
        const chosen = choice;
        setChoice(null);
        onClose();
        if (chosen) onChoose(chosen);
      }}>
      <SheetHeader title={t('servers.title')} />
      <ScrollView style={styles.list} alwaysBounceVertical={false}>
        <Card style={styles.card}>
          {servers.map((server, index) => (
            <ServerRow
              key={server.baseUrl}
              server={server}
              active={server.baseUrl === activeBaseUrl}
              first={index === 0}
              onPress={() => setChoice({ kind: 'server', server })}
            />
          ))}
        </Card>
      </ScrollView>
      {full ? null : (
        <ActionRow
          icon="add"
          label={t('servers.add')}
          hint={t('servers.addHint')}
          onPress={() => setChoice({ kind: 'add' })}
        />
      )}
      <ActionRow
        icon="options-outline"
        label={t('servers.manage')}
        onPress={() => setChoice({ kind: 'manage' })}
      />
    </BottomSheet>
  );
}

const useStyles = createStyles((theme) => ({
  // Ten servers would push the actions off a small screen: the list scrolls.
  list: { maxHeight: theme.spacing(80), flexGrow: 0 },
  card: { padding: 0, overflow: 'hidden' },
}));
