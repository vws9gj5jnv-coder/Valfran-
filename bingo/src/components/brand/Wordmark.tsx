import data from './wordmark.json';

/**
 * Mot-symbole Bingo : Bricolage Grotesque très gras, approche resserrée, et le point du i
 * agrandi en vert sapin — le « Bingo ! » de la personne qui trouve enfin son objet.
 */
export function Wordmark({ className, decorative = false }: { className?: string; decorative?: boolean }) {
  return (
    <svg
      viewBox={data.viewBox}
      className={className}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : 'Bingo'}
      focusable="false"
    >
      <path d={data.letters} fill="currentColor" />
      <circle cx={data.dot.cx} cy={data.dot.cy} r={data.dot.r} className="fill-sapin" />
    </svg>
  );
}
