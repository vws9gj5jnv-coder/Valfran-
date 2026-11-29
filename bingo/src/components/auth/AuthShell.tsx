import type { ReactNode } from 'react';

export function AuthShell({ title, intro, children, footer }: { title: string; intro?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="container-page flex justify-center pb-16 pt-10 md:pt-16">
      <div className="w-full max-w-md">
        <h1 className="font-display text-[2.25rem] font-extrabold leading-none tracking-[-0.03em]">{title}</h1>
        {intro ? <p className="mt-3 text-encre-2">{intro}</p> : null}
        <div className="mt-8">{children}</div>
        {footer ? <div className="mt-8 rule pt-6 text-center">{footer}</div> : null}
      </div>
    </div>
  );
}
