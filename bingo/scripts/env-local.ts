/**
 * Écrit .env.local à partir du Supabase local (lancez d'abord `npm run db:start`).
 *
 *   npm run env:local               → pour tester sur cet ordinateur (http://localhost:3000)
 *   npm run env:local -- --reseau   → pour tester sur un téléphone connecté au même Wi-Fi
 *   npm run env:local -- --reseau=192.168.1.20   → en imposant l'adresse de l'ordinateur
 *
 * Les autres variables déjà présentes (ANTHROPIC_API_KEY…) sont conservées.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const file = join(root, '.env.local');
const PORT = 3000;

// Interfaces virtuelles (Docker, machines virtuelles, VPN) : jamais l'adresse vue par le téléphone.
const VIRTUAL = /^(docker|br-|veth|virbr|vboxnet|vmnet|vEthernet|cni|podman|lxc|lxd|utun|tun|tap|tailscale|zt|wg)/i;

function localNetworkAddress(): string | null {
  const addresses = Object.entries(networkInterfaces())
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
  // Box et routeurs domestiques d'abord.
  return (
    addresses.find((a) => a.startsWith('192.168.')) ??
    addresses.find((a) => a.startsWith('10.')) ??
    addresses.find((a) => /^172\.(1[6-9]|2\d|3[01])\./.test(a)) ??
    addresses[0] ??
    null
  );
}

const flag = process.argv.slice(2).find((a) => a === '--reseau' || a.startsWith('--reseau='));
const ip = flag ? (flag.includes('=') ? flag.split('=')[1] : localNetworkAddress()) : null;
if (flag && !ip) {
  console.error('Adresse de l’ordinateur sur le réseau introuvable. Indiquez-la : npm run env:local -- --reseau=192.168.1.20');
  process.exit(1);
}

let status: Record<string, string>;
try {
  status = JSON.parse(execSync('npx supabase status -o json', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
} catch {
  console.error('Supabase local ne répond pas. Lancez d’abord : npm run db:start');
  process.exit(1);
}
if (!status.API_URL || !status.PUBLISHABLE_KEY || !status.SECRET_KEY) {
  console.error('Réponse inattendue de « supabase status » : URL ou clés absentes.');
  process.exit(1);
}

const api = new URL(status.API_URL);
if (ip) api.hostname = ip;
const site = `http://${ip ?? 'localhost'}:${PORT}`;

const lines = existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/) : [];
while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
function set(key: string, value: string, keepExisting = false) {
  const i = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (i === -1) lines.push(`${key}=${value}`);
  else if (!keepExisting) lines[i] = `${key}=${value}`;
}
set('NEXT_PUBLIC_SITE_URL', site);
set('NEXT_PUBLIC_SUPABASE_URL', api.origin);
set('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', status.PUBLISHABLE_KEY);
set('SUPABASE_SECRET_KEY', status.SECRET_KEY);
set('NEXT_PUBLIC_DEMO_MODE', 'true', true);
writeFileSync(file, lines.join('\n') + '\n');

if (ip) {
  console.log(`.env.local prêt pour le réseau local : cet ordinateur est joignable à l’adresse ${ip}.`);
  if (flag && !flag.includes('=')) console.log('Si ce n’est pas la bonne adresse, indiquez-la : npm run env:local -- --reseau=192.168.1.20');
  console.log('Lancez « npm run build » puis « npm run start »,');
  console.log(`et ouvrez ${site} sur le téléphone, connecté au même Wi-Fi que cet ordinateur.`);
  console.log('Pour revenir à l’ordinateur seul : npm run env:local');
} else {
  console.log('.env.local prêt. Ensuite : npm run demo:seed, puis npm run dev → http://localhost:3000');
}
