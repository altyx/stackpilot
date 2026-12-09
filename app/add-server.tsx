import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../src/auth/AuthContext';
import { LoginForm } from '../src/components/LoginForm';
import { useServerNavigation } from '../src/navigation/useServerNavigation';
import { createStyles } from '../src/theme';

/**
 * Signs in to another server without leaving the current one: a new server,
 * or a known one (`baseUrl`) whose session ended. Success opens it.
 */
export default function AddServerScreen() {
  const styles = useStyles();
  const { t } = useTranslation();
  const { baseUrl } = useLocalSearchParams<{ baseUrl?: string }>();
  const { servers } = useAuth();
  const { goHome } = useServerNavigation();
  const known = servers.find((server) => server.baseUrl === baseUrl) ?? null;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: known ? t('servers.signInTitle') : t('servers.add') }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <LoginForm key={known?.baseUrl ?? ''} initial={known} onSignedIn={goHome} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = createStyles((theme) => ({
  flex: { flex: 1, backgroundColor: theme.colors.bg },
  content: { padding: theme.spacing(5), gap: theme.spacing(3), paddingBottom: theme.spacing(12) },
}));
