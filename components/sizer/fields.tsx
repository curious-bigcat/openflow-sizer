'use client';

import { cn } from '@/lib/utils';
import { Check, ChevronDown, X } from 'lucide-react';
import type React from 'react';
import { useEffect, useId, useRef, useState } from 'react';

export interface MultiOption {
  value: string;
  badge?: string;
  href?: string;
  /** Options are listed under a heading per group, in the order given. */
  group?: string;
}

/** Searchable multi-select dropdown; selected values show as removable chips. */
export function MultiSelectField({
  label,
  value,
  options,
  onChange,
  hint,
  placeholder = 'Select…',
}: {
  label: string;
  value: string[];
  options: MultiOption[];
  onChange: (v: string[]) => void;
  hint?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const toggle = (v: string) =>
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const shown = options.filter((o) => o.value.toLowerCase().includes(q.toLowerCase()));
  const stale = value.filter((v) => !options.some((o) => o.value === v));

  return (
    <div className="space-y-1.5" ref={ref}>
      <label htmlFor={id} className="block text-sm font-medium leading-tight">
        {label}
      </label>
      <div className="relative">
        <button
          id={id}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1.5 pr-8 text-left text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          {value.length === 0 && <span className="px-1 text-muted-foreground">{placeholder}</span>}
          {value.map((v) => (
            <span
              key={v}
              className={cn(
                'inline-flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-xs',
                stale.includes(v) && 'line-through opacity-60',
              )}
              title={stale.includes(v) ? 'No longer listed as GA / Public Preview' : undefined}
            >
              {v}
              <span
                role="button"
                tabIndex={0}
                aria-label={`Remove ${v}`}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(v);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    toggle(v);
                  }
                }}
                className="rounded hover:bg-background"
              >
                <X className="size-3" />
              </span>
            </span>
          ))}
          <ChevronDown className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </button>
        {open && (
          <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search connectors…"
              className="h-9 w-full border-b bg-transparent px-3 text-sm outline-none"
            />
            <ul role="listbox" aria-multiselectable className="max-h-64 overflow-y-auto py-1">
              {shown.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No matches</li>}
              {shown.map((o, idx) => {
                const on = value.includes(o.value);
                const newGroup = o.group && o.group !== shown[idx - 1]?.group;
                return (
                  <li key={o.value} role="option" aria-selected={on}>
                    {newGroup && (
                      <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {o.group}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => toggle(o.value)}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                    >
                      <span
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded border',
                          on ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                        )}
                      >
                        {on && <Check className="size-3" />}
                      </span>
                      <span className="flex-1">{o.value}</span>
                      {o.badge && (
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide',
                            o.badge === 'GA'
                              ? 'bg-[color-mix(in_srgb,var(--success)_15%,transparent)] text-[var(--success)]'
                              : o.badge === 'Custom flow'
                                ? 'bg-[color-mix(in_srgb,var(--sf-blue)_15%,transparent)] text-[var(--sf-mid-blue)] dark:text-[var(--sf-blue)]'
                                : 'bg-[color-mix(in_srgb,var(--warning)_15%,transparent)] text-[var(--warning)]',
                          )}
                        >
                          {o.badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const inputCls =
  'h-9 w-full rounded-md border border-input bg-card px-3 text-sm tabular-nums shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30';

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: (id: string) => React.ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium leading-tight">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  hint,
  unit,
  step = 'any',
  min = 0,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: string;
  unit?: string;
  step?: number | 'any';
  min?: number;
  max?: number;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <div className="relative">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            className={cn(inputCls, unit && 'pr-14')}
            value={Number.isFinite(value) ? value : ''}
            step={step}
            min={min}
            max={max}
            onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
          />
          {unit && (
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
              {unit}
            </span>
          )}
        </div>
      )}
    </Field>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <input
          id={id}
          className={inputCls}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <select
          id={id}
          className={inputCls}
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
        >
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** Segmented control: radio group styled as pills. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  describe,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  hint?: string;
  describe?: (v: T) => string;
}) {
  const name = useId();
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-sm font-medium leading-tight">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label
            key={o}
            className={cn(
              'cursor-pointer rounded-md border px-3 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/40',
              value === o
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-input bg-card hover:bg-accent',
            )}
          >
            <input
              type="radio"
              name={name}
              value={o}
              checked={value === o}
              onChange={() => onChange(o)}
              className="sr-only"
            />
            {o}
          </label>
        ))}
      </div>
      {(hint || describe) && (
        <p className="text-xs text-muted-foreground">{describe ? describe(value) : hint}</p>
      )}
    </fieldset>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
          checked ? 'bg-primary' : 'bg-input',
        )}
      >
        <span
          className={cn(
            'inline-block size-4 rounded-full bg-background shadow transition-transform',
            checked ? 'translate-x-4.5' : 'translate-x-0.5',
          )}
        />
      </button>
      <span className="space-y-0.5">
        <span className="block text-sm font-medium leading-tight">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}
