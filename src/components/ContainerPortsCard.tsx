import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApi, useEndpoints } from '../api/hooks';
import type { ContainerInspect } from '../api/types';
import { dockerHost, portUrl, publishedPorts } from '../lib/inspect';
import { createStyles } from '../theme';
import { Card } from './Card';
import { PortRow } from './PortRow';

/**
 * Ports of a container, each published one with a link to open it. Links
 * wait for the container to run: a stopped container answers on nothing.
 */
export function ContainerPortsCard({
  endpointId,
  inspect,
}: {
  endpointId: number;
  inspect: ContainerInspect;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { session } = useApi();
  const endpoints = useEndpoints();
  const ports = publishedPorts(inspect);
  if (ports.length === 0) return null;

  const endpoint = endpoints.data?.find((candidate) => candidate.Id === endpointId);
  const host =
    session && inspect.State.Running
      ? dockerHost({
          publicUrl: endpoint?.PublicURL,
          endpointUrl: endpoint?.URL,
          portainerUrl: session.baseUrl,
        })
      : null;

  return (
    <Card>
      <Text style={styles.title}>{t('container.details.ports')}</Text>
      {ports.map((port) => (
        <PortRow
          key={`${port.containerPort}/${port.protocol}|${port.hostIp ?? '*'}|${port.hostPort ?? ''}`}
          port={port}
          url={portUrl(port, host)}
        />
      ))}
    </Card>
  );
}

const useStyles = createStyles((theme) => ({
  title: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: theme.spacing(1),
  },
}));
