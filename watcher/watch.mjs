#!/usr/bin/env node
/**
 * Watches the Docker event stream exposed by Portainer and pushes an Expo
 * notification when a container goes down.
 *
 * The `/events` stream is a long-lived HTTP connection that emits one JSON
 * object per line. It is kept open and re-established with exponential
 * backoff, rather than polling the API in a loop.
 */

import http from 'node:http';
import https from 'node:https';

const config = {
  portainerUrl: required('PORTAINER_URL')
    .replace(/\/+$/, '')
    .replace(/\/api$/i, ''),
  portainerToken: required('PORTAINER_TOKEN'),
  endpointId: Number(required('ENDPOINT_ID')),
  pushTokens: required('EXPO_PUSH_TOKENS')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean),
  /** Containers to ignore, by exact name, comma-separated. */
  ignore: new Set(
    (process.env.IGNORE_CONTAINERS ?? '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  ),
  /** De-duplication window: the same alert is not repeated within this delay. */
  dedupeSeconds: Number(process.env.DEDUPE_SECONDS ?? 120),
  /** Accepts Portainer's self-signed certificate, for this stream only. */
  insecureTls: /^(1|true|yes|on)$/i.test(process.env.PORTAINER_INSECURE_TLS ?? ''),
};

function required(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing environment variable: ${name}`);
    process.exit(1);
  }
  return value;
}

if (Number.isNaN(config.endpointId)) {
  console.error('ENDPOINT_ID must be an integer.');
  process.exit(1);
}

/** Overridable for tests; in production, keep the default. */
const EXPO_PUSH_URL = process.env.EXPO_PUSH_URL ?? 'https://exp.host/--/api/v2/push/send';

/**
 * Signals sent to reload or poke an app (`docker kill -s HUP`), not to stop
 * it: a `die` after one of these is not requested. Linux numbering.
 */
const NON_STOPPING_SIGNALS = new Set(['1', '10', '12']);

/** Covers a long `stop_grace_period`, between the `kill` and the `die`. */
const REQUESTED_STOP_WINDOW_MS = 10 * 60_000;

/**
 * Containers Docker was just asked to stop, by ID, with the time of the
 * request. Every requested stop (`docker stop`, `kill`, `restart`, `compose
 * down`, the app's buttons) emits a `kill` before the `die`; a crash or an
 * OOM dies without one.
 */
const requestedStops = new Map();

function takeRequestedStop(containerId) {
  const at = requestedStops.get(containerId);
  requestedStops.delete(containerId);
  return at !== undefined && Date.now() - at <= REQUESTED_STOP_WINDOW_MS;
}

/**
 * What deserves waking someone up. `die` is deliberately filtered: a
 * requested stop must not trigger an alert, whatever its exit code. A
 * process that doesn't trap SIGTERM (a shell as PID 1, many apps) is
 * SIGKILLed when the stop times out and exits with 137, and some apps exit
 * with 1 on SIGTERM.
 */
function describeEvent(event) {
  const action = event.Action ?? '';
  const attributes = event.Actor?.Attributes ?? {};
  const containerId = event.Actor?.ID ?? '';
  const name = attributes.name ?? (containerId.slice(0, 12) || 'container');

  if (action === 'kill') {
    if (!NON_STOPPING_SIGNALS.has(attributes.signal)) requestedStops.set(containerId, Date.now());
    return null;
  }
  if (action === 'die') {
    const requested = takeRequestedStop(containerId);
    const exitCode = attributes.exitCode ?? '0';
    if (exitCode === '0' || requested) return null;
    return { name, reason: `Exited abnormally (code ${exitCode})`, key: `die:${exitCode}` };
  }
  if (action === 'destroy') {
    requestedStops.delete(containerId);
    return null;
  }
  if (action === 'health_status: unhealthy') {
    return { name, reason: 'Became unhealthy', key: 'unhealthy' };
  }
  if (action === 'oom') {
    return { name, reason: 'Out of memory (OOM)', key: 'oom' };
  }
  if (action === 'restart') {
    return { name, reason: 'Restarted', key: 'restart' };
  }
  return null;
}

const recentAlerts = new Map();

/** Docker can repeat an event when a container is stuck in a restart loop. */
function isDuplicate(containerId, key) {
  const now = Date.now();
  for (const [seen, at] of recentAlerts) {
    if (now - at > config.dedupeSeconds * 1000) recentAlerts.delete(seen);
  }
  const fingerprint = `${containerId}:${key}`;
  if (recentAlerts.has(fingerprint)) return true;
  recentAlerts.set(fingerprint, now);
  return false;
}

/**
 * Portainer's `InstanceID`, sent with each alert: the app knows several
 * servers, by the address the phone uses, which is rarely the one this
 * service reaches Portainer by. Null until `/api/status` has answered; an
 * alert without it opens on the app's current server.
 */
let instanceId = null;

async function resolveInstanceId() {
  if (instanceId) return;
  try {
    const response = await get(`${config.portainerUrl}/api/status`);
    const body = await readAll(response);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error(`HTTP ${response.statusCode}`);
    }
    const status = JSON.parse(body);
    if (typeof status.InstanceID === 'string' && status.InstanceID) {
      instanceId = status.InstanceID;
      console.log(`Portainer instance ${instanceId}.`);
    }
  } catch (error) {
    console.error(
      `Cannot read the Portainer instance id (${describeConnectionError(error)}): ` +
        'alerts will open on the server currently selected in the app.',
    );
  }
}

async function push(alert, containerId) {
  const messages = config.pushTokens.map((to) => ({
    to,
    sound: 'default',
    title: alert.name,
    body: alert.reason,
    priority: 'high',
    channelId: 'containers',
    data: {
      ...(instanceId ? { instanceId } : {}),
      endpointId: config.endpointId,
      containerId,
      containerName: alert.name,
      reason: alert.reason,
    },
  }));

  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages),
  });

  if (!response.ok) {
    console.error(`Expo refused the push (HTTP ${response.status}): ${await response.text()}`);
    return;
  }

  // Expo answers 200 even when a token is invalid: the detail is in the tickets.
  const { data } = await response.json();
  for (const ticket of data ?? []) {
    if (ticket.status === 'error') {
      console.error(`Ticket error: ${ticket.message} (${ticket.details?.error ?? '?'})`);
    }
  }
  console.log(`Alert sent: ${alert.name} — ${alert.reason}`);
}

function eventsUrl() {
  const filters = encodeURIComponent(JSON.stringify({ type: ['container'] }));
  return `${config.portainerUrl}/api/endpoints/${config.endpointId}/docker/events?filters=${filters}`;
}

/**
 * Requests to Portainer go through `node:https` rather than `fetch`, so TLS
 * verification is only relaxed on these connections. `NODE_TLS_REJECT_UNAUTHORIZED=0`
 * would relax it for the whole process, including the push to Expo, which
 * crosses the Internet.
 */
function get(rawUrl) {
  const url = new URL(rawUrl);
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const request = client.request(
      url,
      {
        headers: { 'X-API-Key': config.portainerToken, Accept: 'application/json' },
        rejectUnauthorized: !config.insecureTls,
      },
      resolve,
    );
    request.on('error', reject);
    request.end();
  });
}

function openEventStream() {
  return get(eventsUrl());
}

const TLS_ERRORS = new Set([
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);

function describeConnectionError(error) {
  if (TLS_ERRORS.has(error?.code)) {
    return (
      `Certificate rejected (${error.code}). By default Portainer presents a ` +
      'self-signed certificate: if this service and Portainer run on the same ' +
      'machine, set PORTAINER_INSECURE_TLS=1. Otherwise, give Portainer a valid ' +
      'certificate.'
    );
  }
  // A connection failure often surfaces as an AggregateError (dual IPv4/IPv6
  // stack) with an empty message: without this case, the log would say nothing.
  if (error instanceof AggregateError) {
    const causes = [...new Set(error.errors.map((e) => e.code || e.message).filter(Boolean))];
    return `Cannot connect (${causes.join(', ') || 'unknown cause'}).`;
  }
  return error?.message || error?.code || String(error);
}

async function readAll(stream) {
  let text = '';
  for await (const chunk of stream) text += chunk.toString('utf8');
  return text;
}

async function consumeEvents() {
  await resolveInstanceId();
  let response;
  try {
    response = await openEventStream();
  } catch (error) {
    throw new Error(describeConnectionError(error));
  }

  if (response.statusCode < 200 || response.statusCode >= 300) {
    const body = await readAll(response);
    throw new Error(`Portainer refused the stream (HTTP ${response.statusCode}): ${body.trim()}`);
  }

  console.log(`Connected to the event stream of environment ${config.endpointId}.`);

  let buffer = '';
  for await (const chunk of response) {
    buffer += Buffer.from(chunk).toString('utf8');

    // The stream is NDJSON: a line can arrive split across two packets.
    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) handleLine(line);
    }
  }

  throw new Error('The server closed the stream.');
}

function handleLine(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    console.error(`Ignoring unreadable line: ${line.slice(0, 120)}`);
    return;
  }

  const alert = describeEvent(event);
  if (!alert) return;
  if (config.ignore.has(alert.name)) return;

  const containerId = event.Actor?.ID ?? '';
  if (isDuplicate(containerId, alert.key)) return;

  push(alert, containerId).catch((error) => console.error(`Push failed: ${error.message}`));
}

async function main() {
  console.log(
    `Watching ${config.portainerUrl} · environment ${config.endpointId} · ${config.pushTokens.length} device(s).`,
  );
  if (config.insecureTls) {
    console.log(
      'TLS verification disabled for the Portainer stream. The push to Expo is still verified.',
    );
  }

  let backoff = 1000;
  for (;;) {
    try {
      await consumeEvents();
      backoff = 1000;
    } catch (error) {
      console.error(`Stream interrupted: ${error.message}`);
    }
    console.log(`Retrying in ${Math.round(backoff / 1000)} s.`);
    await new Promise((resolve) => setTimeout(resolve, backoff));
    backoff = Math.min(backoff * 2, 60_000);
  }
}

main();
