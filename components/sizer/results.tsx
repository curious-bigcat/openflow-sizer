'use client';

import {
  type CostLine,
  type Deploy,
  type Estimate,
  RUNTIME_LABEL,
  fmtGb,
  fmtNum,
  fmtUsd,
} from '@/lib/openflow';

export const MODEL_COLOR: Record<Deploy, string> = { SPCS: 'var(--spcs)', BYOC: 'var(--byoc)' };
export const MODEL_TITLE: Record<Deploy, string> = {
  SPCS: 'Snowflake Deployment (SPCS)',
  BYOC: 'BYOC — customer VPC',
};

export function lineUsd(l: CostLine, creditPrice: number) {
  return (l.openflowCredits + l.warehouseCredits + l.ingestCredits + l.telemetryCredits) * creditPrice + l.infraUsd;
}

export function Verdict({ e, model, creditPrice }: { e: Estimate; model: Deploy; creditPrice: number }) {
  const t = e.totals[model];
  const empty = e.workloads.length === 0;
  const runtimes = e.workloads.reduce((s, w) => s + w.runtime.runtimes, 0);

  return (
    <section
      aria-label="Cost estimate"
      className="verdict relative overflow-hidden rounded-2xl bg-[var(--ink)] p-6 text-white shadow-lg ring-1 ring-white/10 sm:p-8"
    >
      <div className="relative flex items-center gap-2">
        <span className="size-2.5 rounded-full" style={{ background: MODEL_COLOR[model] }} />
        <span className="text-sm font-semibold tracking-wide">{MODEL_TITLE[model]}</span>
      </div>

      {empty ? (
        <p className="relative mt-6 text-base text-white/80">Include at least one workload to see an estimate.</p>
      ) : (
        <>
          <p className="relative mt-3 max-w-xl text-sm text-white/70">
            {fmtNum(runtimes)} runtime{runtimes === 1 ? '' : 's'} across {e.workloads.length} workload
            {e.workloads.length === 1 ? '' : 's'}, sized for {model === 'SPCS' ? 'Snowflake-hosted compute pools' : "the customer's own AWS account"}.
          </p>
          <div className="relative mt-5 font-display text-6xl leading-none tracking-tight tabular-nums sm:text-7xl lg:text-6xl xl:text-7xl">
            {fmtUsd(t.monthlyUsd, true)}
            <span className="ml-1.5 font-sans text-base font-normal text-white/50">/month</span>
          </div>
          <dl className="relative mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-white/10 pt-4 text-sm sm:grid-cols-4 lg:grid-cols-2">
            <Stat label="Annual" value={fmtUsd(t.annualUsd, true)} />
            <Stat label="Snowflake credits" value={`${fmtNum(t.credits, 0)}/mo`} />
            {model === 'BYOC' && <Stat label="Cloud provider bill" value={`${fmtUsd(t.infraUsd)}/mo`} />}
            <Stat label="One-time load" value={fmtUsd(e.oneTimeUsd)} />
            <Stat label="Credit price" value={`$${creditPrice.toFixed(2)}`} />
          </dl>
        </>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-white/60">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function WorkloadTable({ e, model, creditPrice }: { e: Estimate; model: Deploy; creditPrice: number }) {
  if (e.workloads.length === 0) {
    return (
      <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
        No workloads included yet — switch one on in step 2.
      </div>
    );
  }
  const rows = e.workloads.map((w) => ({ w, usd: lineUsd(w.monthly[model], creditPrice) }));
  const sum = rows.reduce((s, r) => s + r.usd, 0);
  const fixed = e.totals[model].monthlyUsd - sum;
  return (
    <div className="-mx-5 overflow-x-auto sm:mx-0">
      <table className="w-full min-w-[680px] text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-4 py-2.5 font-semibold">Workload</th>
            <th className="px-3 py-2.5 text-right font-semibold">Daily volume</th>
            <th className="px-3 py-2.5 font-semibold">Recommended runtime</th>
            <th className="px-3 py-2.5 font-semibold">Warehouse</th>
            <th className="px-4 py-2.5 text-right font-semibold">Monthly cost</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ w, usd }) => {
            const r = w.runtime;
            return (
              <tr key={w.key} className="border-b align-top even:bg-muted/30">
                <td className="px-4 py-3">
                  <div className="font-medium text-[var(--sf-heading)]">{w.label}</div>
                  <div className="text-xs text-muted-foreground">{w.sources || 'No sources selected'}</div>
                  {w.notes.length > 0 && (
                    <details className="mt-1.5 text-xs text-muted-foreground">
                      <summary className="cursor-pointer select-none font-medium text-[var(--sf-blue)] hover:underline">
                        Sizing notes ({w.notes.length})
                      </summary>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4">
                        {w.notes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{fmtGb(w.dailyGb)}</td>
                <td className="px-3 py-3">
                  <div className="font-medium">
                    {r.runtimes} × {RUNTIME_LABEL[r.size]}
                  </div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {r.minNodes}–{r.maxNodes} nodes · {fmtNum(r.podHoursPerDay, 0)} node-hrs/day
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {model === 'SPCS'
                      ? `Pool: ${r.size === 'S' ? 'CPU_X64_S' : r.size === 'M' ? 'CPU_X64_M' : 'CPU_X64_SL'}`
                      : `EC2: ${r.size === 'S' ? 'm7i.xlarge' : r.size === 'M' ? 'm7i.4xlarge' : 'm7i.8xlarge'}`}
                  </div>
                </td>
                <td className="px-3 py-3">
                  {w.warehouse ? (
                    <>
                      <div className="font-medium">
                        {w.warehouse.count} × {w.warehouse.size}
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {fmtNum(w.warehouse.hoursPerDay, 1)} hrs/day
                      </div>
                    </>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{fmtUsd(usd)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="text-sm">
          {Math.abs(fixed) > 0.5 && (
            <tr className="border-b text-muted-foreground">
              <td className="px-4 py-2" colSpan={4}>
                {model === 'SPCS' ? 'SPCS control pool (always on)' : 'BYOC data plane (EKS, NAT, storage)'}
              </td>
              <td className="px-4 py-2 text-right tabular-nums">{fmtUsd(fixed)}</td>
            </tr>
          )}
          <tr className="bg-[var(--sf-mid-blue)]/10 font-semibold text-[var(--sf-heading)]">
            <td className="px-4 py-3" colSpan={4}>
              Total per month
            </td>
            <td className="px-4 py-3 text-right tabular-nums">{fmtUsd(e.totals[model].monthlyUsd)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
