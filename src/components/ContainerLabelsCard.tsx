import { useTranslation } from 'react-i18next';
import { sortedLabels } from '../lib/inspect';
import { CollapsibleCard } from './CollapsibleCard';
import { LabelRow } from './LabelRow';

export function ContainerLabelsCard({ labels }: { labels: Record<string, string> | null }) {
  const { t } = useTranslation();
  const entries = sortedLabels(labels);
  if (entries.length === 0) return null;
  return (
    <CollapsibleCard title={t('container.details.labels')} count={entries.length}>
      {entries.map(([name, value]) => (
        <LabelRow key={name} name={name} value={value} />
      ))}
    </CollapsibleCard>
  );
}
