import { expect, test } from '@playwright/test';
import { BUYER, expectNoHorizontalScroll, newUserPage, SELLER, THIRD, tomorrowIso } from './helpers';

/**
 * Vente de démonstration complète, sur téléphone (390 px) :
 * publication → correspondance → offre avec photo → acceptation → rendez-vous → remise → avis,
 * puis contrôle d'accès avec un troisième membre.
 */
test('vente complète entre l’acheteur et le vendeur de démonstration', async ({ browser }) => {
  const buyer = await newUserPage(browser, BUYER, '/chercher');
  const seller = await newUserPage(browser, SELLER, '/proposer');

  // 1. L'acheteur publie ce qu'il cherche (titre, budget, commune suffisent).
  const b = buyer.page;
  await b.goto('/chercher');
  await b.getByLabel('L’objet recherché').fill('Scie circulaire Makita HS7601');
  await expect(b.getByText('Référence repérée')).toBeVisible();
  await b.getByRole('button', { name: 'L’exiger' }).click();
  await b.getByLabel('Votre budget maximum').fill('70');
  // La commune du profil est proposée d'office ; sinon on la saisit.
  const commune = b.getByRole('combobox', { name: 'Votre commune' });
  if ((await commune.inputValue()) !== 'Remiremont') {
    await commune.fill('Remirem');
    await b.getByRole('option', { name: /Remiremont/ }).first().click();
  }
  await expectNoHorizontalScroll(b);
  await b.getByRole('button', { name: 'Voir l’aperçu' }).click();
  await expect(b.getByRole('heading', { name: 'Votre demande, telle qu’elle apparaîtra' })).toBeVisible();
  await expect(b.getByText('Référence HS7601')).toBeVisible();
  await b.getByRole('button', { name: 'Publier ma recherche' }).click();
  await b.waitForURL(/\/demandes\/[0-9a-f-]{36}\?publiee=1/);
  await expect(b.getByText('Votre recherche est en ligne.')).toBeVisible();
  const requestUrl = new URL(b.url()).pathname;

  // 2. Le vendeur saisit la référence avec une espace : la correspondance est exacte.
  const s = seller.page;
  await s.goto('/proposer');
  await s.getByRole('button', { name: /Saisir un nom ou une référence/ }).click();
  await s.getByLabel('Nom ou référence').fill('Makita HS 7601');
  await s.getByRole('button', { name: 'Voir qui le cherche' }).click();
  await expect(s.getByRole('heading', { name: /cherche/ })).toBeVisible();
  const result = s.getByRole('listitem').filter({ hasText: 'Scie circulaire Makita HS7601' });
  await expect(result).toContainText('Référence exacte');
  await expect(result).toContainText('À 20 km');
  await expectNoHorizontalScroll(s);
  await result.getByRole('button', { name: 'Proposer le mien' }).click();

  // 3. Offre avec état, prix, photo et créneau.
  await s.waitForURL(/\/offre\?depuis=objet/);
  await expect(s.getByLabel('Référence')).toHaveValue(/HS 7601/);
  await s.getByText('Bon état', { exact: true }).click();
  await s.getByLabel('Votre prix').fill('65');
  await s.locator('input[type=file][accept*="image/jpeg"]').first().setInputFiles('tests/fixtures/photo-boulonneuse.jpg');
  await expect(s.getByRole('img', { name: 'Photo 1' })).toBeVisible();
  await s.getByRole('button', { name: 'Ajouter un créneau' }).click();
  await s.getByLabel('Jour').fill(tomorrowIso());
  await s.getByLabel('De', { exact: true }).fill('18:30');
  await s.getByLabel('À', { exact: true }).fill('19:30');
  await s.getByLabel(/Un mot pour/).fill('Lame neuve fournie, utilisée pour une terrasse.');
  await expectNoHorizontalScroll(s);
  await s.getByRole('button', { name: 'Envoyer mon offre' }).click();
  await s.waitForURL(/\/messages\/[0-9a-f-]{36}\?offre=envoyee/);
  await expect(s.getByText('Offre envoyée.', { exact: false }).first()).toBeVisible();
  const conversationUrl = new URL(s.url()).pathname;

  // 4. L'acheteur compare et accepte en choisissant le créneau proposé.
  await b.goto('/espace');
  await b.getByRole('link', { name: /1 offre à comparer/ }).click();
  await expect(b.getByText('65 €').first()).toBeVisible();
  await expect(b.getByRole('img', { name: /Photo de l’objet proposé/ }).first()).toBeVisible();
  await expect(b.getByText('Créneaux proposés par Julien')).toBeVisible();
  await b.getByRole('button', { name: 'Accepter cette offre' }).click();
  await expect(b.getByText('Offre acceptée · objet réservé')).toBeVisible();
  await expect(b.getByText(/Rendez-vous confirmé/)).toBeVisible();

  // La demande n'accepte plus d'offres.
  await b.goto(requestUrl);
  await expect(b.getByText('Un objet est réservé pour cette demande.', { exact: false })).toBeVisible();

  // 5. Conversation privée : message, adresse partagée en privé, confirmation de remise.
  await s.goto(conversationUrl);
  await expect(s.getByText(/Rendez-vous :/)).toBeVisible();
  await s.getByRole('button', { name: 'Partager une adresse en privé' }).click();
  await s.getByLabel('Adresse de la remise').fill('8 rue des Tilleuls, Épinal');
  await s.getByRole('button', { name: 'Envoyer' }).click();
  await expect(s.getByText('8 rue des Tilleuls, Épinal')).toBeVisible();
  await s.getByRole('button', { name: 'Confirmer la remise' }).click();
  await s.getByRole('button', { name: 'Oui, l’objet est remis' }).click();
  await expect(s.getByText(/Vous avez confirmé/)).toBeVisible();

  await b.goto(conversationUrl);
  await expect(b.getByText('8 rue des Tilleuls, Épinal')).toBeVisible();
  await expect(b.getByText('Adresse partagée en privé').first()).toBeVisible();
  await b.getByRole('button', { name: 'Confirmer la remise' }).click();
  await b.getByRole('button', { name: 'Oui, l’objet est remis' }).click();
  await expect(b.getByText('Comment s’est passé l’échange avec Julien ?')).toBeVisible();
  await b.getByText('5', { exact: true }).click();
  await b.getByLabel('Commentaire').fill('Scie conforme, vendeur ponctuel.');
  await b.getByRole('button', { name: 'Publier mon avis' }).click();
  await expect(b.getByText('Remise terminée. Merci pour votre avis.')).toBeVisible();

  // L'historique : la demande est trouvée.
  await b.goto(requestUrl);
  await expect(b.getByText('Bingo ! Cette demande a trouvé son objet.')).toBeVisible();

  // 6. Un troisième membre n'accède ni à la conversation ni au placard du vendeur.
  const third = await newUserPage(browser, THIRD, '/espace');
  await third.page.goto(conversationUrl);
  await expect(third.page.getByRole('heading', { name: 'Cette page n’existe pas, ou plus.' })).toBeVisible();
  await expect(third.page.getByText('8 rue des Tilleuls')).toHaveCount(0);

  await s.goto('/espace/placard');
  const closetLink = s.getByRole('link', { name: /Objectif Pentax SMC-M 50 mm/ });
  const closetHref = await closetLink.getAttribute('href');
  expect(closetHref).toMatch(/\/espace\/placard\/[0-9a-f-]{36}/);
  await third.page.goto(closetHref!);
  await expect(third.page.getByRole('heading', { name: 'Cette page n’existe pas, ou plus.' })).toBeVisible();
  await expect(third.page.getByText('60 €')).toHaveCount(0);

  await Promise.all([buyer.context.close(), seller.context.close(), third.context.close()]);
});
