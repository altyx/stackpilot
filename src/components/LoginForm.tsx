import { useState } from 'react';
import { Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { normalizeBaseUrl, PortainerError } from '../api/client';
import { loginWithApiKey, loginWithPassword } from '../api/portainer';
import type { AuthMode } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import type { LastLogin } from '../auth/storage';
import { MAX_SERVERS } from '../lib/servers';
import { createStyles } from '../theme';
import { Button } from './Button';
import { Card } from './Card';
import { LoginField } from './LoginField';
import { LoginModeTab } from './LoginModeTab';

/**
 * Sign-in form for a Portainer server: a new one, or a known one whose
 * session ended. Shared by the login screen and the "add a server" screen;
 * remount it (`key`) to pre-fill it for another server.
 */
export function LoginForm({
  initial,
  onSignedIn,
}: {
  initial: LastLogin | null;
  onSignedIn: () => void;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { signIn, servers } = useAuth();

  const [mode, setMode] = useState<AuthMode>(initial?.mode ?? 'apiKey');
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? '');
  const [apiKey, setApiKey] = useState('');
  const [username, setUsername] = useState(initial?.username ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<{
    message: string;
    detail?: string;
    certificate?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const canSubmit =
    baseUrl.trim().length > 0 &&
    (mode === 'apiKey'
      ? apiKey.trim().length > 0
      : username.trim().length > 0 && password.length > 0);

  async function handleSubmit() {
    setBusy(true);
    setError(null);
    try {
      // Checked before reaching the server: a full list would refuse the
      // session it hands back anyway.
      const url = normalizeBaseUrl(baseUrl);
      if (servers.length >= MAX_SERVERS && !servers.some((s) => s.baseUrl === url)) {
        throw new PortainerError(t('servers.full', { max: MAX_SERVERS }));
      }
      const session =
        mode === 'apiKey'
          ? await loginWithApiKey(baseUrl, apiKey)
          : await loginWithPassword(baseUrl, username.trim(), password);
      await signIn(session);
      setPassword('');
      onSignedIn();
    } catch (e) {
      setError({
        message: e instanceof Error ? e.message : t('login.failed'),
        detail: e instanceof PortainerError ? e.detail : undefined,
        certificate: e instanceof PortainerError && e.reason === 'certificate',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card style={styles.card}>
        <LoginField
          label={t('login.instanceUrl')}
          placeholder="https://portainer.local:9443"
          value={baseUrl}
          onChangeText={setBaseUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          textContentType="URL"
        />

        <View style={styles.segmented}>
          <LoginModeTab
            label={t('login.accessToken')}
            active={mode === 'apiKey'}
            onPress={() => setMode('apiKey')}
          />
          <LoginModeTab
            label={t('login.credentials')}
            active={mode === 'jwt'}
            onPress={() => setMode('jwt')}
          />
        </View>

        {mode === 'apiKey' ? (
          <LoginField
            label={t('login.accessToken')}
            placeholder="ptr_…"
            value={apiKey}
            onChangeText={setApiKey}
            secret
          />
        ) : (
          <>
            <LoginField
              label={t('login.username')}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="username"
            />
            <LoginField
              label={t('login.password')}
              value={password}
              onChangeText={setPassword}
              secret
              textContentType="password"
            />
          </>
        )}

        {error ? (
          <View style={styles.errorBlock}>
            <Text style={styles.error}>{error.message}</Text>
            {error.detail ? (
              <Text selectable style={styles.errorDetail}>
                {error.detail}
              </Text>
            ) : null}
            {error.certificate ? (
              <Link href="/certificates" style={styles.errorLink}>
                {t('login.fixCertificate')}
              </Link>
            ) : null}
          </View>
        ) : null}

        <Button
          label={t('login.submit')}
          onPress={handleSubmit}
          disabled={!canSubmit}
          loading={busy}
          style={styles.submit}
        />
      </Card>

      <Text style={styles.hint}>
        {mode === 'apiKey' ? t('login.apiKeyHint') : t('login.jwtHint')}
      </Text>
    </>
  );
}

const useStyles = createStyles((theme) => ({
  card: { gap: theme.spacing(4), marginTop: theme.spacing(2) },
  segmented: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.sm,
    padding: theme.spacing(1),
    gap: theme.spacing(1),
  },
  errorBlock: { gap: theme.spacing(1) },
  error: { color: theme.colors.danger, fontSize: 13, lineHeight: 18 },
  errorDetail: { color: theme.colors.textMuted, fontSize: 11, lineHeight: 15 },
  errorLink: {
    color: theme.colors.accent,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: theme.spacing(1),
  },
  submit: { marginTop: theme.spacing(1) },
  hint: { color: theme.colors.textMuted, fontSize: 12, lineHeight: 18 },
}));
