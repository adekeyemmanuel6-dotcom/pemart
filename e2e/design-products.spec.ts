// A new word gets its products from the Designs screen, so the owner can set the prices.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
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

test.describe('on a database that has not had migration 0033 yet', () => {
  const read = (f: string) => fs.readFileSync(path.join(process.cwd(), 'supabase/migrations', f), 'utf8');
  test.beforeAll(async () => {
    await q(`drop function if exists public.admin_design_make_products(jsonb)`);
    const old = read('0021_product_status_import.sql');
    const a = old.indexOf('create or replace function public.admin_catalogue_list'); const b = old.indexOf('end $$;', a) + 'end $$;'.length;
    await q(old.slice(a, b));                                             // the earlier list: no design_id on products
    await q(`delete from products where slug like 'e2e-newword-old%'`);
    await q(`delete from designs where slug like 'e2e-newword-old%'`);
    await q(`insert into designs (slug, name) values ('e2e-newword-old', 'E2E Newword Old')`);
  });
  test.afterAll(async () => { await q(read('0033_design_products.sql')); });   // put the database back to how it was

  test('the Products list offers to create the missing products, and they work', async ({ page }) => {
    await page.goto(`${B}/api/dev/login?email=admin@example.com&role=admin&next=/admin/catalogue`);
    await page.goto(`${B}/admin/catalogue?tab=products`);
    const banner = page.getByRole('region', { name: 'Designs without products' });
    await expect(banner).toBeVisible();
    await expect(banner.getByText(/E2E Newword Old/)).toBeVisible();
    const before = await q(`select count(*)::int n from products`);
    await banner.getByRole('button', { name: /Create products for/ }).click();
    await expect.poll(async () => (await q(`select count(*)::int n from products p join designs d on d.id = p.design_id where d.slug = 'e2e-newword-old'`))[0].n, { timeout: 30_000 }).toBeGreaterThanOrEqual(4);   // the banner goes away with the last missing design, taking its message with it
    const made = await q(`select p.slug, p.status, p.base_price_kobo::int price, p.quality, (select count(*)::int from product_variants v where v.product_id = p.id) variants from products p join designs d on d.id = p.design_id where d.slug = 'e2e-newword-old' order by p.slug`);
    expect(made.map((m) => m.slug)).toEqual(['e2e-newword-old-hoodie', 'e2e-newword-old-normal-tee', 'e2e-newword-old-premium-tee', 'e2e-newword-old-sweatshirt']);
    expect(made.every((m) => m.status === 'draft' && m.price === 0 && m.variants === 40)).toBe(true);
    expect(made.find((m) => m.slug.endsWith('premium-tee'))!.quality).toBe('premium');
    expect((await q(`select count(*)::int n from products`))[0].n).toBe(before[0].n + 4 + (await q(`select count(*)::int n from products p join designs d on d.id = p.design_id where p.slug like 'e2e-newword-old-frame'`))[0].n);
    // they are in the list, ready to price, and the banner is gone for that design
    await page.goto(`${B}/admin/catalogue?tab=products&status=draft&q=e2e-newword-old`);
    await expect(page.getByRole('link', { name: /E2E Newword Old Hoodie/ })).toBeVisible();
    await page.goto(`${B}/admin/catalogue?tab=products`);
    await expect(page.getByRole('region', { name: 'Designs without products' }).getByText(/E2E Newword Old/)).toHaveCount(0);
  });
});
