'use client';

import { NumberField, Toggle } from '@/components/sizer/fields';
import { Button } from '@/components/ui/button';
import {
  type Assumptions,
  DEFAULT_ASSUMPTIONS,
  type Deploy,
  RUNTIME_LABEL,
  RUNTIME_SIZES,
  WH_SIZES,
} from '@/lib/openflow';
import { cn } from '@/lib/utils';
import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';

type SetA = (fn: (prev: Assumptions) => Assumptions) => void;

/** Number of leaf values that differ from the defaults (shown in the collapsed summary). */
export function countEdited(a: unknown, d: unknown = DEFAULT_ASSUMPTIONS): number {
  if (typeof a !== 'object' || a === null) return a === d ? 0 : 1;
  return Object.entries(a as Record<string, unknown>).reduce(
    (n, [k, v]) => n + countEdited(v, (d as Record<string, unknown> | undefined)?.[k]),
    0,
  );
}

function Group({
  title,
  note,
  defaultOpen = false,
  children,
}: {
  title: string;
  note?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <span>
          <span className="block text-sm font-semibold">{title}</span>
          {note && <span className="block text-xs text-muted-foreground">{note}</span>}
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="grid gap-3 border-t px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>}
    </div>
  );
}

export function AssumptionsPanel({ a, setA, model }: { a: Assumptions; setA: SetA; model: Deploy }) {
  const [open, setOpen] = useState(false);
  const h = a.heuristics;
  const setH = (p: Partial<Assumptions['heuristics']>) =>
    setA((x) => ({ ...x, heuristics: { ...x.heuristics, ...p } }));
  // Credit price follows the selected region / edition, so it isn't counted as an edit here.
  const edited = countEdited({ ...a, creditPrice: DEFAULT_ASSUMPTIONS.creditPrice });
  const summary =
    model === 'SPCS'
      ? `SPCS pools ${RUNTIME_SIZES.map((s) => a.spcs.pools[s].family.replace('CPU_X64_', '')).join(' / ')} · control pool ${a.spcs.controlPool.creditsPerHour} cr/hr`
      : `BYOC ${a.byoc.creditsPerVcpuHour} cr/vCPU-hr · EC2 ${RUNTIME_SIZES.map((s) => a.byoc.ec2[s].instance.replace('m7i.', '')).join(' / ')}`;

  return (
    <section className="mt-6 rounded-2xl border bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:px-6"
      >
        <SlidersHorizontal className="size-4 text-[var(--sf-blue)]" />
        <span className="text-sm font-semibold">Pricing &amp; sizing assumptions</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          ${a.creditPrice.toFixed(2)}/credit · {summary} · max {h.maxNodesPerRuntime} nodes/runtime
        </span>
        {edited > 0 && (
          <span className="rounded-full bg-[color-mix(in_srgb,var(--sf-orange)_18%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sf-orange-ink)]">
            {edited} edited
          </span>
        )}
        <span className="ml-auto flex items-center gap-1 text-xs font-medium text-[var(--sf-blue)]">
          {open ? 'Collapse' : 'Expand to edit'}
          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
        </span>
      </button>

      {open && (
        <div className="space-y-3 border-t px-5 pb-5 pt-4 sm:px-6">
          <p className="text-xs text-muted-foreground">
            Defaults are indicative. Confirm rates against the current Snowflake Service Consumption Table
            ({model === 'SPCS' ? 'Table 1(d), SPCS compute' : 'Table 1(g), Openflow BYOC'})
            {model === 'BYOC' ? " and the customer's AWS price list" : ''}.
          </p>

          <Group title="Commercials" note="Credit price follows the selected region & edition unless overridden" defaultOpen>
            <NumberField label="Price per credit" unit="USD" value={a.creditPrice} onChange={(creditPrice) => setA((x) => ({ ...x, creditPrice }))} />
            <NumberField label="Days per month" value={a.daysPerMonth} onChange={(daysPerMonth) => setA((x) => ({ ...x, daysPerMonth }))} />
          </Group>

          {model === 'SPCS' ? (
            <Group title="Snowflake Deployment (SPCS) compute" note="Compute pool credits/hour by instance family; runtimes packed per node">
              <NumberField label={`Control pool (${a.spcs.controlPool.family})`} unit="cr/hr" value={a.spcs.controlPool.creditsPerHour} onChange={(creditsPerHour) => setA((x) => ({ ...x, spcs: { ...x.spcs, controlPool: { ...x.spcs.controlPool, creditsPerHour } } }))} />
              <NumberField label="Control pool nodes" step={1} value={a.spcs.controlPool.nodes} onChange={(nodes) => setA((x) => ({ ...x, spcs: { ...x.spcs, controlPool: { ...x.spcs.controlPool, nodes } } }))} />
              {RUNTIME_SIZES.map((s) => (
                <PoolRow key={s} s={s} a={a} setA={setA} />
              ))}
            </Group>
          ) : (
            <Group title="BYOC — customer AWS account" note="Openflow credits per active vCPU-hour, EC2 node groups and the data plane">
              <NumberField label="Openflow credits per vCPU-hour" value={a.byoc.creditsPerVcpuHour} onChange={(creditsPerVcpuHour) => setA((x) => ({ ...x, byoc: { ...x.byoc, creditsPerVcpuHour } }))} />
              <NumberField label="Data plane (EKS, NAT, storage)" unit="USD/mo" value={a.byoc.fixedInfraMonthlyUsd} onChange={(fixedInfraMonthlyUsd) => setA((x) => ({ ...x, byoc: { ...x.byoc, fixedInfraMonthlyUsd } }))} />
              {RUNTIME_SIZES.map((s) => (
                <Ec2Row key={s} s={s} a={a} setA={setA} />
              ))}
            </Group>
          )}

          <Group title="Warehouse, ingest & telemetry">
            {WH_SIZES.map((w) => (
              <NumberField key={w} label={`Warehouse ${w}`} unit="cr/hr" value={a.warehouseCreditsPerHour[w]} onChange={(v) => setA((x) => ({ ...x, warehouseCreditsPerHour: { ...x.warehouseCreditsPerHour, [w]: v } }))} />
            ))}
            <NumberField label="Snowpipe Streaming" unit="cr/GB" value={a.ingest.snowpipeStreamingCreditsPerGb} onChange={(snowpipeStreamingCreditsPerGb) => setA((x) => ({ ...x, ingest: { ...x.ingest, snowpipeStreamingCreditsPerGb } }))} />
            <NumberField label="Telemetry" unit="cr/GB" value={a.ingest.telemetryCreditsPerGb} onChange={(telemetryCreditsPerGb) => setA((x) => ({ ...x, ingest: { ...x.ingest, telemetryCreditsPerGb } }))} />
            <NumberField label="Telemetry per runtime" unit="GB/mo" value={a.ingest.telemetryGbPerRuntimeMonth} onChange={(telemetryGbPerRuntimeMonth) => setA((x) => ({ ...x, ingest: { ...x.ingest, telemetryGbPerRuntimeMonth } }))} />
          </Group>

          <Group title="Runtime sizing rules" note="Rules of thumb; tune to the customer's benchmark">
            <NumberField label="Max nodes per runtime" step={1} value={h.maxNodesPerRuntime} onChange={(maxNodesPerRuntime) => setH({ maxNodesPerRuntime })} />
            <NumberField label="Peak / average factor" value={h.peakFactor} onChange={(peakFactor) => setH({ peakFactor })} />
            <NumberField label="CDC databases per runtime" step={1} value={h.cdcDbsPerRuntime} onChange={(cdcDbsPerRuntime) => setH({ cdcDbsPerRuntime })} />
            <NumberField label="CDC Small up to" unit="GB/day" value={h.cdcSmallMaxGbDay} onChange={(cdcSmallMaxGbDay) => setH({ cdcSmallMaxGbDay })} />
            <NumberField label="CDC Medium up to" unit="GB/day" value={h.cdcMediumMaxGbDay} onChange={(cdcMediumMaxGbDay) => setH({ cdcMediumMaxGbDay })} />
            {RUNTIME_SIZES.map((s) => (
              <NumberField key={`cdc${s}`} label={`CDC ${RUNTIME_LABEL[s]} throughput`} unit="GB/node/day" value={h.cdcGbPerNodeDay[s]} onChange={(v) => setH({ cdcGbPerNodeDay: { ...h.cdcGbPerNodeDay, [s]: v } })} />
            ))}
            {RUNTIME_SIZES.map((s) => (
              <NumberField key={`batch${s}`} label={`Batch ${RUNTIME_LABEL[s]} throughput`} unit="GB/node/hr" value={h.batchGbPerNodeHour[s]} onChange={(v) => setH({ batchGbPerNodeHour: { ...h.batchGbPerNodeHour, [s]: v } })} />
            ))}
            <NumberField label="Batch window" unit="hours" value={h.batchWindowHours} onChange={(batchWindowHours) => setH({ batchWindowHours })} />
          </Group>

          <Group title="Snapshot, MERGE & load timings">
            {RUNTIME_SIZES.map((s) => (
              <NumberField key={`snap${s}`} label={`Snapshot ${RUNTIME_LABEL[s]}`} unit="GB/node/hr" value={h.snapshotGbPerNodeHour[s]} onChange={(v) => setH({ snapshotGbPerNodeHour: { ...h.snapshotGbPerNodeHour, [s]: v } })} />
            ))}
            <NumberField label="Snapshot warehouse" unit="GB/hr" value={h.snapshotWarehouseGbPerHour} onChange={(snapshotWarehouseGbPerHour) => setH({ snapshotWarehouseGbPerHour })} />
            <NumberField label="MERGE base" unit="min" value={h.mergeBaseMinutes} onChange={(mergeBaseMinutes) => setH({ mergeBaseMinutes })} />
            <NumberField label="MERGE per GB" unit="min" value={h.mergeMinutesPerGb} onChange={(mergeMinutesPerGb) => setH({ mergeMinutesPerGb })} />
            <NumberField label="MERGE per table" unit="min" value={h.mergeMinutesPerTable} onChange={(mergeMinutesPerTable) => setH({ mergeMinutesPerTable })} />
            <NumberField label="Batch load per GB" unit="min" value={h.loadMinutesPerGb} onChange={(loadMinutesPerGb) => setH({ loadMinutesPerGb })} />
            <div className="sm:col-span-2 lg:col-span-4">
              <Toggle
                label="Suspend batch runtimes between batches"
                hint="Off: runtimes idle at 1 node between batches"
                checked={h.suspendRuntimesBetweenBatches}
                onChange={(suspendRuntimesBetweenBatches) => setH({ suspendRuntimesBetweenBatches })}
              />
            </div>
          </Group>

          <div className="flex justify-end">
            <Button variant="outline" size="sm" disabled={edited === 0} onClick={() => setA((x) => ({ ...DEFAULT_ASSUMPTIONS, creditPrice: x.creditPrice }))}>
              <RotateCcw className="size-4" /> Reset assumptions to defaults
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function PoolRow({ s, a, setA }: { s: 'S' | 'M' | 'L'; a: Assumptions; setA: SetA }) {
  const p = a.spcs.pools[s];
  const upd = (patch: Partial<typeof p>) =>
    setA((x) => ({ ...x, spcs: { ...x.spcs, pools: { ...x.spcs.pools, [s]: { ...x.spcs.pools[s], ...patch } } } }));
  return (
    <>
      <NumberField label={`${RUNTIME_LABEL[s]} → ${p.family}`} unit="cr/hr" value={p.creditsPerHour} onChange={(creditsPerHour) => upd({ creditsPerHour })} />
      <NumberField label={`${RUNTIME_LABEL[s]} runtimes per node`} step={1} min={1} value={p.podsPerNode} onChange={(podsPerNode) => upd({ podsPerNode: Math.max(1, podsPerNode) })} />
    </>
  );
}

function Ec2Row({ s, a, setA }: { s: 'S' | 'M' | 'L'; a: Assumptions; setA: SetA }) {
  const e = a.byoc.ec2[s];
  const upd = (patch: Partial<typeof e>) =>
    setA((x) => ({ ...x, byoc: { ...x.byoc, ec2: { ...x.byoc.ec2, [s]: { ...x.byoc.ec2[s], ...patch } } } }));
  return (
    <>
      <NumberField label={`${RUNTIME_LABEL[s]} → ${e.instance}`} unit="USD/hr" value={e.hourlyUsd} onChange={(hourlyUsd) => upd({ hourlyUsd })} />
      <NumberField label={`${RUNTIME_LABEL[s]} runtimes per EC2 node`} step={1} min={1} value={e.podsPerNode} onChange={(podsPerNode) => upd({ podsPerNode: Math.max(1, podsPerNode) })} />
    </>
  );
}
