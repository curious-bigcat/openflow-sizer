'use client';

import {
  type MultiOption,
  MultiSelectField,
  NumberField,
  Segmented,
  SelectField,
  Toggle,
} from '@/components/sizer/fields';
import type {
  ApiComplexity,
  ApiInput,
  BatchFrequency,
  CdcInput,
  FileComplexity,
  FilesInput,
  NonCdcInput,
} from '@/lib/openflow';
import type React from 'react';

const API_COMPLEXITY: ApiComplexity[] = ['Simple', 'Medium', 'Complex', 'Advanced'];
const API_COMPLEXITY_HINT: Record<ApiComplexity, string> = {
  Simple: 'JSON flattening',
  Medium: 'Field mapping, filtering',
  Complex: 'Joins, aggregations',
  Advanced: 'ML, NLP, custom logic',
};
const FILE_COMPLEXITY: FileComplexity[] = ['Simple', 'Medium', 'Complex'];
const FILE_COMPLEXITY_HINT: Record<FileComplexity, string> = {
  Simple: 'Metadata extraction',
  Medium: 'Content parsing + transformation',
  Complex: 'OCR, NLP, ML inference',
};
const FREQS: BatchFrequency[] = ['Hourly', 'Every 4 hours', 'Every 12 hours', 'Daily', 'Weekly'];

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">{children}</div>;
}

function Header<T extends { sources: string[] }>({
  value,
  set,
  sourcesLabel,
  placeholder,
  options,
}: {
  value: T;
  set: (p: Partial<T>) => void;
  sourcesLabel: string;
  placeholder: string;
  options: MultiOption[];
}) {
  return (
    <div className="border-b border-dashed pb-5">
      <MultiSelectField
        label={sourcesLabel}
        value={value.sources}
        options={options}
        placeholder={placeholder}
        hint="Openflow connectors (GA / Public Preview) and processor-based custom-flow sources, refreshed every Monday"
        onChange={(sources) => set({ sources } as unknown as Partial<T>)}
      />
    </div>
  );
}

type SectionProps<T> = { v: T; set: (p: Partial<T>) => void; options: MultiOption[] };

export function CdcSection({ v, set, options }: SectionProps<CdcInput>) {
  return (
    <div className="space-y-5">
      <Header value={v} set={set} options={options} sourcesLabel="Which databases need change data capture?" placeholder="Select CDC sources…" />
      <Grid>
        <NumberField label="Number of databases" value={v.numDbs} step={1} onChange={(numDbs) => set({ numDbs })} />
        <NumberField label="Avg database size" unit="TB" value={v.avgDbSizeTb} onChange={(avgDbSizeTb) => set({ avgDbSizeTb })} hint="Drives the initial snapshot" />
        <NumberField label="Avg tables per database" value={v.avgTablesPerDb} step={1} onChange={(avgTablesPerDb) => set({ avgTablesPerDb })} />
        <NumberField label="Avg change events / day / DB" value={v.changeEventsPerDayPerDb} step={1000} onChange={(changeEventsPerDayPerDb) => set({ changeEventsPerDayPerDb })} />
        <NumberField label="Average row size" unit="KB" value={v.avgRowKb} onChange={(avgRowKb) => set({ avgRowKb })} />
        <Segmented label="Processing" value={v.processing} options={['Continuous', 'Scheduled'] as const} onChange={(processing) => set({ processing })} describe={(p) => (p === 'Continuous' ? 'MERGE runs continuously' : 'MERGE on a schedule — cheaper warehouse')} />
        {v.processing === 'Scheduled' && (
          <NumberField label="Merge interval" unit="hours" value={v.mergeIntervalHours} min={0.25} max={24} onChange={(mergeIntervalHours) => set({ mergeIntervalHours })} />
        )}
        <NumberField label="Warehouse auto-suspend" unit="min" value={v.autoSuspendMin} min={1} max={60} step={1} onChange={(autoSuspendMin) => set({ autoSuspendMin })} hint="1–60 minutes" />
      </Grid>
      <Toggle label="Warehouse can be shared across databases" checked={v.sharedWarehouse} onChange={(sharedWarehouse) => set({ sharedWarehouse })} />
    </div>
  );
}

export function NonCdcSection({ v, set, options }: SectionProps<NonCdcInput>) {
  return (
    <div className="space-y-5">
      <Header value={v} set={set} options={options} sourcesLabel="Which databases, warehouses or streams load in batches?" placeholder="Select database / streaming sources…" />
      <Grid>
        <NumberField label="Number of databases" value={v.numDbs} step={1} onChange={(numDbs) => set({ numDbs })} />
        <NumberField label="Avg database size" unit="TB" value={v.avgDbSizeTb} onChange={(avgDbSizeTb) => set({ avgDbSizeTb })} hint="Drives the initial full load" />
        <NumberField label="Total tables (all databases)" value={v.totalTables} step={1} onChange={(totalTables) => set({ totalTables })} />
        <SelectField label="Batch frequency" value={v.batchFrequency} options={FREQS} onChange={(batchFrequency) => set({ batchFrequency })} />
        <NumberField label="Data changed between batches" unit="%" value={v.changePct} max={100} onChange={(changePct) => set({ changePct })} />
        <NumberField label="Warehouse auto-suspend" unit="min" value={v.autoSuspendMin} min={1} max={60} step={1} onChange={(autoSuspendMin) => set({ autoSuspendMin })} hint="1–60 minutes" />
      </Grid>
      <div className="grid gap-4 sm:grid-cols-2">
        <Toggle label="Runtimes can be shared across databases" checked={v.sharedRuntime} onChange={(sharedRuntime) => set({ sharedRuntime })} />
        <Toggle label="Warehouse can be shared" checked={v.sharedWarehouse} onChange={(sharedWarehouse) => set({ sharedWarehouse })} />
      </div>
    </div>
  );
}

export function ApiSection({ v, set, options }: SectionProps<ApiInput>) {
  return (
    <div className="space-y-5">
      <Header value={v} set={set} options={options} sourcesLabel="Which SaaS applications or APIs?" placeholder="Select SaaS / API sources…" />
      <Grid>
        <NumberField label="Number of API endpoints" value={v.endpoints} step={1} onChange={(endpoints) => set({ endpoints })} />
        <NumberField label="API calls per endpoint per day" value={v.callsPerEndpointPerDay} step={100} onChange={(callsPerEndpointPerDay) => set({ callsPerEndpointPerDay })} />
        <NumberField label="Average response size" unit="KB" value={v.avgResponseKb} onChange={(avgResponseKb) => set({ avgResponseKb })} />
      </Grid>
      <Segmented label="Data transformation complexity" value={v.complexity} options={API_COMPLEXITY} onChange={(complexity) => set({ complexity })} describe={(c) => API_COMPLEXITY_HINT[c]} />
    </div>
  );
}

export function FilesSection({ v, set, options }: SectionProps<FilesInput>) {
  return (
    <div className="space-y-5">
      <Header value={v} set={set} options={options} sourcesLabel="Which file shares, object stores or document sources?" placeholder="Select file / object storage sources…" />
      <Grid>
        <NumberField label="Files processed per month" value={v.filesPerMonth} step={1000} onChange={(filesPerMonth) => set({ filesPerMonth })} />
        <NumberField label="Average file size" unit="MB" value={v.avgFileMb} onChange={(avgFileMb) => set({ avgFileMb })} />
      </Grid>
      <Segmented label="Processing complexity" value={v.complexity} options={FILE_COMPLEXITY} onChange={(complexity) => set({ complexity })} describe={(c) => FILE_COMPLEXITY_HINT[c]} />
    </div>
  );
}
