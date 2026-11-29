import { expect, type Browser, type Page } from '@playwright/test';

export const PASSWORD = 'Bingo-demo-2026';
export const BUYER = 'acheteur@demo.bingo.test';
export const SELLER = 'vendeur@demo.bingo.test';
export const THIRD = 'curieux@demo.bingo.test';

export async function login(page: Page, email: string, next = '/espace') {
  await page.goto(`/connexion?suite=${encodeURIComponent(next)}`);
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/connexion'));
}

export async function newUserPage(browser: Browser, email: string, next = '/espace') {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', hasTouch: true });
  const page = await context.newPage();
  await login(page, email, next);
  return { context, page };
}

export function tomorrowIso(): string {
  const d = new Date(Date.now() + 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
