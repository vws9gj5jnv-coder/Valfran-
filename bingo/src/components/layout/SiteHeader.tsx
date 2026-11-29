import Link from 'next/link';
import { Wordmark } from '@/components/brand/Wordmark';
import { Icon } from '@/components/Icon';
import { NavLink } from '@/components/layout/NavLink';
import type { Counters } from '@/lib/data/counters';
import type { Viewer } from '@/lib/supabase/server';

function Count({ n, label }: { n: number; label: string }) {
  if (!n) return null;
  return (
    <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-sapin px-1.5 text-xs font-semibold leading-5 text-papier tabular">
      {n > 99 ? '99+' : n}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

export function SiteHeader({ viewer, counters }: { viewer: Viewer | null; counters: Counters | null }) {
  return (
    <header className="sticky top-0 z-40 border-b border-trait bg-ivoire">
      <div className="container-page flex h-16 items-center gap-6">
        <Link href="/" className="-ml-1 inline-flex items-center rounded p-1" aria-label="Bingo, accueil">
          <Wordmark className="h-7 w-auto text-encre md:h-8" decorative />
        </Link>

        <nav aria-label="Navigation principale" className="hidden items-center gap-5 md:flex">
          <NavLink href="/explorer">Explorer</NavLink>
          <NavLink href="/espace/placard">Mon placard</NavLink>
          <NavLink href="/messages">
            Messages
            <Count n={counters?.messages ?? 0} label="conversations non lues" />
          </NavLink>
        </nav>

        <div className="ml-auto flex items-center gap-1 md:gap-3">
          {viewer ? (
            <>
              <Link
                href="/espace/notifications"
                prefetch={false}
                className="relative inline-flex size-11 items-center justify-center rounded-full text-encre hover:bg-creme"
                aria-label={counters?.notifications ? `Notifications, ${counters.notifications} non lues` : 'Notifications'}
              >
                <Icon name="bell" className="size-6" />
                {counters?.notifications ? (
                  <span className="absolute right-2 top-2 size-2.5 rounded-full bg-sapin ring-2 ring-ivoire" aria-hidden="true" />
                ) : null}
              </Link>
              <Link href="/espace" prefetch={false} className="hidden min-h-11 items-center gap-2 rounded-full px-3 font-medium hover:bg-creme md:inline-flex">
                <span className="inline-flex size-8 items-center justify-center rounded-full bg-encre text-sm font-semibold text-papier" aria-hidden="true">
                  {viewer.displayName.charAt(0).toUpperCase()}
                </span>
                Mon espace
              </Link>
            </>
          ) : (
            <Link href="/connexion" className="btn btn-secondary btn-sm">
              Connexion
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
