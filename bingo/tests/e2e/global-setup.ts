import { execSync } from 'node:child_process';

/** Recrée les données de démonstration (instance locale uniquement : le script refuse le reste). */
export default function globalSetup() {
  execSync('npx tsx scripts/seed-demo.ts', { stdio: 'inherit', cwd: process.cwd() });
}
