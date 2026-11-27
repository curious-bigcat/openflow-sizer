'use client';

import { CONSIDERATION_GROUPS } from '@/components/sizer/considerations';
import {
  type Assumptions,
  type Deploy,
  type Estimate,
  type Inputs,
  MODEL_LABEL,
  RUNTIME_LABEL,
  type RefMeta,
  assumptionRows,
  breakdownFor,
  fmtGb,
  fmtNum,
  fmtUsd,
  lineUsd,
  workloadAnswers,
} from '@/lib/openflow';
import type React from 'react';

const fmtDate = (d: Date | string | null) => {
  if (!d) return 'built-in snapshot';
  const x = typeof d === 'string' ? new Date(d) : d;
  return Number.isNaN(x.getTime())
    ? String(d)
    : x.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' });
};

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-2 border-b-2 border-[#29b5e8] pb-1 text-[13pt] font-bold text-[#11567f]">{children}</h2>
  );
}

function KV({ rows }: { rows: [string, string][] }) {
  return (
    <table className="report-table w-full border-collapse text-[9.5pt]">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k} className="border-b border-[#dbe6ee]">
            <th className="w-[45%] py-1 pr-3 text-left align-top font-semibold text-[#53687a]">{k}</th>
            <td className="py-1 align-top">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Print-only, Snowflake-branded estimate report. Hidden on screen; window.print() / Save as PDF
 * renders this instead of the interactive worksheet.
 */
export function PrintReport({
  inputs,
  assumptions: a,
  e,
  model,
  refMeta,
  generatedAt,
}: {
  inputs: Inputs;
  assumptions: Assumptions;
  e: Estimate;
  model: Deploy;
  refMeta: RefMeta;
  generatedAt: Date;
}) {
  const t = e.totals[model];
  const c = inputs.customer;
  const considerations = CONSIDERATION_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => !i.only || i.only === model),
  }));

  return (
    <div className="hidden bg-white font-sans text-[10pt] leading-snug text-[#0b1f2e] print:block">
      {/* Header */}
      <div className="report-section flex items-start justify-between border-b-4 border-[#29b5e8] pb-3">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/snowflake-logo.svg" alt="Snowflake" className="h-7 w-auto" />
          <h1 className="mt-3 text-[20pt] font-bold leading-tight text-[#11567f]">Openflow sizing &amp; pricing estimate</h1>
          <p className="text-[11pt] text-[#53687a]">{c.name ? `Prepared for ${c.name}` : 'Customer estimate'}</p>
        </div>
        <table className="whitespace-nowrap text-right text-[9pt] text-[#53687a]">
          <tbody>
            <tr><td className="pr-2">Date</td><td className="font-semibold text-[#0b1f2e]">{fmtDate(generatedAt)}</td></tr>
            {c.preparedBy && <tr><td className="pr-2">Prepared by</td><td className="font-semibold text-[#0b1f2e]">{c.preparedBy}</td></tr>}
            <tr><td className="pr-2">Prices as of</td><td className="font-semibold text-[#0b1f2e]">{fmtDate(refMeta.pricesAsOf)}</td></tr>
          </tbody>
        </table>
      </div>

      {/* Summary */}
      <section className="report-section mt-5">
        <H2>Cost summary</H2>
        <div className="grid grid-cols-[1.2fr_1fr] gap-5">
          <div className="rounded-md bg-gradient-to-br from-[#0b3954] to-[#050f17] p-4 text-white">
            <div className="text-[9pt] font-semibold uppercase tracking-wider text-[#75cdd7]">{MODEL_LABEL[model]}</div>
            <div className="mt-1 text-[26pt] font-bold leading-none tabular-nums">
              {fmtUsd(t.monthlyUsd)}
              <span className="ml-1 text-[10pt] font-normal text-white/70">per month</span>
            </div>
            <div className="mt-2 text-[10pt] tabular-nums text-white/85">
              {fmtUsd(t.annualUsd)} per year · {fmtNum(t.credits, 0)} credits/month
            </div>
          </div>
          <KV
            rows={[
              ['Deployment model', MODEL_LABEL[model]],
              ['Cloud · region', `${c.cloud} · ${c.region}`],
              ['Edition', c.edition],
              ['Price per credit', `$${a.creditPrice.toFixed(2)} ${c.priceOverride ? '(contracted)' : '(list)'}`],
              ...(model === 'BYOC' ? ([['Cloud provider cost / month', fmtUsd(t.infraUsd)]] as [string, string][]) : []),
              ['One-time snapshot / initial load', `${fmtUsd(e.oneTimeUsd)} (${fmtNum(e.oneTimeCredits, 0)} credits)`],
            ]}
          />
        </div>

        <table className="report-table mt-4 w-full border-collapse text-[9.5pt]">
          <thead>
            <tr className="bg-[#11567f] text-left text-white">
              <th className="px-2 py-1.5 font-semibold">Monthly cost breakdown</th>
              <th className="px-2 py-1.5 text-right font-semibold">USD / month</th>
              <th className="px-2 py-1.5 text-right font-semibold">Share</th>
            </tr>
          </thead>
          <tbody>
            {breakdownFor(e, model).map((b) => (
              <tr key={b.category} className="border-b border-[#dbe6ee]">
                <td className="px-2 py-1">{b.category}</td>
                <td className="px-2 py-1 text-right tabular-nums">{fmtUsd(b.usd)}</td>
                <td className="px-2 py-1 text-right tabular-nums">{t.monthlyUsd ? `${((b.usd / t.monthlyUsd) * 100).toFixed(0)}%` : '—'}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td className="px-2 py-1.5">Total</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{fmtUsd(t.monthlyUsd)}</td>
              <td className="px-2 py-1.5 text-right">100%</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Runtimes */}
      <section className="report-section mt-6">
        <H2>Recommended runtimes &amp; monthly cost by workload</H2>
        {e.workloads.length === 0 ? (
          <p>No workloads included.</p>
        ) : (
          <table className="report-table w-full border-collapse text-[9pt]">
            <thead>
              <tr className="bg-[#11567f] text-left text-white">
                <th className="px-2 py-1.5 font-semibold">Workload &amp; sources</th>
                <th className="px-2 py-1.5 text-right font-semibold">Daily volume</th>
                <th className="px-2 py-1.5 font-semibold">Runtime</th>
                <th className="px-2 py-1.5 font-semibold">Warehouse</th>
                <th className="px-2 py-1.5 text-right font-semibold">USD / month</th>
              </tr>
            </thead>
            <tbody>
              {e.workloads.map((w) => (
                <tr key={w.key} className="border-b border-[#dbe6ee] align-top">
                  <td className="px-2 py-1.5">
                    <div className="font-semibold">{w.label}</div>
                    <div className="text-[8.5pt] text-[#53687a]">{w.sources || '—'}</div>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{fmtGb(w.dailyGb)}</td>
                  <td className="px-2 py-1.5">
                    {w.runtime.runtimes} × {RUNTIME_LABEL[w.runtime.size]} ({a.runtimeVcpu[w.runtime.size]} vCPU)
                    <div className="text-[8.5pt] text-[#53687a] tabular-nums">
                      {w.runtime.minNodes}–{w.runtime.maxNodes} nodes · {fmtNum(w.runtime.podHoursPerDay, 0)} node-hrs/day
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    {w.warehouse ? `${w.warehouse.count} × ${w.warehouse.size}, ${fmtNum(w.warehouse.hoursPerDay, 1)} h/day` : '—'}
                  </td>
                  <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmtUsd(lineUsd(w.monthly[model], a.creditPrice))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Questionnaire */}
      <section className="mt-6">
        <H2>Questionnaire answers</H2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          {workloadAnswers(inputs).map((wa) => (
            <div key={wa.title} className="report-section">
              <h3 className="mb-1 text-[10.5pt] font-bold text-[#29b5e8]">{wa.title}</h3>
              <KV rows={wa.rows} />
            </div>
          ))}
        </div>
      </section>

      {/* Assumptions */}
      <section className="report-section mt-6">
        <H2>Assumptions used</H2>
        <KV rows={assumptionRows(a, model)} />
      </section>

      {/* Considerations */}
      <section className="mt-6" style={{ breakBefore: 'page' }}>
        <H2>Sizing considerations</H2>
        <div className="columns-2 gap-6 text-[8.5pt]">
          {considerations.map((g) => (
            <div key={g.name} className="report-section mb-3 break-inside-avoid">
              <h3 className="mb-1 text-[10pt] font-bold text-[#11567f]">{g.name}</h3>
              <ul className="space-y-1">
                {g.items.map((i) => (
                  <li key={i.title}>
                    <span className="font-semibold">{i.title}.</span> {i.body}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <footer className="report-section mt-6 border-t border-[#dbe6ee] pt-2 text-[8pt] text-[#53687a]">
        Indicative estimate only, not a quote. Credit prices are Snowflake on-demand list prices for the selected
        region and edition (refreshed weekly) unless a contracted rate is shown. Verify rates against the current
        Snowflake Service Consumption Table{model === 'BYOC' ? " and the customer's AWS price list" : ''}. Cortex AI
        functions, storage and data transfer are not included. © Snowflake Inc.
      </footer>
    </div>
  );
}
