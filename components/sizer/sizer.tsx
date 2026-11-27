'use client';

import { AssumptionsPanel } from '@/components/sizer/assumptions';
import { Considerations } from '@/components/sizer/considerations';
import { type MultiOption, NumberField, SelectField, TextField, Toggle } from '@/components/sizer/fields';
import { PrintReport } from '@/components/sizer/print-report';
import { Verdict, WorkloadTable } from '@/components/sizer/results';
import { ApiSection, CdcSection, FilesSection, NonCdcSection } from '@/components/sizer/sections';
import { Button } from '@/components/ui/button';
import {
  type Assumptions,
  DEFAULT_ASSUMPTIONS,
  DEFAULT_INPUTS,
  type Inputs,
  type RefMeta,
  type WorkloadKey,
  estimate,
  fmtGb,
  fmtNum,
  fmtUsd,
  lineUsd,
  toCsv,
} from '@/lib/openflow';
import {
  type ConnectorCategory,
  FALLBACK_REFERENCE,
  type ReferenceData,
  editionsFor,
  fmtAsOf,
  listPrice,
  regionsFor,
} from '@/lib/reference';
import { cn } from '@/lib/utils';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Download, FileSpreadsheet, Printer, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

const STORAGE_KEY = 'openflow-sizer:v1';

const CLOUDS = ['AWS', 'Azure', 'GCP'] as const;
const DEFAULT_REGION: Record<(typeof CLOUDS)[number], string> = {
  AWS: 'US West (Oregon)',
  Azure: 'East US 2 (Virginia)',
  GCP: 'US Central 1 (Iowa)',
};

/** Older saved worksheets stored sources as free text; turn them into a list. */
function asList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

const TABS: { key: WorkloadKey; label: string; desc: string }[] = [
  { key: 'cdc', label: 'Database CDC', desc: 'Continuous change capture from operational databases' },
  { key: 'nonCdc', label: 'Database batch & streaming', desc: 'Scheduled or incremental extracts and event streams' },
  { key: 'api', label: 'SaaS & APIs', desc: 'SaaS applications and REST / GraphQL endpoints' },
  { key: 'files', label: 'Files & object storage', desc: 'Object stores, file shares and document sources' },
];

const STEPS = [
  { id: 'step-customer', title: 'Customer & deployment', short: 'Customer' },
  { id: 'step-workloads', title: 'Workloads', short: 'Workloads' },
  { id: 'step-results', title: 'Results', short: 'Results' },
] as const;

function goTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function StepHeader({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[var(--sf-blue)] text-sm font-semibold text-white">
        {n}
      </span>
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-[var(--sf-heading)]">{title}</h2>
        <p className="text-sm text-muted-foreground">{desc}</p>
      </div>
    </div>
  );
}

function StepNav({ back, next, nextLabel }: { back?: string; next?: string; nextLabel?: string }) {
  return (
    <div className="mt-6 flex items-center justify-between border-t pt-4">
      {back ? (
        <Button variant="ghost" size="sm" onClick={() => goTo(back)}>
          <ArrowLeft className="size-4" /> Back
        </Button>
      ) : (
        <span />
      )}
      {next && (
        <Button size="sm" onClick={() => goTo(next)}>
          {nextLabel ?? 'Next'} <ArrowRight className="size-4" />
        </Button>
      )}
    </div>
  );
}

function ExportMenu({ onCsv }: { onCsv: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (ev: MouseEvent | KeyboardEvent) => {
      if (ev instanceof KeyboardEvent ? ev.key === 'Escape' : !ref.current?.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const item = 'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none';
  return (
    <div ref={ref} className="relative">
      <Button size="sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Download className="size-4" /> Export <ChevronDown className="size-3.5 opacity-70" />
      </Button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1.5 w-56 rounded-lg border bg-popover p-1 shadow-lg">
          <button role="menuitem" className={item} onClick={() => { setOpen(false); onCsv(); }}>
            <FileSpreadsheet className="size-4 text-[var(--sf-blue)]" />
            <span>
              <span className="block font-medium">CSV spreadsheet</span>
              <span className="block text-xs text-muted-foreground">Opens in Excel or Sheets</span>
            </span>
          </button>
          <button role="menuitem" className={item} onClick={() => { setOpen(false); window.print(); }}>
            <Printer className="size-4 text-[var(--sf-blue)]" />
            <span>
              <span className="block font-medium">Print / PDF</span>
              <span className="block text-xs text-muted-foreground">Branded A4 report</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function Sizer() {
  const [inputs, setInputs] = useState<Inputs>(DEFAULT_INPUTS);
  const [assumptions, setAssumptions] = useState<Assumptions>(DEFAULT_ASSUMPTIONS);
  const [tab, setTab] = useState<WorkloadKey>('cdc');
  const [loaded, setLoaded] = useState(false);
  const [step, setStep] = useState<string>(STEPS[0].id);

  // Highlight the step whose section is in view.
  useEffect(() => {
    const els = STEPS.map((x) => document.getElementById(x.id)).filter((x): x is HTMLElement => !!x);
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((en) => en.isIntersecting).sort((p, q) => p.boundingClientRect.top - q.boundingClientRect.top);
        if (vis[0]) setStep(vis[0].target.id);
      },
      { rootMargin: '-140px 0px -55% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Restore the last worksheet after mount (localStorage is client-only).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { inputs?: Inputs; assumptions?: Assumptions };
        if (saved.inputs) {
          const s = saved.inputs;
          setInputs({
            ...DEFAULT_INPUTS,
            ...s,
            customer: { ...DEFAULT_INPUTS.customer, ...s.customer },
            cdc: { ...DEFAULT_INPUTS.cdc, ...s.cdc, sources: asList(s.cdc?.sources) },
            nonCdc: { ...DEFAULT_INPUTS.nonCdc, ...s.nonCdc, sources: asList(s.nonCdc?.sources) },
            api: { ...DEFAULT_INPUTS.api, ...s.api, sources: asList(s.api?.sources) },
            files: { ...DEFAULT_INPUTS.files, ...s.files, sources: asList(s.files?.sources) },
          });
        }
        if (saved.assumptions)
          setAssumptions({
            ...DEFAULT_ASSUMPTIONS,
            ...saved.assumptions,
            heuristics: { ...DEFAULT_ASSUMPTIONS.heuristics, ...saved.assumptions.heuristics },
          });
      }
    } catch {
      /* ignore a corrupt worksheet */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify({ inputs, assumptions }));
  }, [inputs, assumptions, loaded]);

  const e = useMemo(() => estimate(inputs, assumptions), [inputs, assumptions]);

  // Weekly-refreshed reference data (credit prices + GA/Public Preview connectors).
  const [ref, setRef] = useState<ReferenceData>(FALLBACK_REFERENCE);
  const [refState, setRefState] = useState<'loading' | 'live' | 'fallback'>('loading');
  useEffect(() => {
    let cancelled = false;
    fetch('/api/reference')
      .then((r) => (r.ok ? (r.json() as Promise<ReferenceData>) : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (cancelled) return;
        if (d.prices.length && d.connectors.length) {
          setRef(d);
          setRefState('live');
        } else setRefState('fallback');
      })
      .catch(() => !cancelled && setRefState('fallback'));
    return () => {
      cancelled = true;
    };
  }, []);

  const { cloud, region, edition, priceOverride } = inputs.customer;
  const regionOptions = useMemo(() => {
    const r = regionsFor(ref, cloud);
    return r.length ? r : [region];
  }, [ref, cloud, region]);
  const editionOptions = useMemo(() => {
    const ed = editionsFor(ref, cloud, region);
    return ed.length ? ed : [edition];
  }, [ref, cloud, region, edition]);
  const list = listPrice(ref, cloud, region, edition);

  // Keep region / edition valid for the loaded data (e.g. a saved worksheet from an older version).
  useEffect(() => {
    if (!loaded || refState === 'loading') return;
    const regions = regionsFor(ref, cloud);
    if (regions.length && !regions.includes(region)) {
      setCustomer({ region: regions.includes(DEFAULT_REGION[cloud]) ? DEFAULT_REGION[cloud] : regions[0] });
      return;
    }
    const eds = editionsFor(ref, cloud, region);
    if (eds.length && !eds.includes(edition)) setCustomer({ edition: eds.includes('Enterprise') ? 'Enterprise' : eds[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, cloud, region, edition, loaded, refState]);

  // Follow the region's list price unless the user typed a contracted rate.
  useEffect(() => {
    if (!loaded || refState === 'loading' || priceOverride || list == null) return;
    setAssumptions((x) => (x.creditPrice === list ? x : { ...x, creditPrice: list }));
  }, [list, priceOverride, loaded, refState]);

  const priceHint = priceOverride
    ? 'Contracted rate (overrides list price)'
    : list != null
      ? `${edition} on-demand list price, ${region} · as of ${fmtAsOf(ref.pricesRefreshedAt)}`
      : 'No list price for this region / edition; enter the contracted rate';

  const connectorOptions = useMemo(() => {
    const by = (cat: ConnectorCategory): MultiOption[] => {
      const rows = ref.connectors.filter((c) => c.category === cat);
      const packaged = rows.filter((c) => c.status !== 'CUSTOM_FLOW');
      const custom = rows.filter((c) => c.status === 'CUSTOM_FLOW');
      return [
        ...packaged.map((c) => ({
          value: c.name,
          badge: c.status === 'GA' ? 'GA' : 'Preview',
          href: c.docUrl,
          group: 'Openflow connectors',
        })),
        ...custom.map((c) => ({
          value: c.name,
          badge: 'Custom flow',
          href: c.docUrl,
          group: 'Custom flow (processor-based)',
        })),
      ];
    };
    return { CDC: by('CDC'), NON_CDC: by('NON_CDC'), SAAS_API: by('SAAS_API'), FILES: by('FILES') };
  }, [ref]);

  const setW =
    <K extends WorkloadKey>(k: K) =>
    (p: Partial<Inputs[K]>) =>
      setInputs((x) => ({ ...x, [k]: { ...x[k], ...p } }));
  const setCustomer = (p: Partial<Inputs['customer']>) =>
    setInputs((x) => ({ ...x, customer: { ...x.customer, ...p } }));

  const totalDailyGb = e.workloads.reduce((s, w) => s + w.dailyGb, 0);
  const totalRuntimes = e.workloads.reduce((s, w) => s + w.runtime.runtimes, 0);
  const model = inputs.customer.deploy === 'BYOC' ? 'BYOC' : 'SPCS';
  const refMeta: RefMeta = {
    pricesAsOf: ref.pricesRefreshedAt,
    connectorsAsOf: ref.connectorsRefreshedAt,
    pricesSource: ref.pricesSource,
    live: refState === 'live',
  };
  // Stamped on mount so print / export carry a stable generation date.
  const [generatedAt] = useState(() => new Date());
  const fileSlug = (inputs.customer.name || 'Customer').trim().replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'Customer';
  const fileBase = `Openflow_Estimate_${fileSlug}_${model}_${generatedAt.toISOString().slice(0, 10)}`;
  const exportCsv = () =>
    download(`${fileBase}.csv`, '\uFEFF' + toCsv(inputs, assumptions, e, refMeta, generatedAt), 'text/csv;charset=utf-8');
  const workloadUsd = (k: WorkloadKey) => {
    const w = e.workloads.find((x) => x.key === k);
    return w ? lineUsd(w.monthly[model], assumptions.creditPrice) : null;
  };
  const stepIdx = STEPS.findIndex((x) => x.id === step);

  const chip = 'inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs font-medium';
  const t = e.totals[model];

  return (
    <>
    <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pb-12 print:hidden">
      {/* Page header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--sf-blue)]">Openflow · sizing worksheet</p>
          <h1 className="truncate text-2xl font-semibold tracking-tight text-[var(--sf-heading)] sm:text-3xl">
            {inputs.customer.name ? `${inputs.customer.name} — Openflow estimate` : 'Openflow sizing & pricing'}
          </h1>
          <div className="flex flex-wrap gap-2">
            <span className={chip}>
              <span className="size-2 rounded-full" style={{ background: model === 'SPCS' ? 'var(--spcs)' : 'var(--byoc)' }} />
              {model === 'SPCS' ? 'SPCS' : 'BYOC'}
            </span>
            <span className={chip}>
              {inputs.customer.cloud} · {inputs.customer.region}
            </span>
            <span className={chip}>{inputs.customer.edition}</span>
            <span
              className={cn(chip, refState === 'fallback' && 'border-[var(--warning)] text-[var(--warning)]')}
              title="Prices and connectors refresh every Monday at 4am Sydney time"
            >
              {refState === 'loading'
                ? 'Loading reference data…'
                : refState === 'fallback'
                  ? 'Using built-in snapshot'
                  : `Data as of ${fmtAsOf(ref.pricesRefreshedAt)}`}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (window.confirm('Reset all questionnaire answers and assumptions to defaults?')) {
                setInputs(DEFAULT_INPUTS);
                setAssumptions(DEFAULT_ASSUMPTIONS);
              }
            }}
          >
            <RotateCcw className="size-4" /> Reset
          </Button>
          <ExportMenu onCsv={exportCsv} />
        </div>
      </div>

      {/* Step indicator */}
      <nav aria-label="Steps" className="sticky top-14 z-20 -mx-4 mt-6 border-b bg-background/90 px-4 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <ol className="flex gap-1 overflow-x-auto py-2">
          {STEPS.map((x, i) => {
            const active = step === x.id;
            const done = i < stepIdx;
            return (
              <li key={x.id} className="flex items-center">
                {i > 0 && <span aria-hidden className="mx-1 h-px w-6 bg-border sm:w-10" />}
                <button
                  type="button"
                  onClick={() => goTo(x.id)}
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-2 rounded-full px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                    active ? 'bg-[var(--sf-blue)]/10 font-semibold text-[var(--sf-heading)]' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-5 place-items-center rounded-full text-[11px] font-semibold',
                      active ? 'bg-[var(--sf-blue)] text-white' : done ? 'bg-[var(--sf-mid-blue)] text-white' : 'border text-muted-foreground',
                    )}
                  >
                    {done ? <Check className="size-3" /> : i + 1}
                  </span>
                  <span className="whitespace-nowrap">
                    <span className="sm:hidden">{x.short}</span>
                    <span className="hidden sm:inline">{x.title}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* Step 1 */}
          <section id="step-customer" className="scroll-mt-32 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
            <StepHeader n={1} title="Customer & deployment" desc="Pick the deployment model and where the customer runs Snowflake. The credit price follows the region and edition." />
            <div role="radiogroup" aria-label="Deployment model" className="mb-6 grid gap-3 sm:grid-cols-2">
              {(
                [
                  { d: 'SPCS', title: 'Snowflake Deployment (SPCS)', sub: 'Snowflake-hosted on Snowpark Container Services' },
                  { d: 'BYOC', title: 'BYOC', sub: 'Customer-hosted in their own AWS VPC' },
                ] as const
              ).map((o) => {
                const on = model === o.d;
                const disabled = o.d === 'BYOC' && inputs.customer.cloud !== 'AWS';
                return (
                  <button
                    key={o.d}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={disabled}
                    onClick={() => setCustomer({ deploy: o.d })}
                    className={cn(
                      'relative rounded-xl border-2 p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-40',
                      on ? 'bg-[var(--sf-blue)]/5 shadow-sm' : 'border-border hover:border-[var(--sf-blue)]/40 hover:bg-accent',
                    )}
                    style={on ? { borderColor: o.d === 'SPCS' ? 'var(--spcs)' : 'var(--byoc)' } : undefined}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn('grid size-4 place-items-center rounded-full border-2', on ? 'border-transparent' : 'border-muted-foreground/40')}
                        style={on ? { background: o.d === 'SPCS' ? 'var(--spcs)' : 'var(--byoc)' } : undefined}
                      >
                        {on && <span className="size-1.5 rounded-full bg-white" />}
                      </span>
                      <span className="text-sm font-semibold">{o.title}</span>
                    </div>
                    <p className="mt-1 pl-6 text-xs text-muted-foreground">{disabled ? 'Available on AWS only' : o.sub}</p>
                  </button>
                );
              })}
            </div>
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              <TextField label="Customer name" value={inputs.customer.name} placeholder="Acme Corp" onChange={(name) => setCustomer({ name })} />
              <TextField label="Prepared by" value={inputs.customer.preparedBy} placeholder="Your name" onChange={(preparedBy) => setCustomer({ preparedBy })} />
              <SelectField
                label="Cloud"
                value={inputs.customer.cloud}
                options={CLOUDS}
                onChange={(cloud) => {
                  const regions = regionsFor(ref, cloud);
                  const region = regions.includes(DEFAULT_REGION[cloud]) ? DEFAULT_REGION[cloud] : regions[0] ?? '';
                  setCustomer({ cloud, region, ...(cloud !== 'AWS' ? { deploy: 'SPCS' as const } : {}) });
                }}
                hint={inputs.customer.cloud !== 'AWS' ? 'BYOC is AWS-only, so this estimate uses SPCS' : undefined}
              />
              <SelectField label="Region" value={inputs.customer.region} options={regionOptions} onChange={(region) => setCustomer({ region })} />
              <SelectField label="Edition" value={inputs.customer.edition} options={editionOptions} onChange={(edition) => setCustomer({ edition })} />
              <div className="space-y-1">
                <NumberField
                  label="Price per credit"
                  unit="USD"
                  value={assumptions.creditPrice}
                  onChange={(creditPrice) => {
                    setCustomer({ priceOverride: true });
                    setAssumptions((x) => ({ ...x, creditPrice }));
                  }}
                  hint={priceHint}
                />
                {inputs.customer.priceOverride && list != null && (
                  <button
                    type="button"
                    onClick={() => setCustomer({ priceOverride: false })}
                    className="text-xs font-medium text-[var(--sf-blue)] underline-offset-2 hover:underline"
                  >
                    Reset to list price (${list.toFixed(2)})
                  </button>
                )}
              </div>
            </div>
            <StepNav next="step-workloads" nextLabel="Next: workloads" />
          </section>

          {/* Step 2 */}
          <section id="step-workloads" className="scroll-mt-32 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
            <StepHeader n={2} title="Workloads" desc="Switch on each type of source the customer will ingest, then answer its questions." />
            <div className="grid gap-5 md:grid-cols-[230px_minmax(0,1fr)]">
              <div role="tablist" aria-label="Workload types" aria-orientation="vertical" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0">
                {TABS.map((x, i) => {
                  const sel = tab === x.key;
                  const on = inputs[x.key].enabled;
                  const n = inputs[x.key].sources.length;
                  const usd = workloadUsd(x.key);
                  return (
                    <button
                      key={x.key}
                      id={`tab-${x.key}`}
                      role="tab"
                      aria-selected={sel}
                      aria-controls="workload-panel"
                      tabIndex={sel ? 0 : -1}
                      onClick={() => setTab(x.key)}
                      onKeyDown={(ev) => {
                        const d = ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : 0;
                        if (!d) return;
                        ev.preventDefault();
                        const nx = TABS[(i + d + TABS.length) % TABS.length].key;
                        setTab(nx);
                        document.getElementById(`tab-${nx}`)?.focus();
                      }}
                      className={cn(
                        'min-w-[190px] shrink-0 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:min-w-0',
                        sel ? 'border-[var(--sf-blue)] bg-[var(--sf-blue)]/5' : 'hover:bg-accent',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('text-sm', sel ? 'font-semibold text-[var(--sf-heading)]' : 'font-medium')}>{x.label}</span>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                            on ? 'bg-[var(--sf-blue)] text-white' : 'bg-muted text-muted-foreground',
                          )}
                        >
                          {on ? 'On' : 'Off'}
                        </span>
                      </div>
                      <div className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums">
                        <span>{n ? `${n} source${n === 1 ? '' : 's'}` : 'No sources'}</span>
                        <span>{usd != null ? `${fmtUsd(usd, true)}/mo` : '—'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div id="workload-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-w-0 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-muted/40 p-4">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--sf-heading)]">{TABS.find((x) => x.key === tab)?.label}</h3>
                    <p className="text-xs text-muted-foreground">{TABS.find((x) => x.key === tab)?.desc}</p>
                  </div>
                  <Toggle
                    label="Include in estimate"
                    checked={inputs[tab].enabled}
                    onChange={(enabled) => setInputs((x) => ({ ...x, [tab]: { ...x[tab], enabled } }))}
                  />
                </div>
                {!inputs[tab].enabled && (
                  <p className="text-sm text-muted-foreground">This workload is excluded. Switch it on to size it.</p>
                )}
                <div className={cn('transition-opacity', !inputs[tab].enabled && 'pointer-events-none opacity-40')} aria-disabled={!inputs[tab].enabled}>
                  {tab === 'cdc' && <CdcSection v={inputs.cdc} set={setW('cdc')} options={connectorOptions.CDC} />}
                  {tab === 'nonCdc' && <NonCdcSection v={inputs.nonCdc} set={setW('nonCdc')} options={connectorOptions.NON_CDC} />}
                  {tab === 'api' && <ApiSection v={inputs.api} set={setW('api')} options={connectorOptions.SAAS_API} />}
                  {tab === 'files' && <FilesSection v={inputs.files} set={setW('files')} options={connectorOptions.FILES} />}
                </div>
              </div>
            </div>
            <StepNav back="step-customer" next="step-results" nextLabel="See results" />
          </section>
        </div>

        {/* Summary: sticky on desktop */}
        <aside className="hidden min-w-0 lg:col-span-4 lg:block">
          <div className="sticky top-32 space-y-3">
            <Verdict e={e} model={model} creditPrice={assumptions.creditPrice} />
            <p className="px-1 text-xs text-muted-foreground tabular-nums">
              {fmtGb(totalDailyGb)}/day · {e.workloads.length} workload{e.workloads.length === 1 ? '' : 's'} · {fmtNum(totalRuntimes)} runtime
              {totalRuntimes === 1 ? '' : 's'}
            </p>
            <Button variant="outline" size="sm" className="w-full" onClick={() => goTo('step-results')}>
              View detailed results <ArrowRight className="size-4" />
            </Button>
          </div>
        </aside>
      </div>

      {/* Step 3 */}
      <section id="step-results" className="mt-6 scroll-mt-32 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
        <StepHeader
          n={3}
          title="Results"
          desc={`Recommended runtimes and monthly cost, sized and priced for ${model === 'SPCS' ? 'Snowflake Deployment (SPCS)' : 'BYOC'}. Adjust rates under Assumptions.`}
        />
        <div className="lg:hidden">
          <Verdict e={e} model={model} creditPrice={assumptions.creditPrice} />
        </div>
        <AssumptionsPanel a={assumptions} setA={setAssumptions} model={model} />
        <div className="mt-6">
          <h3 className="mb-3 text-sm font-semibold text-[var(--sf-heading)]">Recommended runtimes &amp; monthly cost by workload</h3>
          <WorkloadTable e={e} model={model} creditPrice={assumptions.creditPrice} />
        </div>
        <Considerations model={model} />
        <p className="mt-6 max-w-4xl text-xs leading-relaxed text-muted-foreground">
          Indicative estimate only, not a quote.{' '}
          {model === 'SPCS'
            ? 'SPCS runtimes are billed per compute-pool node-second (5-minute minimum), plus an always-on control pool.'
            : "BYOC is billed per active runtime vCPU-second (60-second minimum), plus the customer's own EC2, EKS and networking costs."}{' '}
          Warehouse, Snowpipe Streaming and telemetry charges are included. Cortex AI functions used by file or API processing are
          not included. Check every rate under Assumptions against the current Snowflake Service Consumption Table
          {model === 'BYOC' ? " and the customer's AWS price list" : ''}.
        </p>
        <StepNav back="step-workloads" />
      </section>
    </main>

    {/* Mobile summary bar */}
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-[var(--ink)] px-4 py-3 text-white shadow-[0_-4px_16px_rgba(0,0,0,0.15)] lg:hidden print:hidden">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wide text-white/60">{model} estimate</div>
          <div className="font-display text-xl tabular-nums">
            {e.workloads.length ? fmtUsd(t.monthlyUsd, true) : '—'}
            <span className="ml-1 font-sans text-xs text-white/60">/month · {fmtUsd(t.annualUsd, true)}/yr</span>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => goTo('step-results')}>
          Details
        </Button>
      </div>
    </div>
    <PrintReport
      inputs={inputs}
      assumptions={assumptions}
      e={e}
      model={model}
      refMeta={refMeta}
      generatedAt={generatedAt}
    />
    </>
  );
}
