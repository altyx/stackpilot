import { useTranslation } from 'react-i18next';
import { parseEnv } from '../lib/inspect';
import { CollapsibleCard } from './CollapsibleCard';
import { StackEnvRow } from './StackEnvRow';

/** The container's variables; credential-looking values stay hidden until tapped. */
export function ContainerEnvCard({ env }: { env: readonly string[] | null }) {
  const { t } = useTranslation();
  const variables = parseEnv(env);
  if (variables.length === 0) return null;
  return (
    <CollapsibleCard title={t('container.details.env')} count={variables.length}>
      {variables.map((variable) => (
        <StackEnvRow key={variable.name} variable={variable} />
      ))}
    </CollapsibleCard>
  );
}
