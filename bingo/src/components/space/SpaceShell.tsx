import type { ReactNode } from 'react';
import { SpaceNav } from '@/components/space/SpaceNav';

export function SpaceShell({ title, intro, action, children }: { title: string; intro?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="container-page pb-16 pt-6 md:pt-8">
      <SpaceNav />
      <div className="mt-6 flex flex-col gap-4 md:mt-8 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-[2.1rem] font-extrabold leading-none tracking-[-0.03em] md:text-[2.6rem]">{title}</h1>
          {intro ? <div className="mt-2 text-encre-2">{intro}</div> : null}
        </div>
        {action}
      </div>
      <div className="mt-8">{children}</div>
    </div>
  );
}
