'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';

/** Fenêtre modale native (<dialog>) : piège le focus, se ferme avec Échap. Feuille basse sur mobile. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="dialog-titre"
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-auto rounded-t-[14px] bg-papier p-0 text-encre shadow-[var(--shadow-sheet)] backdrop:bg-encre/40 sm:m-auto sm:max-w-lg sm:rounded-[14px]"
    >
      <div className="flex items-center justify-between border-b border-trait px-5 py-3">
        <h2 id="dialog-titre" className="font-display text-xl font-bold">
          {title}
        </h2>
        <button type="button" onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-creme" aria-label="Fermer">
          <Icon name="x" className="size-5" />
        </button>
      </div>
      <div className="px-5 pb-[calc(1.25rem+var(--safe-bottom))] pt-4">{children}</div>
    </dialog>
  );
}
