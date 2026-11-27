/**
 * Openflow sizing + pricing engine.
 *
 * Turns the customer sizing questionnaire (CDC, Non-CDC, SaaS/API, Files) into
 * runtime recommendations and a monthly cost estimate for both deployment models:
 *
 *  - Snowflake Deployment (SPCS): runtime compute pools + an always-on _CONTROL_POOL,
 *    billed in credits per node-hour by instance family (Service Consumption Table 1(d)).
 *  - BYOC: Openflow credits per active runtime vCPU-hour (Table 1(g)) plus the
 *    customer's own cloud (EC2/EKS) infrastructure, paid to the cloud provider.
 *
 * Both models also incur warehouse (CDC MERGE / loads), Snowpipe Streaming ingest
 * and telemetry costs. Every rate and heuristic lives in `Assumptions` and is
 * editable in the UI — defaults are indicative, not a quote.
 */

export type Deploy = 'SPCS' | 'BYOC';
export type RuntimeSize = 'S' | 'M' | 'L';
export type WhSize = 'XS' | 'S' | 'M' | 'L' | 'XL';
export type BatchFrequency = 'Hourly' | 'Every 4 hours' | 'Every 12 hours' | 'Daily' | 'Weekly';
export type ApiComplexity = 'Simple' | 'Medium' | 'Complex' | 'Advanced';
export type FileComplexity = 'Simple' | 'Medium' | 'Complex';
export type WorkloadKey = 'cdc' | 'nonCdc' | 'api' | 'files';

export const RUNTIME_SIZES: RuntimeSize[] = ['S', 'M', 'L'];
export const WH_SIZES: WhSize[] = ['XS', 'S', 'M', 'L', 'XL'];
export const RUNTIME_LABEL: Record<RuntimeSize, string> = { S: 'Small', M: 'Medium', L: 'Large' };
export const BATCHES_PER_DAY: Record<BatchFrequency, number> = {
  Hourly: 24,
  'Every 4 hours': 6,
  'Every 12 hours': 2,
  Daily: 1,
  Weekly: 1 / 7,
};

// ---------------------------------------------------------------- inputs

interface WorkloadBase {
  enabled: boolean;
  /** Openflow connector names (GA / Public Preview) chosen for this workload. */
  sources: string[];
  deploy: Deploy;
}

export interface CdcInput extends WorkloadBase {
  numDbs: number;
  avgDbSizeTb: number;
  avgTablesPerDb: number;
  changeEventsPerDayPerDb: number;
  avgRowKb: number;
  processing: 'Continuous' | 'Scheduled';
  mergeIntervalHours: number;
  sharedWarehouse: boolean;
  autoSuspendMin: number;
}

export interface NonCdcInput extends WorkloadBase {
  numDbs: number;
  avgDbSizeTb: number;
  totalTables: number;
  batchFrequency: BatchFrequency;
  changePct: number;
  sharedRuntime: boolean;
  sharedWarehouse: boolean;
  autoSuspendMin: number;
}

export interface ApiInput extends WorkloadBase {
  endpoints: number;
  callsPerEndpointPerDay: number;
  avgResponseKb: number;
  complexity: ApiComplexity;
}

export interface FilesInput extends WorkloadBase {
  filesPerMonth: number;
  avgFileMb: number;
  complexity: FileComplexity;
}

export interface CustomerInfo {
  name: string;
  cloud: 'AWS' | 'Azure' | 'GCP';
  region: string;
  /** Snowflake edition; with cloud + region it sets the list price per credit. */
  edition: string;
  /** True once the user types a contracted credit price instead of the region's list price. */
  priceOverride?: boolean;
  preparedBy: string;
  notes: string;
  /** The single deployment model the whole estimate is sized and priced for. */
  deploy: Deploy;
}

export interface Inputs {
  customer: CustomerInfo;
  cdc: CdcInput;
  nonCdc: NonCdcInput;
  api: ApiInput;
  files: FilesInput;
}

export const DEFAULT_INPUTS: Inputs = {
  customer: { name: '', cloud: 'AWS', region: 'US West (Oregon)', edition: 'Enterprise', preparedBy: '', notes: '', deploy: 'SPCS' },
  cdc: {
    enabled: true,
    sources: ['PostgreSQL', 'SQL Server (CDC)'],
    deploy: 'SPCS',
    numDbs: 4,
    avgDbSizeTb: 0.5,
    avgTablesPerDb: 150,
    changeEventsPerDayPerDb: 5_000_000,
    avgRowKb: 1,
    processing: 'Scheduled',
    mergeIntervalHours: 1,
    sharedWarehouse: true,
    autoSuspendMin: 1,
  },
  nonCdc: {
    enabled: true,
    sources: ['MongoDB'],
    deploy: 'SPCS',
    numDbs: 2,
    avgDbSizeTb: 0.2,
    totalTables: 200,
    batchFrequency: 'Daily',
    changePct: 5,
    sharedRuntime: true,
    sharedWarehouse: true,
    autoSuspendMin: 1,
  },
  api: {
    enabled: true,
    sources: ['Salesforce Bulk API', 'Workday'],
    deploy: 'SPCS',
    endpoints: 10,
    callsPerEndpointPerDay: 2_000,
    avgResponseKb: 20,
    complexity: 'Medium',
  },
  files: {
    enabled: false,
    sources: ['SharePoint'],
    deploy: 'SPCS',
    filesPerMonth: 50_000,
    avgFileMb: 2,
    complexity: 'Medium',
  },
};

// ---------------------------------------------------------------- assumptions

export interface Assumptions {
  creditPrice: number;
  daysPerMonth: number;
  runtimeVcpu: Record<RuntimeSize, number>;
  byoc: {
    creditsPerVcpuHour: number;
    ec2: Record<RuntimeSize, { instance: string; hourlyUsd: number; podsPerNode: number }>;
    fixedInfraMonthlyUsd: number;
  };
  spcs: {
    controlPool: { family: string; creditsPerHour: number; nodes: number };
    pools: Record<RuntimeSize, { family: string; creditsPerHour: number; podsPerNode: number }>;
  };
  ingest: {
    snowpipeStreamingCreditsPerGb: number;
    telemetryGbPerRuntimeMonth: number;
    telemetryCreditsPerGb: number;
  };
  warehouseCreditsPerHour: Record<WhSize, number>;
  heuristics: {
    maxNodesPerRuntime: number;
    cdcDbsPerRuntime: number;
    cdcSmallMaxGbDay: number;
    cdcMediumMaxGbDay: number;
    cdcGbPerNodeDay: Record<RuntimeSize, number>;
    snapshotGbPerNodeHour: Record<RuntimeSize, number>;
    snapshotWarehouseGbPerHour: number;
    mergeBaseMinutes: number;
    mergeMinutesPerGb: number;
    mergeMinutesPerTable: number;
    batchSmallMaxGb: number;
    batchMediumMaxGb: number;
    batchGbPerNodeHour: Record<RuntimeSize, number>;
    batchWindowHours: number;
    suspendRuntimesBetweenBatches: boolean;
    loadMinutesPerGb: number;
    apiVcpuHoursPerGb: Record<ApiComplexity, number>;
    apiCallsPerVcpuHour: Record<ApiComplexity, number>;
    fileSecondsPerFile: Record<FileComplexity, number>;
    peakFactor: number;
    whMaxGbDay: Record<Exclude<WhSize, 'XL'>, number>;
  };
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  creditPrice: 3,
  daysPerMonth: 30.4,
  // Openflow runtime t-shirt sizes (docs: cost-byoc, "Mapping runtimes to EC2 instance types").
  runtimeVcpu: { S: 1, M: 4, L: 8 },
  byoc: {
    creditsPerVcpuHour: 0.0225,
    ec2: {
      S: { instance: 'm7i.xlarge', hourlyUsd: 0.2016, podsPerNode: 3 },
      M: { instance: 'm7i.4xlarge', hourlyUsd: 0.8064, podsPerNode: 3 },
      L: { instance: 'm7i.8xlarge', hourlyUsd: 1.6128, podsPerNode: 3 },
    },
    fixedInfraMonthlyUsd: 400,
  },
  spcs: {
    controlPool: { family: 'CPU_X64_S', creditsPerHour: 0.11, nodes: 1 },
    pools: {
      S: { family: 'CPU_X64_S', creditsPerHour: 0.11, podsPerNode: 2 },
      M: { family: 'CPU_X64_M', creditsPerHour: 0.22, podsPerNode: 1 },
      L: { family: 'CPU_X64_SL', creditsPerHour: 0.41, podsPerNode: 1 },
    },
  },
  ingest: {
    snowpipeStreamingCreditsPerGb: 0.0037,
    telemetryGbPerRuntimeMonth: 2,
    telemetryCreditsPerGb: 0.0037,
  },
  warehouseCreditsPerHour: { XS: 1, S: 2, M: 4, L: 8, XL: 16 },
  heuristics: {
    maxNodesPerRuntime: 10,
    cdcDbsPerRuntime: 5,
    cdcSmallMaxGbDay: 50,
    cdcMediumMaxGbDay: 500,
    cdcGbPerNodeDay: { S: 100, M: 600, L: 1500 },
    snapshotGbPerNodeHour: { S: 10, M: 50, L: 120 },
    snapshotWarehouseGbPerHour: 250,
    mergeBaseMinutes: 2,
    mergeMinutesPerGb: 1.5,
    mergeMinutesPerTable: 0.01,
    batchSmallMaxGb: 20,
    batchMediumMaxGb: 200,
    batchGbPerNodeHour: { S: 20, M: 80, L: 160 },
    batchWindowHours: 1,
    suspendRuntimesBetweenBatches: false,
    loadMinutesPerGb: 0.5,
    apiVcpuHoursPerGb: { Simple: 0.5, Medium: 1, Complex: 2, Advanced: 4 },
    apiCallsPerVcpuHour: { Simple: 40_000, Medium: 20_000, Complex: 8_000, Advanced: 2_000 },
    fileSecondsPerFile: { Simple: 0.5, Medium: 3, Complex: 30 },
    peakFactor: 1.5,
    whMaxGbDay: { XS: 20, S: 200, M: 1000, L: 5000 },
  },
};

// ---------------------------------------------------------------- results

export interface RuntimeRec {
  size: RuntimeSize;
  runtimes: number;
  minNodes: number;
  maxNodes: number;
  /** Runtime node (pod) hours per day across all runtimes of this workload. */
  podHoursPerDay: number;
  /** Concurrent runtime nodes at peak, across all runtimes. */
  peakPods: number;
  /** Runtime nodes that never scale to zero — they pin whole pool / EC2 nodes 24×7. */
  alwaysOnPods: number;
}

export interface WarehouseRec {
  size: WhSize;
  count: number;
  hoursPerDay: number;
}

export interface CostLine {
  openflowCredits: number;
  warehouseCredits: number;
  ingestCredits: number;
  telemetryCredits: number;
  infraUsd: number;
}

export interface WorkloadResult {
  key: WorkloadKey;
  label: string;
  sources: string;
  deploy: Deploy;
  dailyGb: number;
  runtime: RuntimeRec;
  warehouse?: WarehouseRec;
  notes: string[];
  oneTime?: { gb: number; runtimeHours: number; credits: number };
  monthly: Record<Deploy, CostLine>;
}

export interface ModelTotal {
  credits: number;
  creditsUsd: number;
  infraUsd: number;
  monthlyUsd: number;
  annualUsd: number;
  breakdown: { category: string; usd: number }[];
}

export interface Estimate {
  workloads: WorkloadResult[];
  totals: Record<Deploy | 'Preferred', ModelTotal>;
  oneTimeCredits: number;
  oneTimeUsd: number;
}

// ---------------------------------------------------------------- engine

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pos = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

function whSizeFor(gbDay: number, a: Assumptions): WhSize {
  const t = a.heuristics.whMaxGbDay;
  if (gbDay <= t.XS) return 'XS';
  if (gbDay <= t.S) return 'S';
  if (gbDay <= t.M) return 'M';
  if (gbDay <= t.L) return 'L';
  return 'XL';
}

/** Size an always-on runtime from a vCPU-hours/day requirement. */
function sizeFromVcpuHours(needVcpuHoursDay: number, a: Assumptions): RuntimeRec {
  const h = a.heuristics;
  const avgVcpu = needVcpuHoursDay / 24;
  const size: RuntimeSize = avgVcpu <= 2 ? 'S' : avgVcpu <= 8 ? 'M' : 'L';
  const vcpu = a.runtimeVcpu[size];
  const avgNodes = Math.max(1, avgVcpu / vcpu);
  const peakNodesTotal = Math.max(1, Math.ceil(avgNodes * h.peakFactor));
  const runtimes = Math.max(1, Math.ceil(peakNodesTotal / h.maxNodesPerRuntime));
  return {
    size,
    runtimes,
    minNodes: 1,
    maxNodes: clamp(Math.ceil(peakNodesTotal / runtimes), 1, h.maxNodesPerRuntime),
    podHoursPerDay: Math.max(24 * runtimes, avgNodes * 24),
    peakPods: Math.max(runtimes, peakNodesTotal),
    alwaysOnPods: runtimes,
  };
}

function costLines(
  rt: RuntimeRec,
  dailyGb: number,
  wh: WarehouseRec | undefined,
  a: Assumptions,
): Record<Deploy, CostLine> {
  const d = a.daysPerMonth;
  // Runtimes are bin-packed onto nodes; always-on runtimes keep their nodes up all day.
  const nodeHoursDay = (podsPerNode: number) =>
    Math.max(rt.podHoursPerDay / podsPerNode, Math.ceil(rt.alwaysOnPods / podsPerNode) * 24);

  const pool = a.spcs.pools[rt.size];
  const poolNodeHoursDay = nodeHoursDay(pool.podsPerNode);

  const ec2 = a.byoc.ec2[rt.size];
  const ec2NodeHoursDay = nodeHoursDay(ec2.podsPerNode);

  const shared = {
    warehouseCredits: wh ? wh.count * wh.hoursPerDay * a.warehouseCreditsPerHour[wh.size] * d : 0,
    ingestCredits: dailyGb * d * a.ingest.snowpipeStreamingCreditsPerGb,
    telemetryCredits:
      rt.runtimes * a.ingest.telemetryGbPerRuntimeMonth * a.ingest.telemetryCreditsPerGb,
  };
  return {
    SPCS: { ...shared, openflowCredits: poolNodeHoursDay * pool.creditsPerHour * d, infraUsd: 0 },
    BYOC: {
      ...shared,
      openflowCredits: rt.podHoursPerDay * a.runtimeVcpu[rt.size] * a.byoc.creditsPerVcpuHour * d,
      infraUsd: ec2NodeHoursDay * ec2.hourlyUsd * d,
    },
  };
}

function sizeCdc(i: CdcInput, a: Assumptions): WorkloadResult {
  const h = a.heuristics;
  const numDbs = Math.max(1, Math.round(pos(i.numDbs)));
  const perDbGb = (pos(i.changeEventsPerDayPerDb) * pos(i.avgRowKb)) / 1e6;
  const dailyGb = perDbGb * numDbs;

  const runtimes = Math.ceil(numDbs / Math.max(1, h.cdcDbsPerRuntime));
  const gbPerRuntime = dailyGb / runtimes;
  const size: RuntimeSize =
    gbPerRuntime <= h.cdcSmallMaxGbDay ? 'S' : gbPerRuntime <= h.cdcMediumMaxGbDay ? 'M' : 'L';
  const nodes = clamp(Math.ceil(gbPerRuntime / h.cdcGbPerNodeDay[size]), 1, h.maxNodesPerRuntime);
  const maxNodes = clamp(Math.ceil(nodes * h.peakFactor), nodes, h.maxNodesPerRuntime);
  const runtime: RuntimeRec = {
    size,
    runtimes,
    minNodes: nodes,
    maxNodes,
    podHoursPerDay: runtimes * nodes * 24,
    peakPods: runtimes * nodes,
    alwaysOnPods: runtimes * nodes,
  };

  const whCount = i.sharedWarehouse ? 1 : numDbs;
  const gbPerWh = dailyGb / whCount;
  const tablesPerWh = (pos(i.avgTablesPerDb) * numDbs) / whCount;
  let whSize = whSizeFor(gbPerWh, a);
  if (i.sharedWarehouse && numDbs > 5 && whSize !== 'XL') {
    whSize = WH_SIZES[WH_SIZES.indexOf(whSize) + 1];
  }
  let hoursPerDay = 24;
  const notes: string[] = [];
  if (i.processing === 'Scheduled') {
    const interval = clamp(pos(i.mergeIntervalHours) || 1, 0.25, 24);
    const runs = 24 / interval;
    const runMin =
      h.mergeBaseMinutes +
      (gbPerWh / runs) * h.mergeMinutesPerGb +
      tablesPerWh * h.mergeMinutesPerTable +
      clamp(pos(i.autoSuspendMin), 1, 60);
    hoursPerDay = Math.min(24, (runs * runMin) / 60);
    notes.push(`${runs.toFixed(runs < 10 ? 1 : 0)} MERGE runs/day of ~${runMin.toFixed(1)} min each`);
  } else {
    notes.push('Continuous MERGE keeps the warehouse running 24×7');
  }
  const warehouse: WarehouseRec = { size: whSize, count: whCount, hoursPerDay };

  const snapGb = numDbs * pos(i.avgDbSizeTb) * 1024;
  const snapNodeHours = snapGb / h.snapshotGbPerNodeHour[size];
  const pool = a.spcs.pools[size];
  const snapWhCredits =
    (snapGb / h.snapshotWarehouseGbPerHour) * a.warehouseCreditsPerHour[whSize];
  notes.push(
    `${runtimes} runtime${runtimes > 1 ? 's' : ''} for ${numDbs} DB${numDbs > 1 ? 's' : ''} (${h.cdcDbsPerRuntime} DBs/runtime)`,
  );

  return {
    key: 'cdc',
    label: 'Database CDC',
    sources: i.sources.join(', '),
    deploy: i.deploy,
    dailyGb,
    runtime,
    warehouse,
    notes,
    oneTime: {
      gb: snapGb,
      runtimeHours: snapNodeHours,
      credits:
        snapWhCredits +
        snapGb * a.ingest.snowpipeStreamingCreditsPerGb +
        (i.deploy === 'SPCS'
          ? (snapNodeHours / pool.podsPerNode) * pool.creditsPerHour
          : snapNodeHours * a.runtimeVcpu[size] * a.byoc.creditsPerVcpuHour),
    },
    monthly: costLines(runtime, dailyGb, warehouse, a),
  };
}

function sizeNonCdc(i: NonCdcInput, a: Assumptions): WorkloadResult {
  const h = a.heuristics;
  const numDbs = Math.max(1, Math.round(pos(i.numDbs)));
  const totalGb = numDbs * pos(i.avgDbSizeTb) * 1024;
  const batchGb = (totalGb * clamp(pos(i.changePct), 0, 100)) / 100;
  const batches = BATCHES_PER_DAY[i.batchFrequency];
  const dailyGb = batchGb * batches;

  const runtimes = i.sharedRuntime ? 1 : numDbs;
  const gbPerRuntimeBatch = batchGb / runtimes;
  const size: RuntimeSize =
    gbPerRuntimeBatch <= h.batchSmallMaxGb ? 'S' : gbPerRuntimeBatch <= h.batchMediumMaxGb ? 'M' : 'L';
  const rate = h.batchGbPerNodeHour[size];
  const nodes = clamp(
    Math.ceil(gbPerRuntimeBatch / (rate * Math.max(0.1, h.batchWindowHours))),
    1,
    h.maxNodesPerRuntime,
  );
  const batchHours = Math.max(0.1, gbPerRuntimeBatch / (rate * nodes));
  const busyHoursDay = Math.min(24, batches * (batchHours + 0.1));
  const perRuntimePodHours = h.suspendRuntimesBetweenBatches
    ? busyHoursDay * nodes
    : 24 + (nodes - 1) * busyHoursDay;
  const runtime: RuntimeRec = {
    size,
    runtimes,
    minNodes: 1,
    maxNodes: nodes,
    podHoursPerDay: perRuntimePodHours * runtimes,
    peakPods: nodes * runtimes,
    alwaysOnPods: h.suspendRuntimesBetweenBatches ? 0 : runtimes,
  };

  const whCount = i.sharedWarehouse ? 1 : numDbs;
  const gbPerWhRun = batchGb / whCount;
  const runMin =
    h.mergeBaseMinutes +
    gbPerWhRun * h.loadMinutesPerGb +
    (pos(i.totalTables) / whCount) * h.mergeMinutesPerTable +
    clamp(pos(i.autoSuspendMin), 1, 60);
  const warehouse: WarehouseRec = {
    size: whSizeFor(dailyGb / whCount, a),
    count: whCount,
    hoursPerDay: Math.min(24, (batches * runMin) / 60),
  };

  const loadNodeHours = totalGb / rate;
  const pool = a.spcs.pools[size];
  return {
    key: 'nonCdc',
    label: 'Database batch & streaming',
    sources: i.sources.join(', '),
    deploy: i.deploy,
    dailyGb,
    runtime,
    warehouse,
    notes: [
      `${fmtNum(batchGb, 1)} GB changed per batch, ~${(batchHours * 60).toFixed(0)} min per batch`,
      h.suspendRuntimesBetweenBatches
        ? 'Runtimes suspended between batches'
        : 'Runtimes stay up at 1 node between batches',
      i.sharedRuntime ? 'One runtime shared across databases' : `${runtimes} dedicated runtimes`,
    ],
    oneTime: {
      gb: totalGb,
      runtimeHours: loadNodeHours,
      credits:
        totalGb * a.ingest.snowpipeStreamingCreditsPerGb +
        (i.deploy === 'SPCS'
          ? (loadNodeHours / pool.podsPerNode) * pool.creditsPerHour
          : loadNodeHours * a.runtimeVcpu[size] * a.byoc.creditsPerVcpuHour),
    },
    monthly: costLines(runtime, dailyGb, warehouse, a),
  };
}

function sizeApi(i: ApiInput, a: Assumptions): WorkloadResult {
  const h = a.heuristics;
  const calls = pos(i.endpoints) * pos(i.callsPerEndpointPerDay);
  const dailyGb = (calls * pos(i.avgResponseKb)) / 1e6;
  const need =
    dailyGb * h.apiVcpuHoursPerGb[i.complexity] + calls / Math.max(1, h.apiCallsPerVcpuHour[i.complexity]);
  const runtime = sizeFromVcpuHours(need, a);
  const notes = [
    `${fmtNum(calls, 0)} API calls/day, ~${fmtNum(need, 1)} vCPU-hours/day of work`,
    `${i.complexity} transformation profile`,
  ];
  if (i.complexity === 'Advanced') notes.push('Cortex AI / ML inference costs are not included');
  return {
    key: 'api',
    label: 'SaaS & APIs',
    sources: i.sources.join(', '),
    deploy: i.deploy,
    dailyGb,
    runtime,
    notes,
    monthly: costLines(runtime, dailyGb, undefined, a),
  };
}

function sizeFiles(i: FilesInput, a: Assumptions): WorkloadResult {
  const h = a.heuristics;
  const filesDay = pos(i.filesPerMonth) / a.daysPerMonth;
  const dailyGb = (filesDay * pos(i.avgFileMb)) / 1024;
  const need = (filesDay * h.fileSecondsPerFile[i.complexity]) / 3600;
  const runtime = sizeFromVcpuHours(need, a);
  const notes = [
    `${fmtNum(filesDay, 0)} files/day, ~${fmtNum(need, 1)} vCPU-hours/day of processing`,
  ];
  if (i.complexity === 'Complex') notes.push('OCR / NLP via Cortex AI functions is billed separately');
  return {
    key: 'files',
    label: 'Files & object storage',
    sources: i.sources.join(', '),
    deploy: i.deploy,
    dailyGb,
    runtime,
    notes,
    monthly: costLines(runtime, dailyGb, undefined, a),
  };
}

/** SPCS control pool or BYOC data plane — the always-on cost of having a deployment. */
const FIXED_LABEL = 'Control pool / data plane';

function emptyTotal(): ModelTotal {
  return { credits: 0, creditsUsd: 0, infraUsd: 0, monthlyUsd: 0, annualUsd: 0, breakdown: [] };
}

function total(lines: CostLine[], fixedCredits: number, fixedUsd: number, a: Assumptions, fixedLabel: string): ModelTotal {
  const sum = (k: keyof CostLine) => lines.reduce((s, l) => s + l[k], 0);
  const p = a.creditPrice;
  const breakdown = [
    { category: 'Openflow runtimes', usd: sum('openflowCredits') * p },
    { category: fixedLabel, usd: fixedCredits * p + fixedUsd },
    { category: 'Cloud infra (EC2)', usd: sum('infraUsd') },
    { category: 'Warehouse', usd: sum('warehouseCredits') * p },
    { category: 'Ingest + telemetry', usd: (sum('ingestCredits') + sum('telemetryCredits')) * p },
  ];
  const credits =
    sum('openflowCredits') + sum('warehouseCredits') + sum('ingestCredits') + sum('telemetryCredits') + fixedCredits;
  const infraUsd = sum('infraUsd') + fixedUsd;
  const monthlyUsd = credits * p + infraUsd;
  return { credits, creditsUsd: credits * p, infraUsd, monthlyUsd, annualUsd: monthlyUsd * 12, breakdown };
}

export function estimate(inputs: Inputs, a: Assumptions): Estimate {
  // Every workload is sized for the one deployment model chosen for the customer.
  const deploy: Deploy = inputs.customer.deploy === 'BYOC' ? 'BYOC' : 'SPCS';
  const workloads: WorkloadResult[] = [];
  if (inputs.cdc.enabled) workloads.push(sizeCdc({ ...inputs.cdc, deploy }, a));
  if (inputs.nonCdc.enabled) workloads.push(sizeNonCdc({ ...inputs.nonCdc, deploy }, a));
  if (inputs.api.enabled) workloads.push(sizeApi({ ...inputs.api, deploy }, a));
  if (inputs.files.enabled) workloads.push(sizeFiles({ ...inputs.files, deploy }, a));

  const controlCredits =
    a.spcs.controlPool.creditsPerHour * a.spcs.controlPool.nodes * 24 * a.daysPerMonth;
  const byocFixed = a.byoc.fixedInfraMonthlyUsd;

  const totals: Estimate['totals'] = {
    SPCS: emptyTotal(),
    BYOC: emptyTotal(),
    Preferred: emptyTotal(),
  };
  if (workloads.length > 0) {
    totals.SPCS = total(workloads.map((w) => w.monthly.SPCS), controlCredits, 0, a, FIXED_LABEL);
    totals.BYOC = total(workloads.map((w) => w.monthly.BYOC), 0, byocFixed, a, FIXED_LABEL);
    const usesSpcs = workloads.some((w) => w.deploy === 'SPCS');
    const usesByoc = workloads.some((w) => w.deploy === 'BYOC');
    totals.Preferred = total(
      workloads.map((w) => w.monthly[w.deploy]),
      usesSpcs ? controlCredits : 0,
      usesByoc ? byocFixed : 0,
      a,
      FIXED_LABEL,
    );
  }
  const oneTimeCredits = workloads.reduce((s, w) => s + (w.oneTime?.credits ?? 0), 0);
  return { workloads, totals, oneTimeCredits, oneTimeUsd: oneTimeCredits * a.creditPrice };
}

// ---------------------------------------------------------------- formatting

export function fmtNum(v: number, digits = 0): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtUsd(v: number, compact = false): string {
  const useCompact = compact && Math.abs(v) >= 100_000;
  return v.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: useCompact ? 'compact' : 'standard',
    minimumFractionDigits: 0,
    maximumFractionDigits: useCompact ? 1 : 0,
  });
}

export function fmtGb(gb: number): string {
  if (gb >= 1024) return `${fmtNum(gb / 1024, 1)} TB`;
  if (gb >= 1) return `${fmtNum(gb, 1)} GB`;
  return `${fmtNum(gb * 1024, 0)} MB`;
}

// ---------------------------------------------------------------- report / export

/** Freshness of the weekly reference data, carried into every export. */
export interface RefMeta {
  pricesAsOf: string | null;
  connectorsAsOf: string | null;
  pricesSource: string | null;
  live: boolean;
}

export const MODEL_LABEL: Record<Deploy, string> = {
  SPCS: 'Snowflake Deployment (SPCS)',
  BYOC: 'BYOC (customer AWS VPC)',
};

export function lineUsd(l: CostLine, creditPrice: number): number {
  return (l.openflowCredits + l.warehouseCredits + l.ingestCredits + l.telemetryCredits) * creditPrice + l.infraUsd;
}

/** Breakdown categories with the fixed cost named for the selected model. */
export function breakdownFor(e: Estimate, m: Deploy): { category: string; usd: number }[] {
  return e.totals[m].breakdown
    .map((b) => ({
      ...b,
      category: b.category === FIXED_LABEL ? (m === 'SPCS' ? 'SPCS control pool (always on)' : 'BYOC data plane (EKS, NAT, storage)') : b.category,
    }))
    .filter((b) => Math.round(b.usd) !== 0);
}

const yesNo = (b: boolean) => (b ? 'Yes' : 'No');
const list = (s: string[]) => (s.length ? s.join(', ') : 'Not specified');

/** Questionnaire answers per included workload, as label / value pairs (CSV and print report). */
export function workloadAnswers(inputs: Inputs): { title: string; rows: [string, string][] }[] {
  const out: { title: string; rows: [string, string][] }[] = [];
  const { cdc, nonCdc, api, files } = inputs;
  if (cdc.enabled)
    out.push({
      title: 'Database CDC',
      rows: [
        ['Sources', list(cdc.sources)],
        ['Number of databases', fmtNum(cdc.numDbs)],
        ['Avg database size (TB)', fmtNum(cdc.avgDbSizeTb, 2)],
        ['Avg tables per database', fmtNum(cdc.avgTablesPerDb)],
        ['Avg change events / day / database', fmtNum(cdc.changeEventsPerDayPerDb)],
        ['Average row size (KB)', fmtNum(cdc.avgRowKb, 2)],
        ['Processing', cdc.processing === 'Scheduled' ? `Scheduled, every ${fmtNum(cdc.mergeIntervalHours, 2)} h` : 'Continuous'],
        ['Warehouse shared across databases', yesNo(cdc.sharedWarehouse)],
        ['Warehouse auto-suspend (min)', fmtNum(cdc.autoSuspendMin)],
      ],
    });
  if (nonCdc.enabled)
    out.push({
      title: 'Database batch & streaming',
      rows: [
        ['Sources', list(nonCdc.sources)],
        ['Number of databases', fmtNum(nonCdc.numDbs)],
        ['Avg database size (TB)', fmtNum(nonCdc.avgDbSizeTb, 2)],
        ['Total tables', fmtNum(nonCdc.totalTables)],
        ['Batch frequency', nonCdc.batchFrequency],
        ['Data changed between batches (%)', fmtNum(nonCdc.changePct, 1)],
        ['Runtimes shared across databases', yesNo(nonCdc.sharedRuntime)],
        ['Warehouse shared', yesNo(nonCdc.sharedWarehouse)],
        ['Warehouse auto-suspend (min)', fmtNum(nonCdc.autoSuspendMin)],
      ],
    });
  if (api.enabled)
    out.push({
      title: 'SaaS & APIs',
      rows: [
        ['Sources', list(api.sources)],
        ['API endpoints', fmtNum(api.endpoints)],
        ['Calls per endpoint per day', fmtNum(api.callsPerEndpointPerDay)],
        ['Average response size (KB)', fmtNum(api.avgResponseKb, 1)],
        ['Transformation complexity', api.complexity],
      ],
    });
  if (files.enabled)
    out.push({
      title: 'Files & object storage',
      rows: [
        ['Sources', list(files.sources)],
        ['Files processed per month', fmtNum(files.filesPerMonth)],
        ['Average file size (MB)', fmtNum(files.avgFileMb, 1)],
        ['Processing complexity', files.complexity],
      ],
    });
  return out;
}

/** Key rates and rules used in the estimate, for the report's assumptions section. */
export function assumptionRows(a: Assumptions, m: Deploy): [string, string][] {
  const d = DEFAULT_ASSUMPTIONS;
  const mark = (v: number, dv: number) => (v !== dv ? ' (edited)' : '');
  const rows: [string, string][] = [['Price per credit (USD)', `$${a.creditPrice.toFixed(2)}`], ['Days per month', fmtNum(a.daysPerMonth, 1)]];
  if (m === 'SPCS') {
    rows.push([`Control pool ${a.spcs.controlPool.family} (credits/hr × nodes)`, `${a.spcs.controlPool.creditsPerHour} × ${a.spcs.controlPool.nodes}${mark(a.spcs.controlPool.creditsPerHour, d.spcs.controlPool.creditsPerHour)}`]);
    for (const s of RUNTIME_SIZES) {
      const p = a.spcs.pools[s];
      rows.push([`${RUNTIME_LABEL[s]} runtime pool ${p.family} (credits/hr, runtimes/node)`, `${p.creditsPerHour}, ${p.podsPerNode}${mark(p.creditsPerHour, d.spcs.pools[s].creditsPerHour)}`]);
    }
  } else {
    rows.push(['Openflow credits per vCPU-hour', `${a.byoc.creditsPerVcpuHour}${mark(a.byoc.creditsPerVcpuHour, d.byoc.creditsPerVcpuHour)}`]);
    rows.push(['Data plane (EKS, NAT, storage) USD/month', `$${fmtNum(a.byoc.fixedInfraMonthlyUsd)}${mark(a.byoc.fixedInfraMonthlyUsd, d.byoc.fixedInfraMonthlyUsd)}`]);
    for (const s of RUNTIME_SIZES) {
      const x = a.byoc.ec2[s];
      rows.push([`${RUNTIME_LABEL[s]} runtime EC2 ${x.instance} (USD/hr, runtimes/node)`, `$${x.hourlyUsd}, ${x.podsPerNode}${mark(x.hourlyUsd, d.byoc.ec2[s].hourlyUsd)}`]);
    }
  }
  rows.push(['Warehouse credits/hr (XS / S / M / L / XL)', WH_SIZES.map((w) => a.warehouseCreditsPerHour[w]).join(' / ')]);
  rows.push(['Snowpipe Streaming credits/GB', String(a.ingest.snowpipeStreamingCreditsPerGb)]);
  rows.push(['Telemetry credits/GB · GB per runtime per month', `${a.ingest.telemetryCreditsPerGb} · ${a.ingest.telemetryGbPerRuntimeMonth}`]);
  rows.push(['Max nodes per runtime · peak factor', `${a.heuristics.maxNodesPerRuntime} · ${a.heuristics.peakFactor}${mark(a.heuristics.maxNodesPerRuntime, d.heuristics.maxNodesPerRuntime)}`]);
  rows.push(['CDC databases per runtime', `${a.heuristics.cdcDbsPerRuntime}${mark(a.heuristics.cdcDbsPerRuntime, d.heuristics.cdcDbsPerRuntime)}`]);
  return rows;
}

const dateStr = (iso: string | null) => (iso ? iso.slice(0, 10) : 'Built-in snapshot');

/** Fixed column count so every row lines up when opened in Excel / Sheets. */
const CSV_COLS = 12;

/** Split "Label (unit)" into label + unit; turn "1,234" or "$1,234.50" into a plain number. */
function splitUnit(label: string): [string, string] {
  const m = label.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  return m ? [m[1], m[2]] : [label, ''];
}
function plain(v: string): string | number {
  const t = v.replace(/^\$/, '').trim();
  return /^-?[\d,]+(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : v.replace(/×/g, 'x').replace(/[—–]/g, '-').replace(/·/g, '|');
}

/**
 * Spreadsheet-ready CSV report: title block, UPPERCASE section headings, plain numeric
 * cells (no symbols or separators), units in headers and totals rows. Prepend a UTF-8 BOM
 * when saving so Excel detects the encoding.
 */
export function toCsv(inputs: Inputs, a: Assumptions, e: Estimate, ref?: RefMeta, generatedAt = new Date()): string {
  const m: Deploy = inputs.customer.deploy === 'BYOC' ? 'BYOC' : 'SPCS';
  const t = e.totals[m];
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const rows: (string | number)[][] = [];
  const section = (name: string) => {
    rows.push([]);
    rows.push([name.toUpperCase()]);
  };

  rows.push(['OPENFLOW SIZING & PRICING ESTIMATE']);
  rows.push(['Indicative estimate - not a quote']);
  rows.push([]);
  rows.push(['Customer', inputs.customer.name || '']);
  rows.push(['Prepared by', inputs.customer.preparedBy || '']);
  rows.push(['Generated (UTC)', generatedAt.toISOString().replace('T', ' ').slice(0, 16)]);
  rows.push(['Deployment model', MODEL_LABEL[m]]);
  rows.push(['Cloud', inputs.customer.cloud]);
  rows.push(['Region', inputs.customer.region]);
  rows.push(['Edition', inputs.customer.edition]);
  rows.push(['Price per credit (USD)', r2(a.creditPrice)]);
  rows.push(['Price basis', inputs.customer.priceOverride ? 'Contracted rate (manual override)' : 'On-demand list price for region and edition']);
  rows.push(['Credit prices as of', dateStr(ref?.pricesAsOf ?? null)]);
  rows.push(['Connector catalogue as of', dateStr(ref?.connectorsAsOf ?? null)]);

  section('Cost summary');
  rows.push(['Metric', 'Value', 'Unit']);
  rows.push(['Monthly cost', r2(t.monthlyUsd), 'USD']);
  rows.push(['Annual cost', r2(t.annualUsd), 'USD']);
  rows.push(['Snowflake credits per month', r1(t.credits), 'credits']);
  rows.push(['Snowflake credit cost per month', r2(t.creditsUsd), 'USD']);
  if (m === 'BYOC') rows.push(['Cloud provider cost per month', r2(t.infraUsd), 'USD']);
  rows.push(['One-time snapshot / initial load', r1(e.oneTimeCredits), 'credits']);
  rows.push(['One-time snapshot / initial load', r2(e.oneTimeUsd), 'USD']);

  section('Monthly cost breakdown');
  rows.push(['Category', 'Monthly cost (USD)', 'Share of total (%)']);
  const bd = breakdownFor(e, m);
  for (const b of bd) rows.push([b.category, r2(b.usd), t.monthlyUsd ? r1((b.usd / t.monthlyUsd) * 100) : 0]);
  rows.push(['Total', r2(bd.reduce((s, b) => s + b.usd, 0)), 100]);

  section('Recommended runtimes by workload');
  rows.push(['Workload', 'Sources', 'Daily volume (GB)', 'Runtime size', 'vCPU per node', 'Runtimes', 'Min nodes', 'Max nodes', 'Node-hours per day', 'Warehouses', 'Warehouse hours per day', 'Monthly cost (USD)']);
  let tot = 0;
  let totRt = 0;
  let totGb = 0;
  for (const w of e.workloads) {
    const c = lineUsd(w.monthly[m], a.creditPrice);
    tot += c;
    totRt += w.runtime.runtimes;
    totGb += w.dailyGb;
    rows.push([
      w.label,
      inputs[w.key].sources.join('; '),
      r2(w.dailyGb),
      RUNTIME_LABEL[w.runtime.size],
      a.runtimeVcpu[w.runtime.size],
      w.runtime.runtimes,
      w.runtime.minNodes,
      w.runtime.maxNodes,
      r1(w.runtime.podHoursPerDay),
      w.warehouse ? `${w.warehouse.count} x ${w.warehouse.size}` : '',
      w.warehouse ? r2(w.warehouse.hoursPerDay) : '',
      r2(c),
    ]);
  }
  rows.push(['Total (workloads)', '', r2(totGb), '', '', totRt, '', '', '', '', '', r2(tot)]);
  if (Math.abs(t.monthlyUsd - tot) > 0.005)
    rows.push([m === 'SPCS' ? 'Plus: SPCS control pool' : 'Plus: BYOC data plane', '', '', '', '', '', '', '', '', '', '', r2(t.monthlyUsd - tot)]);

  section('Sizing notes');
  rows.push(['Workload', 'Note']);
  for (const w of e.workloads) for (const n of w.notes) rows.push([w.label, plain(n)]);

  for (const wa of workloadAnswers(inputs)) {
    section(`Questionnaire - ${wa.title}`);
    rows.push(['Question', 'Answer', 'Unit']);
    for (const [q, v] of wa.rows) {
      const [label, unit] = splitUnit(q);
      rows.push([label, plain(v), unit]);
    }
  }

  section('Assumptions');
  rows.push(['Assumption', 'Value', 'Unit']);
  for (const [q, v] of assumptionRows(a, m)) {
    const [label, unit] = splitUnit(q);
    rows.push([plain(label), plain(v), plain(unit)]);
  }

  const esc = (c: string | number) => {
    const s = String(c);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows
    .map((r) => [...r, ...Array(Math.max(0, CSV_COLS - r.length)).fill('')].map(esc).join(','))
    .join('\r\n');
}
