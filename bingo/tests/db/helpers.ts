import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = join(process.cwd(), file);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
    }
  }
}
loadEnv();

export const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const SECRET = process.env.SUPABASE_SECRET_KEY ?? '';

if (!/127\.0\.0\.1|localhost/.test(URL)) throw new Error('Les tests de base de données ne tournent que sur une instance locale.');

export const admin = createClient(URL, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });
export const anon = () => createClient(URL, PUBLISHABLE, { auth: { persistSession: false, autoRefreshToken: false } });

export type TestUser = { id: string; email: string; client: SupabaseClient };

const PASSWORD = 'Test-bingo-2026';
const created: string[] = [];

export async function createUser(name: string, insee: string): Promise<TestUser> {
  const email = `test-${name.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@tests.bingo.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name, commune_insee: insee } });
  if (error || !data.user) throw error ?? new Error('user');
  created.push(data.user.id);
  const client = anon();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (signInError) throw signInError;
  return { id: data.user.id, email, client };
}

export async function cleanupUsers() {
  for (const id of created.splice(0)) {
    for (const bucket of ['request-photos', 'item-photos', 'offer-photos']) {
      const { data } = await admin.storage.from(bucket).list(id);
      if (data?.length) await admin.storage.from(bucket).remove(data.map((f) => `${id}/${f.name}`));
    }
    await admin.auth.admin.deleteUser(id);
  }
}

export const JPEG = readFileSync(join(process.cwd(), 'tests/fixtures/photo-boulonneuse.jpg'));

export async function publishRequest(u: TestUser, row: Record<string, unknown>) {
  const id = crypto.randomUUID();
  const { error } = await u.client.from('requests').insert({ id, buyer_id: u.id, category: 'outillage', budget_cents: 10000, commune_insee: '88383', ...row });
  if (error) throw error;
  return id;
}

export async function makeOffer(u: TestUser, requestId: string, opts: { itemId?: string; title?: string; price?: number; photos?: string[] } = {}) {
  const { data, error } = await u.client.rpc('create_offer', {
    p_request_id: requestId,
    p_client_token: crypto.randomUUID(),
    p_item_id: opts.itemId ?? null,
    p_item: { title: opts.title ?? 'Objet de test', commune_insee: '88160' },
    p_offer: { condition: 'bon', price_cents: opts.price ?? 9000, photo_paths: opts.photos ?? [] },
  });
  if (error) throw error;
  return data as string;
}
