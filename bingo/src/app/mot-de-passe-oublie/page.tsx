import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth/AuthShell';
import { ForgotPasswordForm } from '@/components/auth/AuthForms';

export const metadata: Metadata = { title: 'Mot de passe oublié' };

export default function ForgotPage() {
  return (
    <AuthShell
      title="Mot de passe oublié"
      intro="Indiquez votre adresse : nous vous envoyons un lien pour en choisir un nouveau."
      footer={
        <Link className="link" href="/connexion">
          Retour à la connexion
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
