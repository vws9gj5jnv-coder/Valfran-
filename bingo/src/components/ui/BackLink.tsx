'use client';

import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';

/**
 * Retour vers la page précédente du site (l'explorateur retrouve alors ses filtres et sa position),
 * ou vers une page par défaut si l'on arrive d'ailleurs.
 */
export function BackLink({ fallback, label }: { fallback: string; label: string }) {
  const router = useRouter();
  return (
    <a
      href={fallback}
      onClick={(e) => {
        let sameOrigin = false;
        try {
          sameOrigin = Boolean(document.referrer) && new URL(document.referrer).origin === window.location.origin;
        } catch {
          sameOrigin = false;
        }
        if (sameOrigin && window.history.length > 1) {
          e.preventDefault();
          router.back();
        }
      }}
      className="inline-flex min-h-11 items-center gap-2 font-medium text-encre-2 hover:text-encre"
    >
      <Icon name="arrowLeft" className="size-5" />
      {label}
    </a>
  );
}
