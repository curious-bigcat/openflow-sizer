import type { LucideIcon } from 'lucide-react';
import type React from 'react';

/** Compact glass tile used inside the hero. */
export function Tile({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border bg-background/60 px-4 py-3 backdrop-blur">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="truncate text-sm font-semibold">{children}</div>
      </div>
    </div>
  );
}
