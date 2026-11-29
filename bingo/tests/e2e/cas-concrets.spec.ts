import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { BUYER, login, newUserPage, PASSWORD, SELLER } from './helpers';

function adminClient() {
  const env = Object.fromEntries(
    readFileSync('.env.local', 'utf8')
      .split('\n')
      .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
      .filter(Boolean)
      .map((m) => [m![1], m![2]]),
  );
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
}

test('le brouillon de recherche survit à la connexion demandée', async ({ page }) => {
  await page.goto('/chercher');
  await page.getByLabel('L’objet recherché').fill('Rabot électrique Makita KP0800');
  await page.getByLabel('Votre budget maximum').fill('45');
  await page.getByRole('combobox', { name: 'Votre commune' }).fill('Epinal');
  await page.getByRole('option', { name: /Épinal/ }).first().click();
  await page.getByRole('button', { name: 'Voir l’aperçu' }).click();
  await page.getByRole('button', { name: 'Publier ma recherche' }).click();
  await page.waitForURL(/\/connexion/);
  await expect(page.getByText('Votre saisie est conservée sur cet appareil')).toBeVisible();
  await page.getByLabel('Adresse e-mail').fill(BUYER);
  await page.getByLabel('Mot de passe').fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForURL(/\/chercher\?etape=apercu/);
  await expect(page.getByText('Rabot électrique Makita KP0800')).toBeVisible();
  await expect(page.getByText(/jusqu.à 45/)).toBeVisible();
  await page.getByRole('button', { name: 'Publier ma recherche' }).click();
  await page.waitForURL(/\/demandes\/.+\?publiee=1/);
});

test.describe('localisation refusée', () => {
  test.use({ permissions: [] });
  test('un message utile remplace la position et la commune reste saisissable', async ({ page, context }) => {
    await context.clearPermissions();
    await page.goto('/');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'geolocation', {
        value: { getCurrentPosition: (_ok: unknown, ko: (e: { code: number; PERMISSION_DENIED: number }) => void) => ko({ code: 1, PERMISSION_DENIED: 1 }) },
        configurable: true,
      });
    });
    await page.getByRole('button', { name: 'Autour de moi' }).click();
    await expect(page.getByText('Localisation refusée. Pas de souci : saisissez votre commune.')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Votre commune' })).toBeFocused();
    await page.getByRole('combobox', { name: 'Votre commune' }).fill('88200');
    await page.getByRole('option', { name: 'Remiremont 88200', exact: true }).click();
    await expect(page.getByText('Remiremont (88)').first()).toBeVisible();
  });
});

test('aucune demande dans le rayon : on propose d’élargir puis le placard', async ({ browser }) => {
  const { page, context } = await newUserPage(browser, SELLER, '/proposer');
  await page.goto('/proposer?etape=identifier');
  await page.getByLabel('Nom ou référence').fill('Ponceuse excentrique Festool ETS 150');
  await page.getByRole('button', { name: 'Voir qui le cherche' }).click();
  await expect(page.getByRole('heading', { name: 'Aucune demande à moins de 20 km' })).toBeVisible();
  await page.getByRole('button', { name: 'Élargir à 50 km' }).first().click();
  await expect(page.getByRole('heading', { name: 'Aucune demande à moins de 50 km' })).toBeVisible();
  await page.getByRole('button', { name: 'Garder dans mon placard' }).click();
  await expect(page.getByText('Rangé dans votre placard.')).toBeVisible();
  await context.close();
});

test('retour depuis une fiche : filtres et position conservés', async ({ page }) => {
  await page.goto('/explorer?ou=88383&rayon=100&tri=budget');
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(300);
  const link = page.locator('article a').nth(4);
  await link.click();
  await page.waitForURL(/\/demandes\//);
  await page.goBack();
  await page.waitForURL(/\/explorer\?ou=88383&rayon=100&tri=budget/);
  await expect(page.getByLabel('Trier par')).toHaveValue('budget');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 150);
});

test('connexion interrompue pendant l’envoi d’une offre : la saisie est conservée', async ({ browser }) => {
  const { page, context } = await newUserPage(browser, SELLER, '/explorer');
  await page.goto('/explorer?q=taille-haie');
  await page.getByRole('link', { name: /Taille-haie électrique/ }).first().click();
  await page.getByRole('link', { name: 'J’ai cet objet' }).last().click();
  await page.waitForURL(/\/offre/);
  await page.getByLabel('Nom').fill('Taille-haie Bosch AHS 50');
  await page.getByText('Très bon état', { exact: true }).click();
  await page.getByLabel('Votre prix').fill('35');
  let cut = true;
  await page.route('**/rest/v1/rpc/create_offer', async (route) => {
    if (cut) {
      cut = false;
      await route.abort('internetdisconnected');
    } else {
      await route.continue();
    }
  });
  await page.getByRole('button', { name: 'Envoyer mon offre' }).click();
  await expect(page.getByText('La connexion a été interrompue.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Votre prix')).toHaveValue('35');
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await page.waitForURL(/\/messages\/.+\?offre=envoyee/);
  await context.close();
});

test('photo trop lourde : message clair, rien n’est envoyé', async ({ page }) => {
  await page.goto('/proposer');
  const big = Buffer.alloc(41 * 1024 * 1024, 1);
  await page.locator('#photo-galerie').setInputFiles({ name: 'enorme.jpg', mimeType: 'image/jpeg', buffer: big });
  await expect(page.getByText(/Cette photo est trop lourde \(41 Mo\)/)).toBeVisible();
});

test('recherche expirée : le propriétaire peut la prolonger', async ({ page }) => {
  const admin = adminClient();
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 200 });
  const buyerId = users.users.find((u) => u.email === BUYER)!.id;
  const { data: req } = await admin.from('requests').select('id').eq('buyer_id', buyerId).eq('title', 'Guitare folk pour débuter').single();
  await admin.from('requests').update({ expires_at: new Date(Date.now() - 3600_000).toISOString() }).eq('id', req!.id);

  await page.goto(`/demandes/${req!.id}`);
  await expect(page.getByText(/Cette recherche est terminée depuis le/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Demandes similaires' }).first()).toBeVisible();

  await login(page, BUYER, `/espace/demandes/${req!.id}`);
  await expect(page.getByText('Votre recherche est terminée : elle n’apparaît plus.')).toBeVisible();
  await page.getByRole('button', { name: 'Prolonger de 30 jours' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Recherche prolongée : elle est visible jusqu’au/ })).toBeVisible();
  await page.goto(`/demandes/${req!.id}`);
  await expect(page.getByText(/Cette recherche est terminée/)).toHaveCount(0);
});
