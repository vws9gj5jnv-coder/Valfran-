import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth/AuthShell';
import { NewPasswordForm } from '@/components/auth/AuthForms';
import { getViewer } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Nouveau mot de passe' };

export default async function NewPasswordPage() {
  const viewer = await getViewer();
  if (!viewer) {
    return (
      <AuthShell title="Lien expiré" intro="Ce lien de réinitialisation n’est plus valable. Demandez-en un nouveau, il arrive en quelques secondes.">
        <Link href="/mot-de-passe-oublie" className="btn btn-primary btn-block">
          Recevoir un nouveau lien
        </Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Nouveau mot de passe" intro={`Compte : ${viewer.email ?? viewer.displayName}`}>
      <NewPasswordForm />
    </AuthShell>
  );
}
