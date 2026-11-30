/**
 * Données de démonstration Bingo — à n'utiliser QUE sur un environnement local ou de démonstration.
 *
 *   npm run demo:seed
 *
 * Crée des membres fictifs (dont deux comptes de test, acheteur et vendeur), leurs demandes,
 * un placard et un échange terminé. Relancer le script remplace les données de démonstration.
 * Refuse de s'exécuter sur une URL Supabase distante, sauf BINGO_DEMO_SEED=autoriser
 * (projet de démonstration dédié, jamais la production).
 */
import { readFileSync, existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const root = join(import.meta.dirname, '..');

function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = join(root, file);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}
loadEnv();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const secret = process.env.SUPABASE_SECRET_KEY ?? '';
if (!url || !secret) {
  console.error('NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY sont nécessaires (voir .env.example).');
  process.exit(1);
}
// « Locale » : l'URL désigne cet ordinateur (boucle locale, ou son adresse sur le Wi-Fi pour tester sur un téléphone).
const isLocal = (() => {
  try {
    const host = new URL(url).hostname;
    const own = Object.values(networkInterfaces()).flat().map((a) => a?.address);
    return host === 'localhost' || host === '127.0.0.1' || own.includes(host);
  } catch {
    return false;
  }
})();
if (!isLocal && process.env.BINGO_DEMO_SEED !== 'autoriser') {
  console.error(`Refusé : ${url} n'est pas une instance locale. Les données de démonstration ne doivent jamais aller en production.`);
  console.error('Pour un projet de démonstration dédié uniquement : BINGO_DEMO_SEED=autoriser npm run demo:seed');
  process.exit(1);
}

export const DEMO_PASSWORD = 'Bingo-demo-2026';
export const DEMO_DOMAIN = 'demo.bingo.test';

const admin: SupabaseClient = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

type Member = { key: string; email: string; name: string; insee: string; admin?: boolean; bio?: string };

const MEMBERS: Member[] = [
  { key: 'acheteur', email: `acheteur@${DEMO_DOMAIN}`, name: 'Camille', insee: '88383', bio: 'Je bricole le week-end et je préfère l’occasion au neuf.' },
  { key: 'vendeur', email: `vendeur@${DEMO_DOMAIN}`, name: 'Julien', insee: '88160', bio: 'Garage bien rempli, outils entretenus.' },
  { key: 'curieux', email: `curieux@${DEMO_DOMAIN}`, name: 'Sophie', insee: '88429' },
  { key: 'admin', email: `moderation@${DEMO_DOMAIN}`, name: 'Modération Bingo', insee: '88160', admin: true },
  { key: 'nadia', email: `nadia@${DEMO_DOMAIN}`, name: 'Nadia', insee: '88160' },
  { key: 'thomas', email: `thomas@${DEMO_DOMAIN}`, name: 'Thomas', insee: '88415' },
  { key: 'elise', email: `elise@${DEMO_DOMAIN}`, name: 'Élise', insee: '88196' },
  { key: 'marc', email: `marc@${DEMO_DOMAIN}`, name: 'Marc', insee: '88486' },
  { key: 'lea', email: `lea@${DEMO_DOMAIN}`, name: 'Léa', insee: '88429' },
  { key: 'hugo', email: `hugo@${DEMO_DOMAIN}`, name: 'Hugo', insee: '54395' },
  { key: 'ines', email: `ines@${DEMO_DOMAIN}`, name: 'Inès', insee: '69123' },
  { key: 'paul', email: `paul@${DEMO_DOMAIN}`, name: 'Paul', insee: '75056' },
];

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const daysFromNow = (d: number) => new Date(Date.now() + d * 86400_000).toISOString();

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what} : ${error.message}`);
  return data;
}

async function removeExisting() {
  const existing: { id: string; email?: string }[] = [];
  for (let page = 1; page < 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    existing.push(...data.users);
    if (data.users.length < 200) break;
  }
  const demo = existing.filter((u) => u.email?.endsWith(`@${DEMO_DOMAIN}`));
  for (const u of demo) {
    for (const bucket of ['request-photos', 'item-photos', 'offer-photos']) {
      const { data: files } = await admin.storage.from(bucket).list(u.id, { limit: 1000 });
      if (files?.length) await admin.storage.from(bucket).remove(files.map((f) => `${u.id}/${f.name}`));
    }
    await admin.auth.admin.deleteUser(u.id);
  }
  return demo.length;
}

async function upload(bucket: string, path: string, asset: string) {
  const body = readFileSync(join(root, 'scripts/demo-assets', asset));
  await must(admin.storage.from(bucket).upload(path, body, { contentType: 'image/jpeg', upsert: true }), `photo ${asset}`);
  return path;
}

async function main() {
  const removed = await removeExisting();
  if (removed) console.log(`${removed} membres de démonstration précédents supprimés.`);

  const ids: Record<string, string> = {};
  for (const m of MEMBERS) {
    const { data, error } = await admin.auth.admin.createUser({
      email: m.email,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: m.name, commune_insee: m.insee },
    });
    if (error || !data.user) throw new Error(`création de ${m.email} : ${error?.message}`);
    ids[m.key] = data.user.id;
    if (m.bio) await must(admin.from('profiles').update({ bio: m.bio }).eq('id', data.user.id), 'bio');
    if (m.admin) await must(admin.from('admins').insert({ user_id: data.user.id }), 'admin');
  }

  // Placard du vendeur (avant les demandes, pour déclencher les alertes de correspondance).
  const lensItem = crypto.randomUUID();
  await must(
    admin.from('items').insert([
      {
        id: lensItem,
        owner_id: ids.vendeur,
        category: 'photo',
        title: 'Objectif Pentax SMC-M 50 mm f/1.7',
        brand: 'Pentax',
        reference: 'SMC-M 50mm f/1.7',
        attributes: { mount: 'Pentax K', focal: '50', aperture: 'f/1.7' },
        condition: 'tres_bon',
        description: 'Bagues souples, optique propre, bouchons fournis.',
        min_price_cents: 6000,
        photo_paths: [await upload('item-photos', `${ids.vendeur}/${lensItem}.jpg`, 'ref-pentax-objectif.jpg')],
        commune_insee: '88160',
        in_closet: true,
        alerts_enabled: true,
      },
      {
        id: crypto.randomUUID(),
        owner_id: ids.vendeur,
        category: 'outillage',
        title: 'Perceuse-visseuse Makita DDF482',
        brand: 'Makita',
        reference: 'DDF482',
        attributes: { voltage: 18, battery: 'sans' },
        condition: 'bon',
        description: null,
        min_price_cents: 5000,
        photo_paths: [],
        commune_insee: '88160',
        in_closet: true,
        alerts_enabled: true,
      },
    ], { defaultToNull: false }),
    'placard',
  );

  type Req = Record<string, unknown> & { buyer: string; photo?: string; hours: number };
  const requests: Req[] = [
    {
      buyer: 'acheteur', hours: 2, category: 'outillage', title: 'Boulonneuse sans fil 18 V', brand: 'Makita', reference: 'DTW285',
      reference_strict: true, budget_cents: 12000, commune_insee: '88383', radius_km: 30,
      criteria: [
        { key: 'battery', value: 'indifferent', required: false },
        { key: 'voltage', value: 18, required: true },
      ],
      availability: ['semaine_soir', 'samedi'], availability_note: 'Après 18 h en semaine.',
      description: 'Pour changer les roues de deux voitures. J’ai déjà des batteries Makita 18 V : batterie facultative.',
    },
    {
      buyer: 'nadia', hours: 5, category: 'photo', title: 'Objectif Pentax 50 mm f/1.7', brand: 'Pentax', reference: null,
      budget_cents: 8000, commune_insee: '88160', radius_km: 30, photo: 'ref-pentax-objectif.jpg',
      criteria: [
        { key: 'mount', value: 'Pentax K', required: true },
        { key: 'focal', value: '50', required: true },
      ],
      availability: ['samedi', 'dimanche'],
      description: 'Pour un boîtier argentique Pentax ME Super. Une version f/1.4 me conviendrait aussi.',
    },
    {
      buyer: 'thomas', hours: 26, category: 'vetements', title: 'Pantalon de travail noir', brand: null, reference: null,
      budget_cents: 2500, commune_insee: '88415', radius_km: 20, photo: 'ref-pantalon.jpg',
      criteria: [
        { key: 'waist_cm', value: 84, required: true, tolerance: 1 },
        { key: 'inseam_cm', value: 78, required: true, tolerance: 1 },
        { key: 'length_cm', value: 104, required: false, tolerance: 1 },
        { key: 'size_label', value: '40', required: false },
      ],
      availability: ['semaine_soir'],
      description: 'Mesures prises à plat sur un pantalon qui me va bien. Poches genouillères appréciées.',
    },
    {
      buyer: 'marc', hours: 6, category: 'outillage', title: 'Visseuse à chocs Bosch GDR 18V-LI', brand: 'Bosch', reference: 'GDR 18V-LI',
      reference_strict: false, budget_cents: 7000, commune_insee: '88486', radius_km: 30, photo: 'ref-visseuse-bosch.jpg',
      criteria: [{ key: 'battery', value: 'sans', required: false }],
      availability: ['samedi'],
    },
    {
      buyer: 'lea', hours: 9, category: 'outillage', title: 'Taille-haie électrique', brand: null, reference: null,
      budget_cents: 4000, commune_insee: '88429', radius_km: 20, criteria: [], availability: ['samedi', 'dimanche'],
      description: 'Pour une haie de 15 m. Filaire ou sur batterie.',
    },
    {
      buyer: 'elise', hours: 72, category: 'maison', title: 'Machine à coudre Singer ancienne', brand: 'Singer', reference: null,
      budget_cents: 9000, commune_insee: '88196', radius_km: 50, photo: 'ref-singer.jpg', criteria: [],
      availability: ['semaine_journee', 'samedi'], description: 'Une Singer 201 ou 15K de préférence, même à réviser.',
      accepted_conditions: ['tres_bon', 'bon', 'correct', 'pieces'],
    },
    {
      buyer: 'acheteur', hours: 50, category: 'musique', title: 'Guitare folk pour débuter', brand: null, reference: null,
      budget_cents: 12000, commune_insee: '88383', radius_km: 30, criteria: [{ key: 'left_handed', value: true, required: false }],
      availability: ['samedi'], description: 'Pour ma fille de 14 ans. Taille adulte.',
    },
    {
      buyer: 'nadia', hours: 30, category: 'photo', title: 'Boîtier Panasonic Lumix GX1', brand: 'Panasonic', reference: 'GX1',
      budget_cents: 11000, commune_insee: '88209', radius_km: 30, photo: 'ref-lumix-gx1.jpg',
      criteria: [{ key: 'mount', value: 'Micro 4/3', required: true }],
    },
    {
      buyer: 'thomas', hours: 80, category: 'outillage', title: 'Servante d’atelier 6 tiroirs', brand: null, reference: null,
      budget_cents: 15000, commune_insee: '88383', radius_km: 30, criteria: [], availability: ['samedi'],
    },
    {
      buyer: 'hugo', hours: 96, category: 'outillage', title: 'Perforateur SDS-Plus', brand: 'Bosch', reference: 'GBH 2-26',
      reference_strict: false, budget_cents: 9000, commune_insee: '54395', radius_km: 30, criteria: [],
    },
    {
      buyer: 'ines', hours: 40, category: 'outillage', title: 'Ponceuse excentrique Festool', brand: 'Festool', reference: 'ETS 150',
      reference_strict: false, budget_cents: 15000, commune_insee: '69123', radius_km: 20, criteria: [],
    },
    {
      buyer: 'paul', hours: 120, category: 'musique', title: 'Ampli guitare Fender Blues Junior', brand: 'Fender', reference: 'Blues Junior',
      budget_cents: 35000, commune_insee: '75056', radius_km: 20, criteria: [],
    },
  ];

  const requestIds: string[] = [];
  for (const r of requests) {
    const id = crypto.randomUUID();
    const { buyer, photo, hours, ...row } = r;
    const photo_path = photo ? await upload('request-photos', `${ids[buyer]}/${id}.jpg`, photo) : null;
    await must(
      admin.from('requests').insert({
        id,
        buyer_id: ids[buyer],
        photo_path,
        created_at: hoursAgo(hours),
        expires_at: daysFromNow(30 - Math.floor(hours / 24)),
        ...row,
      }),
      `demande ${String(row.title)}`,
    );
    requestIds.push(id);
  }

  // Un échange terminé, avec avis, pour donner un historique au vendeur de démonstration.
  const pastRequest = crypto.randomUUID();
  const pastItem = crypto.randomUUID();
  const pastOffer = crypto.randomUUID();
  await must(
    admin.from('requests').insert({
      id: pastRequest, buyer_id: ids.elise, category: 'outillage', title: 'Scie sauteuse', budget_cents: 4500,
      commune_insee: '88196', created_at: hoursAgo(24 * 40), expires_at: daysFromNow(5), criteria: [],
    }),
    'demande passée',
  );
  await must(
    admin.from('items').insert({ id: pastItem, owner_id: ids.vendeur, category: 'outillage', title: 'Scie sauteuse Bosch PST 700', commune_insee: '88160' }),
    'objet passé',
  );
  await must(
    admin.from('offers').insert({
      id: pastOffer, request_id: pastRequest, buyer_id: ids.elise, seller_id: ids.vendeur, item_id: pastItem,
      title: 'Scie sauteuse Bosch PST 700', condition: 'bon', price_cents: 4000, client_token: crypto.randomUUID(),
      status: 'completed', accepted_at: hoursAgo(24 * 38), buyer_confirmed_at: hoursAgo(24 * 36), seller_confirmed_at: hoursAgo(24 * 36),
      completed_at: hoursAgo(24 * 36), created_at: hoursAgo(24 * 39),
    }),
    'offre passée',
  );
  await must(admin.from('requests').update({ status: 'fulfilled', accepted_offer_id: pastOffer }).eq('id', pastRequest), 'statut passé');
  await must(admin.from('items').update({ status: 'sold' }).eq('id', pastItem), 'objet vendu');
  await must(
    admin.from('reviews').insert([
      { offer_id: pastOffer, author_id: ids.elise, target_id: ids.vendeur, rating: 5, comment: 'Scie propre, comme décrite. Échange rapide et sympathique.' },
      { offer_id: pastOffer, author_id: ids.vendeur, target_id: ids.elise, rating: 5, comment: 'Ponctuelle, merci !' },
    ]),
    'avis',
  );

  console.log(`\nDonnées de démonstration prêtes : ${MEMBERS.length} membres, ${requestIds.length + 1} demandes.`);
  console.log(`Mot de passe des comptes : ${DEMO_PASSWORD}`);
  console.log(`  Acheteur   acheteur@${DEMO_DOMAIN}   (Camille, Remiremont)`);
  console.log(`  Vendeur    vendeur@${DEMO_DOMAIN}    (Julien, Épinal)`);
  console.log(`  Tiers      curieux@${DEMO_DOMAIN}    (Sophie, Saint-Nabord)`);
  console.log(`  Modération moderation@${DEMO_DOMAIN}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
