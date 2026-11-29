import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/AuthShell';
import { SignInForm } from '@/components/auth/AuthForms';
import { safeNext } from '@/lib/safe-redirect';
import { getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Connexion' };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const { suite } = await searchParams;
  const next = safeNext(suite);
  if (await getViewer()) redirect(next);
  const resuming = next.startsWith('/chercher') || next.includes('/offre') || next.startsWith('/proposer') || next.startsWith('/espace/placard');
  return (
    <AuthShell
      title="Connexion"
      intro={resuming ? 'Votre saisie est conservée sur cet appareil : vous la retrouverez juste après.' : 'Retrouvez vos demandes, votre placard et vos messages.'}
      footer={
        <p>
          Pas encore de compte ?{' '}
          <Link className="link font-semibold" href={`/inscription${suite ? `?suite=${encodeURIComponent(next)}` : ''}`}>
            Créer un compte
          </Link>
        </p>
      }
    >
      <SignInForm next={next} />
    </AuthShell>
  );
}
