import { useMemo, useState } from 'react';
import { Alert, FlatList, RefreshControl, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useEndpointParam } from '../../../../src/navigation/CurrentEndpoint';
import {
  useContainers,
  useImageUpdates,
  useImages,
  usePruneImages,
  useRemoveImage,
} from '../../../../src/api/hooks';
import type { ImageDeleteItem, ImagePruneScope, ImageSummary } from '../../../../src/api/types';
import { Button } from '../../../../src/components/Button';
import { ConfirmSheet } from '../../../../src/components/ConfirmSheet';
import { EmptyState } from '../../../../src/components/EmptyState';
import { ErrorView } from '../../../../src/components/ErrorView';
import { ImageCard } from '../../../../src/components/ImageCard';
import { ImagePruneSheet } from '../../../../src/components/ImagePruneSheet';
import { Loader } from '../../../../src/components/Loader';
import { Segmented } from '../../../../src/components/Segmented';
import { useLatched } from '../../../../src/components/useLatched';
import {
  countDeletedImages,
  imageLabel,
  imagesWithUsage,
  matchesImageSearch,
  pruneCandidates,
  reclaimableBytes,
} from '../../../../src/lib/usage';
import { createStyles, useTheme } from '../../../../src/theme';
import { useFormat, type Formatters } from '../../../../src/i18n/format';

type Filter = 'all' | 'used' | 'unused' | 'outdated';

export default function ImagesScreen() {
  const theme = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const f = useFormat();
  const id = useEndpointParam();

  const images = useImages(id);
  const containers = useContainers(id);
  const remove = useRemoveImage(id);
  const prune = usePruneImages(id);
  // The overview links here with `?filter=outdated`. The drawer keeps this
  // screen mounted, so a later visit with the parameter adjusts the filter.
  const { filter: filterParam } = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<Filter>(filterParam === 'outdated' ? 'outdated' : 'all');
  const [lastFilterParam, setLastFilterParam] = useState(filterParam);
  if (filterParam !== lastFilterParam) {
    setLastFilterParam(filterParam);
    if (filterParam === 'outdated') setFilter('outdated');
  }
  const [search, setSearch] = useState('');
  const [pruning, setPruning] = useState(false);
  const [deleting, setDeleting] = useState<ImageSummary | null>(null);
  const shownDeleting = useLatched(deleting);

  const running = useMemo(
    () => (containers.data ?? []).filter((container) => container.State === 'running'),
    [containers.data],
  );
  const updates = useImageUpdates(id, running);
  const outdatedIds = useMemo(() => new Set(updates.outdatedImageIds), [updates.outdatedImageIds]);

  const usages = useMemo(
    () => imagesWithUsage(images.data ?? [], containers.data ?? []),
    [images.data, containers.data],
  );

  const visible = useMemo(
    () =>
      usages.filter((usage) => {
        if (!matchesImageSearch(usage.item, search)) return false;
        if (filter === 'used') return usage.usedBy.length > 0;
        if (filter === 'unused') return usage.usedBy.length === 0;
        if (filter === 'outdated') return outdatedIds.has(usage.item.Id);
        return true;
      }),
    [usages, filter, outdatedIds, search],
  );

  if (images.isPending || containers.isPending) return <Loader label={t('images.loading')} />;
  const error = images.error ?? containers.error;
  if (error) {
    return (
      <ErrorView
        error={error}
        onRetry={() => {
          void images.refetch();
          void containers.refetch();
        }}
      />
    );
  }

  const unusedCount = usages.filter((usage) => usage.usedBy.length === 0).length;
  const reclaimable = reclaimableBytes(usages);
  const busy = remove.isPending || prune.isPending;

  function refetch() {
    void images.refetch();
    void containers.refetch();
  }

  function removeImage(image: ImageSummary) {
    // Several tags on one image make Docker refuse without force; the image
    // is unused, so forcing only drops those extra tags along with it.
    const force = (image.RepoTags ?? []).length > 1;
    remove.mutate(
      { imageId: image.Id, force },
      {
        onError: (e) =>
          Alert.alert(
            t('common.deleteFailed'),
            e instanceof Error ? e.message : t('images.deleteNotApplied'),
          ),
      },
    );
  }

  function runPrune(scope: ImagePruneScope) {
    const candidates = pruneCandidates(usages, scope);
    prune.mutate(scope, {
      onSuccess: ({ deleted, spaceReclaimed }) =>
        Alert.alert(
          t('common.cleanupComplete'),
          describePrune(t, f, candidates, deleted, spaceReclaimed),
        ),
      onError: (e) =>
        Alert.alert(
          t('common.cleanupFailed'),
          e instanceof Error ? e.message : t('images.pruneNotApplied'),
        ),
    });
  }

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={(usage) => usage.item.Id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={images.isRefetching || containers.isRefetching}
            onRefresh={refetch}
            tintColor={theme.colors.accent}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t('images.filterPlaceholder')}
              accessibilityLabel={t('images.filterPlaceholder')}
              placeholderTextColor={theme.colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              style={styles.search}
            />
            <Text style={styles.summary}>
              {[
                t('counts.image', { count: usages.length }),
                t('images.unusedCount', { count: unusedCount }),
                reclaimable > 0 ? t('images.reclaimable', { size: f.bytes(reclaimable) }) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {unusedCount > 0 ? (
              <Button
                label={t('images.cleanUp')}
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
                { value: 'all', label: t('images.filters.all') },
                { value: 'used', label: t('images.filters.used') },
                { value: 'unused', label: t('images.filters.unused') },
                // Only Portainer Business, indicator on, knows which images are outdated.
                ...(updates.enabled
                  ? [{ value: 'outdated' as const, label: t('images.filters.outdated') }]
                  : []),
              ]}
            />
          </View>
        }
        ListEmptyComponent={
          // Under a search, an empty outdated list says nothing about the others.
          filter === 'outdated' && !search.trim() ? (
            <EmptyState title={t('images.allUpToDate')} />
          ) : (
            <EmptyState title={t('images.empty')} subtitle={t('common.noMatch')} />
          )
        }
        renderItem={({ item }) => (
          <ImageCard
            usage={item}
            updateAvailable={outdatedIds.has(item.item.Id)}
            onDelete={item.usedBy.length === 0 && !busy ? () => setDeleting(item.item) : undefined}
          />
        )}
      />
      <ImagePruneSheet
        visible={pruning}
        usages={usages}
        onConfirm={runPrune}
        onClose={() => setPruning(false)}
      />
      <ConfirmSheet
        visible={deleting !== null}
        title={t('images.deleteTitle')}
        message={
          shownDeleting
            ? t(
                (shownDeleting.RepoTags ?? []).length > 1
                  ? 'images.removalWithTags'
                  : 'images.removal',
                {
                  label: imageLabel(shownDeleting),
                  size: f.bytes(shownDeleting.Size),
                  tags: (shownDeleting.RepoTags ?? []).length,
                },
              )
            : undefined
        }
        confirmLabel={t('images.deleteConfirm')}
        destructive
        onConfirm={() => {
          const image = deleting;
          setDeleting(null);
          if (image) removeImage(image);
        }}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

function describePrune(
  t: TFunction,
  f: Formatters,
  candidates: ImageSummary[],
  deleted: ImageDeleteItem[],
  reclaimed: number,
): string {
  const count = countDeletedImages(candidates, deleted);
  if (count === 0 && reclaimed === 0) return t('images.noneDeleted');
  return t('images.deleted', { count, freed: f.bytes(reclaimed) });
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
