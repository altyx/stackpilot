import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Server } from '../auth/AuthContext';
import { MAX_SERVER_LABEL, serverName } from '../lib/servers';
import { ActionRow } from './ActionRow';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { LoginField } from './LoginField';
import { SheetActions } from './SheetActions';
import { SheetHeader } from './SheetHeader';

export type ServerEditOutcome = 'signIn' | 'signOut' | 'remove';

/**
 * Names a server, signs in or out of it, or forgets it. Removing asks for a
 * confirmation within the same sheet: iOS won't present a second modal while
 * the first one retracts. Outcomes fire once the sheet has closed.
 */
export function ServerEditSheet({
  server,
  onRename,
  onClose,
  onOutcome,
}: {
  /** The server edited; null hides the sheet. */
  server: Server | null;
  onRename: (label: string) => void;
  onClose: () => void;
  onOutcome: (server: Server, outcome: ServerEditOutcome) => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'edit' | 'confirmRemove'>('edit');
  const [label, setLabel] = useState('');
  const [outcome, setOutcome] = useState<ServerEditOutcome | 'close' | null>(null);
  // Every opening starts from the server's own name, on the first step.
  const [shown, setShown] = useState<Server | null>(null);
  if (server?.baseUrl !== shown?.baseUrl) {
    setShown(server);
    if (server) {
      setLabel(server.label ?? '');
      setStep('edit');
    }
  }

  const target = server ?? shown;

  return (
    <BottomSheet
      visible={server !== null && outcome === null}
      onRequestClose={() => setOutcome('close')}
      onClosed={() => {
        const done = outcome;
        setOutcome(null);
        onClose();
        if (target && done && done !== 'close') onOutcome(target, done);
      }}>
      {target && step === 'edit' ? (
        <>
          <SheetHeader title={serverName(target)} message={target.baseUrl} />
          <LoginField
            label={t('servers.name')}
            placeholder={serverName({ baseUrl: target.baseUrl })}
            value={label}
            onChangeText={setLabel}
            maxLength={MAX_SERVER_LABEL}
            autoCorrect={false}
            returnKeyType="done"
          />
          <Button
            label={t('common.save')}
            onPress={() => {
              onRename(label);
              setOutcome('close');
            }}
          />
          {target.connected ? (
            <ActionRow
              icon="log-out-outline"
              label={t('servers.signOut')}
              hint={t('servers.signOutHint')}
              onPress={() => setOutcome('signOut')}
            />
          ) : (
            <ActionRow
              icon="log-in-outline"
              label={t('common.signInAgain')}
              onPress={() => setOutcome('signIn')}
            />
          )}
          <ActionRow
            icon="trash-outline"
            label={t('servers.remove')}
            hint={t('servers.removeHint')}
            tone="danger"
            onPress={() => setStep('confirmRemove')}
          />
        </>
      ) : null}
      {target && step === 'confirmRemove' ? (
        <>
          <SheetHeader
            title={t('servers.removeTitle', { name: serverName(target) })}
            message={t('servers.removeMessage')}
          />
          <SheetActions>
            <Button
              label={t('servers.remove')}
              variant="danger"
              onPress={() => setOutcome('remove')}
            />
            <Button
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => setStep('edit')}
            />
          </SheetActions>
        </>
      ) : null}
    </BottomSheet>
  );
}
