import { useMemo, useState } from 'react';
import { Alert, FlatList, RefreshControl, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useEndpointParam } from '../../../../src/navigation/CurrentEndpoint';
import {
  useContainers,
  useDiskUsage,
  useDockerInfo,
  usePruneVolumes,
  useRemoveVolume,
  useVolumes,
} from '../../../../src/api/hooks';
import type { VolumePruneScope, VolumeSummary } from '../../../../src/api/types';
import { Button } from '../../../../src/components/Button';
import { ConfirmSheet } from '../../../../src/components/ConfirmSheet';
import { EmptyState } from '../../../../src/components/EmptyState';
import { ErrorView } from '../../../../src/components/ErrorView';
import { Loader } from '../../../../src/components/Loader';
import { Segmented } from '../../../../src/components/Segmented';
import { useLatched } from '../../../../src/components/useLatched';
import { VolumeCard } from '../../../../src/components/VolumeCard';
import { VolumePruneSheet } from '../../../../src/components/VolumePruneSheet';
import {
  matchesVolumeSearch,
  supportsAnonymousPrune,
  volumeConfirmPhrase,
  volumePruneCandidates,
  volumeSizes,
  volumesWithUsage,
} from '../../../../src/lib/usage';
import { createStyles, useTheme } from '../../../../src/theme';
import { useFormat, type Formatters } from '../../../../src/i18n/format';

type Filter = 'all' | 'used' | 'unused';

export default function VolumesScreen() {
  const theme = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const f = useFormat();
  const id = useEndpointParam();

  const volumes = useVolumes(id);
  const containers = useContainers(id);
  // Sizes and engine version are extras: the list works without them.
  const disk = useDiskUsage(id);
  const info = useDockerInfo(id);
  const remove = useRemoveVolume(id);
  const prune = usePruneVolumes(id);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [pruning, setPruning] = useState(false);
  const [deleting, setDeleting] = useState<VolumeSummary | null>(null);
  const shownDeleting = useLatched(deleting);

  const usages = useMemo(
    () => volumesWithUsage(volumes.data ?? [], containers.data ?? []),
    [volumes.data, containers.data],
  );
  const sizes = useMemo(() => volumeSizes(disk.data), [disk.data]);

  const visible = useMemo(
    () =>
      usages.filter(
        (usage) =>
          (filter === 'all'
            ? true
            : filter === 'used'
              ? usage.usedBy.length > 0
              : usage.usedBy.length === 0) && matchesVolumeSearch(usage.item, search),
      ),
    [usages, filter, search],
  );

  if (volumes.isPending || containers.isPending) return <Loader label={t('volumes.loading')} />;
  const error = volumes.error ?? containers.error;
  if (error) {
    return (
      <ErrorView
        error={error}
        onRetry={() => {
          void volumes.refetch();
          void containers.refetch();
        }}
      />
    );
  }

  const unused = usages.filter((usage) => usage.usedBy.length === 0);
  const reclaimable = unused.reduce((sum, usage) => sum + (sizes.get(usage.item.Name) ?? 0), 0);
  const busy = remove.isPending || prune.isPending;

  function removeVolume(volume: VolumeSummary) {
    remove.mutate(volume.Name, {
      onError: (e) =>
        Alert.alert(
          t('common.deleteFailed'),
          e instanceof Error ? e.message : t('volumes.deleteNotApplied'),
        ),
    });
  }

  function runPrune(scope: VolumePruneScope) {
    const expected = volumePruneCandidates(usages, scope).length;
    prune.mutate(scope, {
      onSuccess: ({ deleted, spaceReclaimed }) =>
        Alert.alert(
          t('common.cleanupComplete'),
          describePrune(
            t,
            deleted.length,
            expected,
            spaceReclaimed > 0 ? f.bytes(spaceReclaimed) : '',
          ),
        ),
      onError: (e) =>
        Alert.alert(
          t('common.cleanupFailed'),
          e instanceof Error ? e.message : t('volumes.pruneNotApplied'),
        ),
    });
  }

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={(usage) => usage.item.Name}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={volumes.isRefetching || containers.isRefetching}
            onRefresh={() => {
              void volumes.refetch();
              void containers.refetch();
              void disk.refetch();
            }}
            tintColor={theme.colors.accent}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t('volumes.filterPlaceholder')}
              accessibilityLabel={t('volumes.filterPlaceholder')}
              placeholderTextColor={theme.colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              style={styles.search}
            />
            <Text style={styles.summary}>
              {[
                t('counts.volume', { count: usages.length }),
                t('volumes.unusedCount', { count: unused.length }),
                reclaimable > 0 ? t('volumes.reclaimable', { size: f.bytes(reclaimable) }) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {unused.length > 0 ? (
              <Button
                label={t('volumes.cleanUp')}
                variant="secondary"
                onPress={() => setPruning(true)}
                loading={prune.isPending}
                disabled={busy}
              />
            ) : null}
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('common.all') },
                { value: 'used', label: t('common.used') },
                { value: 'unused', label: t('common.unused') },
              ]}
            />
          </View>
        }
        ListEmptyComponent={
          <EmptyState title={t('volumes.empty')} subtitle={t('common.noMatch')} />
        }
        renderItem={({ item }) => (
          <VolumeCard
            usage={item}
            size={sizes.get(item.item.Name)}
            onDelete={item.usedBy.length === 0 && !busy ? () => setDeleting(item.item) : undefined}
          />
        )}
      />
      <VolumePruneSheet
        visible={pruning}
        usages={usages}
        sizes={sizes}
        anonymousScopeAvailable={supportsAnonymousPrune(info.data?.ServerVersion)}
        onConfirm={runPrune}
        onClose={() => setPruning(false)}
      />
      <ConfirmSheet
        visible={deleting !== null}
        title={t('volumes.deleteTitle')}
        message={shownDeleting ? describeRemoval(t, f, shownDeleting, sizes) : undefined}
        confirmLabel={t('volumes.deletePermanently')}
        confirmPhrase={
          shownDeleting ? volumeConfirmPhrase(shownDeleting, t('volumes.confirmWord')) : undefined
        }
        destructive
        onConfirm={() => {
          const volume = deleting;
          setDeleting(null);
          if (volume) removeVolume(volume);
        }}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

function describeRemoval(
  t: TFunction,
  f: Formatters,
  volume: VolumeSummary,
  sizes: Map<string, number>,
): string {
  const size = sizes.get(volume.Name);
  const name = size !== undefined ? `${volume.Name} (${f.bytes(size)})` : volume.Name;
  return t('volumes.removal', { name });
}

/**
 * Docker decides on its side what is unused: a gap with the preview means the
 * list was stale, worth saying rather than hiding.
 */
function describePrune(t: TFunction, deleted: number, expected: number, freed: string): string {
  if (deleted === 0) return t('volumes.noneDeleted');
  const parts = [t('volumes.deleted', { count: deleted }), freed && t('volumes.freed', { freed })];
  const gap = deleted !== expected ? ` ${t('volumes.expected', { count: expected })}` : '';
  return `${parts.filter(Boolean).join(' · ')}${gap}.`;
}

const useStyles = createStyles((theme) => ({
  list: { padding: theme.spacing(4), gap: theme.spacing(3) },
  header: { gap: theme.spacing(2) },
  search: {
    backgroundColor: theme.colors.surfaceAlt,
    borderColor: theme.colors.borderStrong,
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    color: theme.colors.text,
    fontSize: 15,
    paddingHorizontal: theme.spacing(3),
    paddingVertical: theme.spacing(2.5),
  },
  summary: { color: theme.colors.textMuted, fontSize: 12 },
}));
