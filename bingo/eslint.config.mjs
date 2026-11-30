import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: ['.next/**', 'node_modules/**', 'playwright-report/**', 'test-results/**', 'next-env.d.ts', 'supabase/**'],
  },
  {
    // crypto.randomUUID() n'existe pas sur un téléphone qui ouvre le site en http sur le réseau local.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'crypto', property: 'randomUUID', message: 'Utilisez newId() de @/lib/uuid (fonctionne aussi hors HTTPS).' },
      ],
    },
  },
];

export default config;
