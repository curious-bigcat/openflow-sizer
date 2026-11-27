// Static explainer: points at the three data patterns this page demonstrates.

import { Card } from '@/components/ui/card';
import type { LucideIcon } from 'lucide-react';
import { Code2, Server, ShieldCheck } from 'lucide-react';

const PATTERNS: { icon: LucideIcon; title: string; body: string; file: string }[] = [
  {
    icon: Server,
    title: 'Server rendering',
    body: 'The greeting and account run SQL on the server while the page renders.',
    file: 'components/home/hero.tsx',
  },
  {
    icon: Code2,
    title: 'API route',
    body: 'The warehouse and counts load in the browser from a route handler.',
    file: 'app/api/inventory/route.ts',
  },
  {
    icon: ShieldCheck,
    title: "Caller's rights",
    body: 'Once deployed, the same query can run as the viewer or as the app. In Preview both run as you.',
    file: 'app/api/query/route.ts',
  },
];

export function HowItWorks() {
  return (
    <Card className="p-5">
      <p className="text-sm font-semibold">How this page works</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {PATTERNS.map(({ icon: Icon, title, body, file }) => (
          <div key={title} className="flex min-w-0 gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">{title}</p>
              <p className="text-xs text-muted-foreground">{body}</p>
              <code className="block break-all text-[11px] text-muted-foreground">{file}</code>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
