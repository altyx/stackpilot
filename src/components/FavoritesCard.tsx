import type { FavoriteEntry } from '../lib/favorites';
import { createStyles } from '../theme';
import { Card } from './Card';
import { ContainerLinkRow } from './ContainerLinkRow';
import { MissingFavoriteRow } from './MissingFavoriteRow';

/** The containers pinned from their screen, with Docker's status line. */
export function FavoritesCard({
  endpointId,
  entries,
  onRemove,
}: {
  endpointId: number;
  entries: FavoriteEntry[];
  onRemove: (name: string) => void;
}) {
  const styles = useStyles();
  return (
    <Card style={styles.card}>
      {entries.map(({ name, container }) =>
        container ? (
          <ContainerLinkRow
            key={name}
            endpointId={endpointId}
            container={container}
            detail={container.Status}
          />
        ) : (
          <MissingFavoriteRow key={name} name={name} onRemove={() => onRemove(name)} />
        ),
      )}
    </Card>
  );
}

const useStyles = createStyles((theme) => ({
  card: { gap: theme.spacing(1) },
}));
