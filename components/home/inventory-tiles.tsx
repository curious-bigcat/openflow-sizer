'use client';

// Fetches /api/inventory. SHOW WAREHOUSES / SHOW DATABASES can take seconds
// on large accounts, so these tiles load after the server-rendered hero.

import { CountUp } from '@/components/home/count-up';
import { Tile } from '@/components/home/tile';
import { WarehouseStatus } from '@/components/home/warehouse-status';
import { Skeleton } from '@/components/ui/skeleton';
import type { Identity } from '@/lib/run-as';
import { useQuery } from '@tanstack/react-query';
import { Database, Server, Warehouse } from 'lucide-react';

type Inventory = {
  // undefined: the query failed; null: no warehouse selected
  warehouse?: { name: string; state: string | null; size: string | null } | null;
  warehouseCount: number | null;
  databaseCount: number | null;
  identity: Identity | null;
};

async function fetchInventory(): Promise<Inventory> {
  const res = await fetch('/api/inventory');
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(json.error ?? `HTTP error ${res.status}`);
  return json;
}

// Only say "you" when the counts came from the viewer's own role.
const WHO: Record<Identity, string> = {
  caller: 'you can see',
  dev: 'visible in dev',
};

export function InventoryTiles() {
  const { data, error } = useQuery({ queryKey: ['inventory'], queryFn: fetchInventory });
  const pending = <Skeleton className="mt-1 h-4 w-20" />;
  const failed = <span className="font-normal text-muted-foreground">Unavailable</span>;
  const value = (n?: number | null) =>
    error || (data && n == null) ? failed : data ? <CountUp value={n ?? 0} /> : pending;
  const who = data?.identity ? WHO[data.identity] : 'you can see';

  return (
    <>
      <Tile icon={Warehouse} label="Warehouse">
        {error || (data && data.warehouse === undefined) ? (
          failed
        ) : data ? (
          <WarehouseStatus
            name={data.warehouse?.name ?? null}
            state={data.warehouse?.state ?? null}
            size={data.warehouse?.size ?? null}
          />
        ) : (
          pending
        )}
      </Tile>
      <Tile icon={Database} label={`Databases ${who}`}>
        {value(data?.databaseCount)}
      </Tile>
      <Tile icon={Server} label={`Warehouses ${who}`}>
        {value(data?.warehouseCount)}
      </Tile>
    </>
  );
}
