import { cn } from '@/lib/utils';

const STATES: Record<string, { label: string; dot: string }> = {
  STARTED: { label: 'Running', dot: 'bg-success' },
  RESUMING: { label: 'Resuming', dot: 'bg-warning animate-pulse motion-reduce:animate-none' },
  SUSPENDED: { label: 'Suspended', dot: 'bg-muted-foreground/50' },
  SUSPENDING: { label: 'Suspending', dot: 'bg-warning' },
};

export function WarehouseStatus({
  name,
  state,
  size,
}: {
  name: string | null;
  state: string | null;
  size: string | null;
}) {
  if (!name) return <span className="text-muted-foreground">None selected</span>;
  const s = (state && STATES[state]) || {
    label: state ?? 'Unknown',
    dot: 'bg-muted-foreground/50',
  };
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="truncate">{name}</span>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-normal text-muted-foreground">
        <span className={cn('h-2 w-2 rounded-full', s.dot)} />
        {s.label}
        {size && <span className="hidden xl:inline">· {size}</span>}
      </span>
    </span>
  );
}
