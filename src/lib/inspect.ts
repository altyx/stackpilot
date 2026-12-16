import type { ContainerInspect, HealthLogEntry, PortBindings, StackEnv } from '../api/types';

/**
 * Environment variables as `name` / `value`, sorted by name: Docker lists
 * the image's own first, then the container's, which is no order to look
 * something up in. A variable without `=` is declared with no value.
 */
export function parseEnv(env: readonly string[] | null | undefined): StackEnv[] {
  return (env ?? [])
    .map((entry) => {
      const index = entry.indexOf('=');
      return index === -1
        ? { name: entry, value: '' }
        : { name: entry.slice(0, index), value: entry.slice(index + 1) };
    })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export interface PublishedPort {
  containerPort: number;
  /** `tcp`, `udp` or `sctp`. */
  protocol: string;
  /** Port on the host, `null` when the container only exposes it. */
  hostPort: number | null;
  /** Host address it is bound to, `null` for every interface. */
  hostIp: string | null;
}

const WILDCARDS = new Set(['', '0.0.0.0', '::']);

/**
 * Ports of a container, published or only exposed. A running container's
 * actual bindings come first; a stopped one has none, so its configured
 * bindings stand in. Docker binds IPv4 and IPv6 separately: the same port on
 * both wildcards is listed once.
 */
export function publishedPorts(inspect: ContainerInspect): PublishedPort[] {
  const live = inspect.NetworkSettings.Ports ?? {};
  const map: PortBindings =
    Object.keys(live).length > 0 ? live : (inspect.HostConfig.PortBindings ?? {});
  const keys = new Set([...Object.keys(map), ...Object.keys(inspect.Config.ExposedPorts ?? {})]);

  const ports = new Map<string, PublishedPort>();
  for (const key of keys) {
    const [portText, protocol = 'tcp'] = key.split('/');
    const containerPort = Number(portText);
    if (!Number.isInteger(containerPort)) continue;
    const bindings = (map[key] ?? []).filter((binding) => binding.HostPort);
    if (bindings.length === 0) {
      ports.set(`${key}|`, { containerPort, protocol, hostPort: null, hostIp: null });
      continue;
    }
    for (const binding of bindings) {
      const hostIp = WILDCARDS.has(binding.HostIp ?? '') ? null : (binding.HostIp ?? null);
      const hostPort = Number(binding.HostPort);
      ports.set(`${key}|${hostIp ?? '*'}|${hostPort}`, {
        containerPort,
        protocol,
        hostPort,
        hostIp,
      });
    }
  }
  return [...ports.values()].sort(
    (a, b) =>
      a.containerPort - b.containerPort ||
      a.protocol.localeCompare(b.protocol) ||
      (a.hostPort ?? 0) - (b.hostPort ?? 0),
  );
}

/**
 * Host part of an address, whatever surrounds it: `tcp://10.0.0.5:2375`,
 * `https://portainer.lan/`, `10.0.0.5:9001` or a bare name. `null` for a
 * local socket, which names no machine.
 */
export function addressHost(address: string | undefined): string | null {
  const trimmed = address?.trim();
  if (!trimmed) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(trimmed);
  if (scheme && ['unix', 'npipe'].includes(scheme[1].toLowerCase())) return null;
  const authority = trimmed.slice(scheme ? scheme[0].length : 0).split(/[/?#]/)[0];
  const host = authority.replace(/^[^@]*@/, '');
  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    return end > 0 ? host.slice(0, end + 1) : null;
  }
  return host.split(':')[0] || null;
}

/**
 * The machine published ports are reached on, as Portainer itself guesses
 * it: the environment's public address when one is set, else the address of
 * a remote Docker host, else Portainer's own host, which is where a local
 * socket's containers run.
 */
export function dockerHost({
  publicUrl,
  endpointUrl,
  portainerUrl,
}: {
  publicUrl?: string;
  endpointUrl?: string;
  portainerUrl: string;
}): string | null {
  return addressHost(publicUrl) ?? addressHost(endpointUrl) ?? addressHost(portainerUrl);
}

const TLS_PORTS = new Set([443, 8443, 9443]);
const LOOPBACK = /^(127\.|::1$|localhost$)/;

/**
 * Address to open a published port in a browser, or `null` when the phone
 * can't reach it: not TCP, not published, or bound to the host's loopback.
 * HTTPS is only a guess from well-known port numbers.
 */
export function portUrl(port: PublishedPort, host: string | null): string | null {
  if (port.protocol !== 'tcp' || port.hostPort === null) return null;
  if (port.hostIp !== null && LOOPBACK.test(port.hostIp)) return null;
  const target =
    port.hostIp === null ? host : port.hostIp.includes(':') ? `[${port.hostIp}]` : port.hostIp;
  if (!target) return null;
  const tls = TLS_PORTS.has(port.containerPort) || TLS_PORTS.has(port.hostPort);
  const scheme = tls ? 'https' : 'http';
  const defaultPort = tls ? 443 : 80;
  return `${scheme}://${target}${port.hostPort === defaultPort ? '' : `:${port.hostPort}`}`;
}

/** Labels as sorted pairs: Compose's own sit together under their prefix. */
export function sortedLabels(
  labels: Record<string, string> | null | undefined,
): [string, string][] {
  return Object.entries(labels ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Healthcheck runs Docker kept (the last five), newest first, with the
 * output's trailing newline dropped.
 */
export function healthLog(inspect: ContainerInspect): HealthLogEntry[] {
  return [...(inspect.State.Health?.Log ?? [])]
    .reverse()
    .map((entry) => ({ ...entry, Output: entry.Output.trimEnd() }));
}
