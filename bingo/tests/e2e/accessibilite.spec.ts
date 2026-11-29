import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { expectNoHorizontalScroll, login, SELLER } from './helpers';

const PUBLIC_PAGES = ['/', '/explorer', '/explorer?ou=88383&rayon=50', '/proposer', '/chercher', '/connexion', '/inscription', '/comment-ca-marche'];

for (const width of [360, 1440]) {
  test.describe(`largeur ${width} px`, () => {
    test.use({ viewport: { width, height: width < 800 ? 780 : 900 } });

    for (const path of PUBLIC_PAGES) {
      test(`accessibilité et absence de débordement : ${path}`, async ({ page }) => {
        await page.goto(path, { waitUntil: 'networkidle' });
        await expectNoHorizontalScroll(page);
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).exclude('nextjs-portal').analyze();
        const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
      });
    }

    test('fiche de demande et envoi d’offre', async ({ page }) => {
      await page.goto('/explorer?q=boulonneuse');
      await page.locator('article a').first().click();
      await page.waitForURL(/\/demandes\//);
      await expectNoHorizontalScroll(page);
      let results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('nextjs-portal').analyze();
      expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
      const offerLink = width < 800 ? page.getByRole('link', { name: 'J’ai cet objet' }).last() : page.getByRole('link', { name: 'J’ai cet objet' }).first();
      const href = await offerLink.getAttribute('href');
      await login(page, SELLER, href!);
      await page.waitForURL(/\/offre/);
      await expectNoHorizontalScroll(page);
      results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('nextjs-portal').analyze();
      expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    });
  });
}
