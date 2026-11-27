import { CommandPalette } from '@/components/command-palette';
import { ThemeToggle } from '@/components/theme-toggle';
import { APP_TITLE } from '@/lib/constants';
import Link from 'next/link';

/**
 * AppHeader — Snowflake-branded banner: wordmark, product title, theme toggle.
 * Hidden when printing; the print report renders its own header.
 */
export function AppHeader() {
  return (
    <header className="app-header sticky top-0 z-40 w-full border-b border-border/70 bg-[var(--brand-nav-bg)]/90 text-[var(--brand-nav-fg)] backdrop-blur-lg">
      <div className="h-1 w-full bg-gradient-to-r from-[var(--sf-blue)] via-[var(--sf-mid-blue)] to-[var(--sf-blue)]" />
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex min-w-0 items-center gap-3" aria-label={`Snowflake ${APP_TITLE} home`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/snowflake-logo.svg" alt="Snowflake" width={112} height={27} className="h-6 w-auto shrink-0 sm:h-7" />
          <span className="h-6 w-px bg-border" aria-hidden />
          <span className="truncate text-sm font-semibold tracking-tight sm:text-base">{APP_TITLE}</span>
        </Link>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <CommandPalette />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
