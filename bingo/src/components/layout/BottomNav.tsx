'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { isActivePath } from '@/components/layout/NavLink';

const ITEMS = [
  { href: '/', label: 'Accueil', icon: 'home' },
  { href: '/explorer', label: 'Explorer', icon: 'search' },
  { href: '/messages', label: 'Messages', icon: 'message' },
  { href: '/espace', label: 'Mon espace', icon: 'user' },
] as const;

/** Navigation mobile : quatre entrées, à portée de pouce. */
export function BottomNav({ unreadMessages = 0 }: { unreadMessages?: number }) {
  const pathname = usePathname();
  // Les écrans de saisie plein écran gardent toute la hauteur pour leur action principale.
  if (/^\/messages\/[^/]+$/.test(pathname)) return null;
  return (
    <nav aria-label="Navigation" className="bottom-safe fixed inset-x-0 bottom-0 z-40 border-t border-trait bg-ivoire md:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {ITEMS.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                prefetch={item.href === '/' || item.href === '/explorer' ? undefined : false}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-[0.75rem] font-medium ${active ? 'text-encre' : 'text-encre-3'}`}
              >
                <Icon name={item.icon} className="size-6" strokeWidth={active ? 2 : 1.6} />
                <span>{item.label}</span>
                {item.href === '/messages' && unreadMessages > 0 ? (
                  <span className="absolute left-1/2 top-2.5 ml-2 size-2.5 rounded-full bg-sapin ring-2 ring-ivoire">
                    <span className="sr-only">{unreadMessages} conversations non lues</span>
                  </span>
                ) : null}
                {active ? <span className="absolute inset-x-6 top-0 h-[2px] bg-encre" aria-hidden="true" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
