import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/AuthShell';
import { SignUpForm } from '@/components/auth/AuthForms';
import { safeNext } from '@/lib/safe-redirect';
import { getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Créer un compte' };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const { suite } = await searchParams;
  const next = safeNext(suite);
  if (await getViewer()) redirect(next);
  return (
    <AuthShell
      title="Créer un compte"
      intro="Gratuit. Il sert à publier vos recherches, proposer vos objets et échanger en privé."
      footer={
        <p>
          Déjà inscrit ?{' '}
          <Link className="link font-semibold" href={`/connexion${suite ? `?suite=${encodeURIComponent(next)}` : ''}`}>
            Se connecter
          </Link>
        </p>
      }
    >
      <SignUpForm next={next} />
    </AuthShell>
  );
}
