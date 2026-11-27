'use client';

import type { Deploy } from '@/lib/openflow';
import { cn } from '@/lib/utils';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';

const D = 'https://docs.snowflake.com/en/user-guide/data-integration/openflow';

interface Item {
  title: string;
  body: string;
  href?: string;
  /** Show only for this deployment model; omit for both. */
  only?: Deploy;
}

interface Group {
  name: string;
  items: Item[];
}

/**
 * Sizing considerations compiled from the Openflow cost & scaling docs (cost-spcs, cost-byoc) and
 * connector docs. Items marked `only` appear just for that deployment model.
 */
export const CONSIDERATION_GROUPS: Group[] = [
  {
    name: 'Runtimes & scaling',
    items: [
      {
        title: 'Runtime t-shirt sizes',
        body: 'Small = 1 vCPU / 2 GB, Medium = 4 vCPU / 10 GB, Large = 8 vCPU / 20 GB per runtime node. Pick the size from per-node throughput, then let min/max nodes absorb peaks.',
        href: `${D}/cost-byoc`,
      },
      {
        title: 'Min / max nodes drive cost',
        body: 'Runtimes scale between min and max nodes on CPU; you pay for every active node. Set min to steady-state load and max to the peak you must absorb (snapshots, month-end batches).',
        href: `${D}/cost-byoc`,
      },
      {
        title: 'Group connectors onto runtimes',
        body: 'Several connectors can share one runtime. Share runtimes for low-volume sources; isolate high-volume CDC or latency-sensitive flows on their own runtime so one source cannot starve another.',
      },
      {
        title: 'Separate dev / test from prod',
        body: 'Budget separate runtimes for non-production; they can be smaller and suspended when idle.',
      },
    ],
  },
  {
    name: 'Billing model',
    items: [
      {
        title: 'Compute pools billed per node-second',
        body: 'Openflow Compute Snowflake is billed per compute-pool node by instance family, per second with a 5-minute minimum. Several runtime pods are packed per pool node; a pool scales to 0 nodes when all its runtimes stop.',
        href: `${D}/cost-spcs`,
        only: 'SPCS',
      },
      {
        title: 'Always-on control pool',
        body: 'The deployment\'s _CONTROL_POOL runs Openflow management services as long as the deployment exists — even with no runtimes running. Include it in every SPCS estimate.',
        href: `${D}/cost-spcs`,
        only: 'SPCS',
      },
      {
        title: 'Billed per active runtime vCPU',
        body: 'Openflow Compute BYOC is billed per vCPU of active runtimes, per second with a 60-second minimum. Management processes are excluded from this charge.',
        href: `${D}/cost-byoc`,
        only: 'BYOC',
      },
      {
        title: 'Customer pays the cloud bill',
        body: 'EC2 node groups (m7i.xlarge / 4xlarge / 8xlarge for S / M / L), EKS, networking and storage are paid directly to AWS. The data plane costs money even with zero runtimes.',
        href: `${D}/cost-byoc`,
        only: 'BYOC',
      },
      {
        title: 'Credit price follows region & edition',
        body: 'This estimate uses the on-demand list price for the selected cloud, region and edition (refreshed weekly). Replace it with the customer\'s contracted capacity rate where known.',
      },
    ],
  },
  {
    name: 'Database CDC',
    items: [
      {
        title: 'Initial snapshot vs incremental',
        body: 'The first load copies every table and needs far more throughput than steady-state CDC. Size for incremental load, raise max nodes temporarily for the snapshot, and budget the one-time snapshot cost separately.',
      },
      {
        title: 'Warehouse for MERGE',
        body: 'Database CDC connectors need a standard warehouse for the initial snapshot and incremental MERGE. Scheduling MERGE (instead of continuous) is the main lever for warehouse cost.',
        href: `${D}/cost-spcs`,
      },
      {
        title: 'Share and auto-suspend warehouses',
        body: 'Sharing one warehouse across databases and setting a short auto-suspend (1–5 min) avoids paying for idle warehouses between merge runs.',
      },
      {
        title: 'Source database prerequisites',
        body: 'Log-based CDC needs source-side setup (e.g. logical replication, binlog, CDC/CT or XStream) and log retention long enough to survive connector downtime. Confirm with the DBA before sizing.',
        href: `${D}/connectors/about-openflow-connectors`,
      },
    ],
  },
  {
    name: 'Ingest, files & AI',
    items: [
      {
        title: 'Snowpipe Streaming & telemetry',
        body: 'Data loaded through Snowpipe Streaming and logs/metrics sent to the event table are billed as their own line items on top of runtime compute.',
        href: `${D}/cost-spcs`,
      },
      {
        title: 'Unstructured files and Cortex',
        body: 'Document connectors (SharePoint, Google Drive, Box) that prepare content for Cortex Search or AI extraction incur Cortex AI costs that are not included in this estimate.',
      },
      {
        title: 'API rate limits',
        body: 'SaaS sources are often bound by the vendor\'s API quotas rather than Openflow capacity; more nodes will not speed up a rate-limited API.',
      },
    ],
  },
  {
    name: 'Platform & networking',
    items: [
      {
        title: 'Availability by cloud',
        body: 'Snowflake Deployments (SPCS) are available on AWS, Azure and GCP commercial regions (with some exceptions); BYOC is available on AWS commercial regions only.',
        href: `${D}/connectors/about-openflow-connectors`,
      },
      {
        title: 'Network access to sources',
        body: 'SPCS runtimes reach sources through network rules / external access integrations or private connectivity; BYOC runs in the customer VPC next to the sources. Factor in data-transfer / egress charges for cross-region or internet sources.',
      },
      {
        title: 'Connector release stage & custom flows',
        body: 'Source lists show packaged Openflow connectors (GA / Public Preview) plus sources supported through processors in a custom flow (e.g. S3, ADLS, GCS, SFTP, generic JDBC). Preview connectors are covered by preview terms; custom flows need flow-design effort and are sized on the same runtime rules.',
        href: `${D}/connectors/about-openflow-connectors`,
      },
    ],
  },
];

export function Considerations({ model }: { model: Deploy }) {
  const groups = CONSIDERATION_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.only || i.only === model) }));
  const [open, setOpen] = useState(groups[0].name);

  return (
    <section className="mt-6 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Sizing considerations</h2>
        <span className="text-xs text-muted-foreground">
          For {model === 'SPCS' ? 'Snowflake Deployment (SPCS)' : 'BYOC'} · compiled from Openflow docs
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Consideration groups">
        {groups.map((g) => (
          <button
            key={g.name}
            role="tab"
            aria-selected={open === g.name}
            onClick={() => setOpen(g.name)}
            className={cn(
              'rounded-md border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
              open === g.name ? 'border-primary bg-primary text-primary-foreground' : 'border-input hover:bg-accent',
            )}
          >
            {g.name}
            <span className="ml-1.5 tabular-nums opacity-60">{g.items.length}</span>
          </button>
        ))}
      </div>
      <ul className="mt-4 grid gap-3 md:grid-cols-2" role="tabpanel">
        {groups
          .find((g) => g.name === open)
          ?.items.map((i) => (
            <li key={i.title} className="rounded-xl border border-dashed p-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-sm font-semibold">{i.title}</h3>
                {i.only && (
                  <span
                    className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{ color: i.only === 'SPCS' ? 'var(--spcs)' : 'var(--byoc)' }}
                  >
                    {i.only}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{i.body}</p>
              {i.href && (
                <a
                  href={i.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--spcs)] hover:underline"
                >
                  Docs <ExternalLink className="size-3" />
                </a>
              )}
            </li>
          ))}
      </ul>
    </section>
  );
}
