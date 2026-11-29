'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isActivePath } from '@/components/layout/NavLink';

const LINKS = [
  { href: '/espace', label: 'À faire', exact: true },
  { href: '/espace/demandes', label: 'Mes demandes' },
  { href: '/espace/placard', label: 'Mon placard' },
  { href: '/espace/offres', label: 'Mes offres' },
  { href: '/messages', label: 'Messages' },
  { href: '/espace/rendez-vous', label: 'Rendez-vous' },
  { href: '/espace/notifications', label: 'Notifications' },
  { href: '/espace/profil', label: 'Profil' },
];

export function SpaceNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Mon espace" className="scrollbar-none -mx-4 overflow-x-auto border-b border-trait px-4 md:mx-0 md:px-0">
      <ul className="flex min-w-max gap-5">
        {LINKS.map((l) => {
          const active = l.exact ? pathname === l.href : isActivePath(pathname, l.href);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? 'page' : undefined}
                className={`relative inline-flex min-h-12 items-center text-[0.9375rem] font-medium ${active ? 'text-encre after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-encre' : 'text-encre-2 hover:text-encre'}`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
