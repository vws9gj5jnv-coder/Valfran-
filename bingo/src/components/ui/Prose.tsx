import type { ReactNode } from 'react';

export function ProsePage({ kicker, title, intro, children }: { kicker?: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <div className="container-page pb-16 pt-8 md:pt-14">
      <div className="max-w-2xl">
        {kicker ? <p className="kicker text-encre-3">{kicker}</p> : null}
        <h1 className="mt-2 font-display text-[2.4rem] font-extrabold leading-[1] tracking-[-0.03em] md:text-[3.25rem]">{title}</h1>
        {intro ? <p className="mt-4 text-lg leading-relaxed text-encre-2">{intro}</p> : null}
        <div className="prose-bingo mt-10 space-y-8 leading-relaxed [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:leading-tight [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </div>
    </div>
  );
}
