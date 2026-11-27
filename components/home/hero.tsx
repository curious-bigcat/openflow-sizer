// Server Component: greets the signed-in user and shows their Snowflake
// context. Rendered on the server at request time (SSR).

import { EmptyState } from '@/components/empty-state';
import { Greeting } from '@/components/home/greeting';
import { IdentityChip } from '@/components/home/identity-chip';
import { InventoryTiles } from '@/components/home/inventory-tiles';
import { Tile } from '@/components/home/tile';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { describeProperty } from '@/lib/describe-property';
import { queryAsCaller, quoteIdent } from '@/lib/run-as';
import { Building2 } from 'lucide-react';

const SESSION_SQL = `
  SELECT CURRENT_USER() AS "USER", CURRENT_ROLE() AS ROLE,
         CURRENT_ACCOUNT_NAME() AS ACCOUNT, CURRENT_ORGANIZATION_NAME() AS ORG, CURRENT_REGION() AS REGION
`;

async function firstName(user: string): Promise<string> {
  try {
    // Any user may describe themselves; no grant needed.
    const { rows } = await queryAsCaller(`DESCRIBE USER ${quoteIdent(user)}`);
    const name =
      String(describeProperty(rows, 'FIRST_NAME') ?? '') ||
      String(describeProperty(rows, 'DISPLAY_NAME') ?? '').split(' ')[0];
    if (name && name !== 'null') return name;
  } catch {
    // fall through
  }
  return user.charAt(0) + user.slice(1).toLowerCase();
}

async function loadHero() {
  const { rows } = await queryAsCaller(SESSION_SQL);
  const s = rows[0] ?? {};
  return {
    name: await firstName(String(s.USER ?? 'there')),
    role: s.ROLE as string,
    account: [s.ORG, s.ACCOUNT].filter(Boolean).join(' / '),
    region: s.REGION as string,
  };
}

function HeroFrame({ children }: { children: React.ReactNode }) {
  return (
    <Card className="relative overflow-hidden p-6 sm:p-8">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/20 blur-3xl dark:bg-primary/25"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-chart-2/10 blur-3xl dark:bg-chart-2/20"
      />
      <div className="relative">{children}</div>
    </Card>
  );
}

export function HeroSkeleton() {
  return (
    <HeroFrame>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-3 h-9 w-72 max-w-full" />
      <Skeleton className="mt-3 h-4 w-56 max-w-full" />
      <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[62px] rounded-xl" />
        ))}
      </div>
    </HeroFrame>
  );
}

export async function Hero() {
  let data: Awaited<ReturnType<typeof loadHero>> | null = null;
  let error: string | null = null;
  try {
    data = await loadHero();
  } catch (e) {
    error = e instanceof Error ? e.message : 'Unknown error';
  }

  if (!data) {
    return (
      <HeroFrame>
        <EmptyState variant="error" title="Couldn't reach Snowflake" description={error} />
      </HeroFrame>
    );
  }

  return (
    <HeroFrame>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-medium uppercase tracking-wider text-primary">
            Your Snowflake
          </p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            <Greeting name={data.name} />
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Working as <span className="font-medium text-foreground">{data.role}</span>
            {data.region && <> in {data.region.replace(/^PUBLIC\./, '')}</>}
          </p>
        </div>
        <IdentityChip />
      </div>
      <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile icon={Building2} label="Account">
          {data.account || '—'}
        </Tile>
        <InventoryTiles />
      </div>
    </HeroFrame>
  );
}
