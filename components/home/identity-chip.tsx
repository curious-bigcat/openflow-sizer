'use client';

// Calls /api/query, which runs CURRENT_USER() twice: once as the app's
// service identity (owner's rights) and once as the viewer (caller's rights).

import { Skeleton } from '@/components/ui/skeleton';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, UserRound } from 'lucide-react';

type Single = { result: { USER: string; ROLE: string } | null; error?: string };

async function fetchIdentity(): Promise<{
  service: Single;
  caller: Single;
  callersRightsActive: boolean;
}> {
  const res = await fetch('/api/query');
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(json.error ?? `HTTP error ${res.status}`);
  return json;
}

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof UserRound;
  label: string;
  value?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs">
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="shrink-0 text-muted-foreground">{label}</span>
      {value === undefined ? (
        <Skeleton className="h-3 w-20" />
      ) : (
        <span className="truncate font-mono font-medium">{value}</span>
      )}
    </div>
  );
}

export function IdentityChip() {
  const { data, error } = useQuery({ queryKey: ['identity'], queryFn: fetchIdentity });
  const show = (s?: Single) =>
    !data ? undefined : s?.error ? 'unavailable' : (s?.result?.USER ?? '—');

  return (
    <div
      title="Caller's rights: the app can query as the person viewing it, or as its own service identity."
      className="grid min-w-0 gap-1.5 rounded-xl border bg-background/60 px-3 py-2.5 backdrop-blur sm:w-64"
    >
      {error ? (
        <p className="text-xs text-destructive">Identity check failed</p>
      ) : (
        <>
          <Row icon={UserRound} label="Signed in as" value={show(data?.caller)} />
          <Row icon={ShieldCheck} label="App runs as" value={show(data?.service)} />
          {data && !data.callersRightsActive && (
            <p className="text-[11px] text-muted-foreground">
              Caller&apos;s rights applies once deployed
            </p>
          )}
        </>
      )}
    </div>
  );
}
