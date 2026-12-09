import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../src/auth/AuthContext';
import type { LastLogin } from '../src/auth/storage';
import { Card } from '../src/components/Card';
import { LoginForm } from '../src/components/LoginForm';
import { Section } from '../src/components/Section';
import { ServerRow } from '../src/components/ServerRow';
import { useServerNavigation } from '../src/navigation/useServerNavigation';
import { createStyles } from '../src/theme';

export default function LoginScreen() {
  const styles = useStyles();
  const { t } = useTranslation();
  const { lastLogin, sessionExpired, servers } = useAuth();
  const { openServer } = useServerNavigation();
  const router = useRouter();
  // The form starts on the last server opened; another known server can be
  // picked below, to sign back in to it instead.
  const [picked, setPicked] = useState<LastLogin | null>(null);
  const target = picked ?? lastLogin;
  const others = servers.filter((server) => server.baseUrl !== target?.baseUrl);

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('login.title')}</Text>
        <Text style={styles.subtitle}>{t('login.subtitle')}</Text>

        {sessionExpired && target?.baseUrl === lastLogin?.baseUrl ? (
          <Text accessibilityRole="alert" style={styles.expired}>
            {lastLogin?.mode === 'jwt' ? t('login.sessionExpired') : t('login.tokenRevoked')}
          </Text>
        ) : null}

        <LoginForm
          key={target?.baseUrl ?? ''}
          initial={target}
          onSignedIn={() => router.replace('/')}
        />

        {others.length > 0 ? (
          <Section title={t('servers.yourServers')}>
            <Card style={styles.servers}>
              {others.map((server, index) => (
                <ServerRow
                  key={server.baseUrl}
                  server={server}
                  first={index === 0}
                  trailing={server.connected ? 'chevron' : 'none'}
                  onPress={() => {
                    if (server.connected) void openServer(server);
                    else setPicked(server);
                  }}
                />
              ))}
            </Card>
          </Section>
        ) : null}

        <Text style={styles.legal}>
          {t('login.legalBefore')}
          <Link href="/terms" style={styles.legalLink}>
            {t('login.legalTerms')}
          </Link>
          {t('login.legalMiddle')}
          <Link href="/privacy" style={styles.legalLink}>
            {t('login.legalPrivacy')}
          </Link>
          {t('login.legalAfter')}
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = createStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.colors.bg },
  content: { padding: theme.spacing(5), gap: theme.spacing(3), paddingBottom: theme.spacing(12) },
  title: { color: theme.colors.text, fontSize: 24, fontWeight: '700' },
  subtitle: { color: theme.colors.textMuted, fontSize: 14 },
  expired: {
    color: theme.colors.warning,
    backgroundColor: theme.colors.surfaceAlt,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    fontSize: 13,
    lineHeight: 18,
    padding: theme.spacing(3),
    overflow: 'hidden',
  },
  servers: { padding: 0, overflow: 'hidden' },
  legal: { color: theme.colors.textMuted, fontSize: 12, lineHeight: 18 },
  legalLink: { color: theme.colors.accent, fontWeight: '600' },
}));
