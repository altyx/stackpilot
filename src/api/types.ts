/** Types for the Portainer API and the Docker API exposed through its proxy. */

export type AuthMode = 'apiKey' | 'jwt';

export interface Session {
  /** Instance base URL, without the `/api` suffix (e.g. https://portainer.lan:9443). */
  baseUrl: string;
  mode: AuthMode;
  /** `ptr_...` access token in apiKey mode, JWT in jwt mode. */
  token: string;
  /** Set in jwt mode only, for display purposes. */
  username?: string;
}

export interface PortainerStatus {
  Version: string;
  InstanceID?: string;
}

/** Portainer environment types (`EndpointType`). */
export enum EndpointType {
  DockerLocal = 1,
  DockerAgent = 2,
  Azure = 3,
  DockerEdgeAgent = 4,
  KubernetesLocal = 5,
  KubernetesAgent = 6,
  KubernetesEdgeAgent = 7,
}

export interface Endpoint {
  Id: number;
  Name: string;
  Type: EndpointType;
  URL: string;
  GroupId?: number;
  Status: number; // 1 = up, 2 = down
  Snapshots?: DockerSnapshot[];
  /**
   * "Image up to date indicator" toggle, set per environment. Only exists in
   * Business Edition: the field is absent from Community Edition payloads.
   */
  EnableImageNotification?: boolean;
  /**
   * Address set in Portainer as the environment's public IP: where it opens
   * published ports. Empty when not set.
   */
  PublicURL?: string;
}

export interface DockerSnapshot {
  DockerVersion?: string;
  RunningContainerCount?: number;
  StoppedContainerCount?: number;
  HealthyContainerCount?: number;
  UnhealthyContainerCount?: number;
  ImageCount?: number;
  VolumeCount?: number;
  StackCount?: number;
  TotalCPU?: number;
  TotalMemory?: number;
}

export type ContainerState =
  'created' | 'running' | 'paused' | 'restarting' | 'removing' | 'exited' | 'dead';

export interface ContainerPort {
  IP?: string;
  PrivatePort: number;
  PublicPort?: number;
  Type: string;
}

export interface ContainerMount {
  Type: string;
  /** Set only for `volume`-type mounts. */
  Name?: string;
  Source: string;
  Destination: string;
  RW: boolean;
}

/** Item from `GET /containers/json`. */
export interface ContainerSummary {
  Id: string;
  Names: string[];
  Image: string;
  ImageID: string;
  Command: string;
  Created: number;
  State: ContainerState;
  Status: string;
  Ports: ContainerPort[];
  Labels: Record<string, string>;
  Mounts?: ContainerMount[];
  /** Networks the container is attached to, keyed by network name. */
  NetworkSettings?: { Networks?: Record<string, ContainerNetwork> | null } | null;
}

export interface ContainerNetwork {
  NetworkID: string;
  IPAddress?: string;
}

/** Subset of `GET /info` the overview reads. */
export interface DockerInfo {
  NCPU: number;
  /** Host memory, in bytes. */
  MemTotal: number;
  ServerVersion?: string;
  OperatingSystem?: string;
}

/** Subset of `GET /containers/{id}/stats?stream=false`. */
export interface ContainerStatsResponse {
  cpu_stats?: CpuStats;
  precpu_stats?: CpuStats;
  memory_stats?: {
    usage?: number;
    limit?: number;
    /** Page cache counters: `inactive_file` on cgroup v2, `total_inactive_file` on v1. */
    stats?: Record<string, number>;
  };
}

interface CpuStats {
  cpu_usage?: { total_usage?: number; percpu_usage?: number[] };
  system_cpu_usage?: number;
  online_cpus?: number;
}

/** Subset of `GET /system/df`. Sizes are -1 when Docker didn't compute them. */
export interface DiskUsageResponse {
  LayersSize?: number;
  Images?: { Size: number; SharedSize: number; Containers: number }[] | null;
  Containers?: { SizeRw?: number; State: string }[] | null;
  Volumes?: { Name: string; UsageData?: { Size: number; RefCount: number } | null }[] | null;
  BuildCache?: { Size: number; InUse: boolean }[] | null;
}

/** Item from `GET /images/json`. */
export interface ImageSummary {
  Id: string;
  ParentId: string;
  RepoTags: string[] | null;
  RepoDigests: string[] | null;
  Created: number;
  Size: number;
  SharedSize: number;
  Labels: Record<string, string> | null;
}

/** Item from `DELETE /images/{id}`: one entry per tag removed or layer deleted. */
export interface ImageDeleteItem {
  Untagged?: string;
  Deleted?: string;
}

/** Response from `POST /images/prune`. */
export interface ImagePruneResponse {
  ImagesDeleted: ImageDeleteItem[] | null;
  SpaceReclaimed: number;
}

/** Outcome of an image cleanup, with Docker's `null` turned into a list. */
export interface ImagePruneResult {
  deleted: ImageDeleteItem[];
  spaceReclaimed: number;
}

/**
 * Scope of an image cleanup, mirroring `docker image prune`: untagged images
 * only, or every image no container references (`--all`).
 */
export type ImagePruneScope = 'dangling' | 'unused';

/** Item from `GET /volumes`. */
export interface VolumeSummary {
  Name: string;
  Driver: string;
  Mountpoint: string;
  CreatedAt?: string;
  Scope: string;
  Labels: Record<string, string> | null;
  Options: Record<string, string> | null;
}

/** Response from `POST /volumes/prune`. */
export interface VolumePruneResponse {
  VolumesDeleted: string[] | null;
  SpaceReclaimed: number;
}

/** Outcome of a volume cleanup, with Docker's `null` turned into a list. */
export interface VolumePruneResult {
  deleted: string[];
  spaceReclaimed: number;
}

/**
 * Scope of a volume cleanup: anonymous volumes only (Docker's default since
 * Engine 23), or every unused volume, named ones included (`--all`).
 */
export type VolumePruneScope = 'anonymous' | 'all';

/** Item from `GET /networks`. */
export interface NetworkSummary {
  Id: string;
  Name: string;
  Driver: string;
  Scope: string;
  Created?: string;
  Internal?: boolean;
  Attachable?: boolean;
  Ingress?: boolean;
  EnableIPv6?: boolean;
  IPAM?: { Driver?: string; Config?: { Subnet?: string; Gateway?: string }[] | null } | null;
  Labels?: Record<string, string> | null;
}

export interface VolumeListResponse {
  Volumes: VolumeSummary[] | null;
  Warnings: string[] | null;
}

/** Subset of `GET /containers/{id}/json` used by the app. */
/** Host side of published ports, keyed `80/tcp`, as Docker reports them. */
export type PortBindings = Record<string, { HostIp?: string; HostPort?: string }[] | null>;

/** One healthcheck run, as Docker keeps the last few. */
export interface HealthLogEntry {
  Start: string;
  End: string;
  ExitCode: number;
  Output: string;
}

export interface ContainerInspect {
  Id: string;
  Name: string;
  Created: string;
  Image: string;
  /** Restarts Docker made under the restart policy since the last manual start. */
  RestartCount?: number;
  State: {
    Status: ContainerState;
    Running: boolean;
    Paused: boolean;
    Restarting: boolean;
    ExitCode: number;
    /** Set when the kernel ended the container out of memory. */
    OOMKilled?: boolean;
    StartedAt: string;
    FinishedAt: string;
    Health?: { Status: string; FailingStreak: number; Log?: HealthLogEntry[] | null };
  };
  Config: {
    Image: string;
    Env: string[] | null;
    Cmd: string[] | null;
    Labels: Record<string, string>;
    /** Ports the image declares, keyed `80/tcp`; published or not. */
    ExposedPorts?: Record<string, object> | null;
  };
  HostConfig: {
    RestartPolicy?: { Name: string; MaximumRetryCount: number };
    NetworkMode?: string;
    AutoRemove?: boolean;
    /** Configured bindings, keyed `80/tcp`: what a stopped container would publish. */
    PortBindings?: PortBindings | null;
  };
  Mounts: {
    Type: string;
    Source: string;
    Destination: string;
    RW: boolean;
  }[];
  NetworkSettings: {
    Networks: Record<string, { IPAddress: string; Gateway: string }>;
    /** Bindings in effect while running, keyed `80/tcp`; `null` when only exposed. */
    Ports?: PortBindings | null;
  };
  /** Added by Portainer's proxy on the container running Portainer itself. */
  IsPortainer?: boolean;
}

/**
 * Whether a container's image matches the one in its registry, as reported
 * by Portainer's "image up to date indicator" (Business Edition).
 */
export type ImageStatus = 'updated' | 'outdated' | 'processing' | 'unknown';

/** Payload of `GET /docker/{env}/containers/{id}/image_status`. */
export interface ImageStatusResponse {
  Status: string;
  Message?: string;
}

export type ContainerAction = 'start' | 'stop' | 'restart' | 'pause' | 'unpause' | 'kill';

/** How Portainer deploys a stack (`StackType`). */
export enum StackType {
  DockerSwarm = 1,
  DockerCompose = 2,
  Kubernetes = 3,
}

/** Whether Portainer considers the stack deployed (`StackStatus`). */
export enum StackStatus {
  Active = 1,
  Inactive = 2,
}

export interface StackEnv {
  name: string;
  value: string;
}

export interface StackGitConfig {
  URL: string;
  ReferenceName: string;
  ConfigFilePath: string;
}

export interface StackAutoUpdate {
  /** Polling interval such as `5m`, empty when only the webhook triggers. */
  Interval?: string;
  Webhook?: string;
  ForceUpdate?: boolean;
  ForcePullImage?: boolean;
}

/**
 * Stack recorded by Portainer (`GET /stacks`). Stacks deployed outside
 * Portainer only exist as Compose labels on their containers.
 */
export interface PortainerStack {
  Id: number;
  Name: string;
  Type: StackType;
  EndpointId: number;
  SwarmId?: string;
  EntryPoint: string;
  Env: StackEnv[] | null;
  Status: StackStatus;
  /** Unix seconds; 0 when unknown. */
  CreationDate: number;
  CreatedBy: string;
  UpdateDate: number;
  UpdatedBy: string;
  GitConfig?: StackGitConfig | null;
  AutoUpdate?: StackAutoUpdate | null;
  Webhook?: string;
  FromAppTemplate?: boolean;
}

/** Payload of `GET /stacks/{id}/file`. */
export interface StackFile {
  StackFileContent: string;
}

/** Grouped actions offered at the stack level. */
export type StackAction = Extract<ContainerAction, 'start' | 'stop'>;
