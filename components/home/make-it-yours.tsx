'use client';

import { Card } from '@/components/ui/card';
import { copyText } from '@/lib/clipboard';
import { EXAMPLE_PROMPTS } from '@/lib/constants';
import { Check, Copy, Sparkles, X } from 'lucide-react';
import { useState } from 'react';

export function MakeItYours() {
  const [status, setStatus] = useState<{ prompt: string; ok: boolean } | null>(null);

  async function copy(prompt: string) {
    setStatus({ prompt, ok: await copyText(prompt) });
    setTimeout(() => setStatus(null), 1500);
  }

  return (
    <Card id="make-it-yours" className="scroll-mt-20 p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <div className="flex shrink-0 items-center gap-3 md:w-56">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">Make it yours</p>
            <p className="text-xs text-muted-foreground">Ask Cortex Code to build your app</p>
          </div>
        </div>
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-3">
          {EXAMPLE_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => copy(p)}
              className="group flex min-w-0 items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-left text-sm transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="min-w-0 flex-1">&ldquo;{p}&rdquo;</span>
              {status?.prompt === p ? (
                status.ok ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-label="Copied" />
                ) : (
                  <X className="h-3.5 w-3.5 shrink-0 text-destructive" aria-label="Copy failed" />
                )
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              )}
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}
