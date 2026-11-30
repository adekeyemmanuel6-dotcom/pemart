// A new word gets its products from the Designs screen, so the owner can set the prices.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { B, q } from './helpers';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await q(`delete from products where slug like 'e2e-newword%'`);
  await q(`delete from designs where slug like 'e2e-newword%'`);
  await q(`insert into designs (slug, name) values ('e2e-newword-bare', 'E2E Newword Bare')`);
});

test('a new design can be created together with its products', async ({ page }) => {
  await page.goto(`${B}/api/dev/login?email=admin@example.com&role=admin&next=/admin/catalogue`);
  await page.goto(`${B}/admin/catalogue?tab=designs`);
  await page.getByText('+ New design').click();
  const form = page.locator('details', { hasText: '+ New design' });
  await form.getByLabel('Name', { exact: true }).fill('E2E Newword Made');
  await form.getByLabel('Slug', { exact: true }).fill('e2e-newword-made');
  await expect(form.getByLabel('Also create its products so I can set the prices')).toBeChecked();   // on by default
  await form.getByLabel('Also a framed print').check();
  await form.getByRole('button', { name: 'Save design' }).click();
  await expect(page.getByText(/Design saved\. 5 draft products created/)).toBeVisible();
  const rows = await q(`select p.slug, p.status, p.base_price_kobo::int price from products p join designs d on d.id = p.design_id where d.slug = 'e2e-newword-made' order by p.slug`);
  expect(rows.map((r) => r.slug)).toEqual(['e2e-newword-made-frame', 'e2e-newword-made-hoodie', 'e2e-newword-made-normal-tee', 'e2e-newword-made-premium-tee', 'e2e-newword-made-sweatshirt']);
  expect(rows.every((r) => r.status === 'draft' && r.price === 0)).toBe(true);
  // and they are right there in the product list to price
  await page.goto(`${B}/admin/catalogue?tab=products&status=draft&q=e2e-newword-made`);
  await expect(page.getByRole('link', { name: /E2E Newword Made Premium T-shirt/ })).toBeVisible();
});

test('a design with no products is flagged, and one click creates them', async ({ page }) => {
  await page.goto(`${B}/api/dev/login?email=admin@example.com&role=admin&next=/admin/catalogue`);
  await page.goto(`${B}/admin/catalogue?tab=designs`);
  const bare = page.locator('details', { hasText: 'E2E Newword Bare' }).first();
  await expect(bare.getByText('No products yet')).toBeVisible();
  await bare.locator(':scope > summary').click();
  await bare.getByRole('button', { name: 'Create the garments and frame' }).click();
  await expect(page.getByText(/5 draft products created/)).toBeVisible();
  expect((await q(`select count(*)::int n from products p join designs d on d.id = p.design_id where d.slug = 'e2e-newword-bare'`))[0].n).toBe(5);
  await page.goto(`${B}/admin/catalogue?tab=designs`);
  await expect(page.locator('details', { hasText: 'E2E Newword Bare' }).first().getByText('5 products')).toBeVisible();
  // pressing it again creates nothing new
  const again = page.locator('details', { hasText: 'E2E Newword Bare' }).first();
  await again.locator(':scope > summary').click();
  await again.getByRole('button', { name: 'Create the garments and frame' }).click();
  await expect(page.getByText('Nothing new to create: those products already exist.')).toBeVisible();
  const a = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
});
