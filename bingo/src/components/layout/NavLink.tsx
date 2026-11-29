'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function isActivePath(pathname: string, href: string, exact = false): boolean {
  if (href === '/') return pathname === '/';
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function NavLink({ href, children, className = '', exact = false }: { href: string; children: ReactNode; className?: string; exact?: boolean }) {
  const pathname = usePathname();
  const active = isActivePath(pathname, href, exact);
  return (
    <Link
      href={href}
      prefetch={href.startsWith('/espace') || href.startsWith('/messages') ? false : undefined}
      aria-current={active ? 'page' : undefined}
      className={`relative inline-flex min-h-11 items-center px-1 font-medium transition-colors hover:text-encre ${active ? 'text-encre after:absolute after:inset-x-1 after:bottom-1.5 after:h-[2px] after:bg-encre' : 'text-encre-2'} ${className}`}
    >
      {children}
    </Link>
  );
}
