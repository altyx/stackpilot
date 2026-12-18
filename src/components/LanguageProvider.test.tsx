import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { act, render, screen } from '@testing-library/react-native';
import i18n from '../i18n';
import { SettingsProvider } from '../settings/SettingsContext';
import { memory } from '../testing/secureStoreMock';
import { LanguageProvider } from './LanguageProvider';

jest.mock(
  'expo-secure-store',
  () =>
    jest.requireActual<typeof import('../testing/secureStoreMock')>('../testing/secureStoreMock')
      .secureStoreMock,
);

function Probe() {
  const { t } = useTranslation();
  return <Text>{t('nav.settings')}</Text>;
}

async function renderWith(language?: string) {
  if (language) memory.set('app.settings', JSON.stringify({ language }));
  render(
    <SettingsProvider>
      <LanguageProvider>
        <Probe />
      </LanguageProvider>
    </SettingsProvider>,
  );
  // Lets the settings finish loading, which updates the provider once more.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

beforeEach(() => memory.clear());
afterEach(() => i18n.changeLanguage('en'));

describe('LanguageProvider', () => {
  it('speaks English by default', async () => {
    await renderWith();
    expect(screen.getByText('Settings')).toBeOnTheScreen();
  });

  it('applies the language stored in the settings, outside React too', async () => {
    await renderWith('fr');
    expect(await screen.findByText('Réglages')).toBeOnTheScreen();
    expect(i18n.t('errors.urlRequired')).toBe('L’URL de l’instance est obligatoire.');
  });
});
