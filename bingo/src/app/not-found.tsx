import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container-page max-w-2xl pb-16 pt-14">
      <p className="kicker text-encre-3">Page introuvable</p>
      <h1 className="mt-2 font-display text-[2.5rem] font-extrabold leading-none tracking-[-0.03em]">Cette page n’existe pas, ou plus.</h1>
      <p className="mt-4 text-encre-2">Une demande a peut-être été retirée, ou ce contenu est privé.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/explorer" className="btn btn-primary">
          Explorer les demandes
        </Link>
        <Link href="/" className="btn btn-secondary">
          Accueil
        </Link>
      </div>
    </div>
  );
}
