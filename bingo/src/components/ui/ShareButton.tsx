'use client';

import { useState } from 'react';
import { Icon } from '@/components/Icon';

export function ShareButton({ title, text, className = 'btn btn-quiet' }: { title: string; text?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Partage annulé : rien à faire.
    }
  }
  return (
    <button type="button" className={className} onClick={share}>
      <Icon name="share" className="size-5" />
      <span aria-live="polite">{copied ? 'Lien copié' : 'Partager'}</span>
    </button>
  );
}
