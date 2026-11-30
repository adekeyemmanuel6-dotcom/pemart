// Delete designs, collections and bundles: one at a time, or several at once, with protection for anything in use.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { B, q } from './helpers';

test.describe.configure({ mode: 'serial' });
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

test.beforeAll(async () => {
  await q(`delete from products where slug like 'e2e-del-%'`);
  await q(`delete from designs where slug like 'e2e-del-%'`);
  await q(`delete from collections where slug like 'e2e-del-%'`);
  await q(`delete from bundles where slug like 'e2e-del-%'`);
  await q(`insert into designs (slug, name) values ('e2e-del-d1', 'E2E Del Design One'), ('e2e-del-d2', 'E2E Del Design Two'), ('e2e-del-d3', 'E2E Del Design Used')`);
  await q(`insert into products (slug, name, type, design_id, base_price_kobo, status) select 'e2e-del-tee', 'x', 'tee', id, 100, 'draft' from designs where slug = 'e2e-del-d3'`);
  await q(`insert into collections (slug, name) values ('e2e-del-c1', 'E2E Del Collection One'), ('e2e-del-c2', 'E2E Del Collection Two')`);
  await q(`insert into products (slug, name, type, collection_id, base_price_kobo, status) select 'e2e-del-in-col', 'x', 'tee', id, 100, 'draft' from collections where slug = 'e2e-del-c2'`);
  await q(`insert into bundles (slug, name, kind, price_kobo) values ('e2e-del-b1', 'E2E Del Bundle One', 'combo', 100), ('e2e-del-b2', 'E2E Del Bundle Two', 'combo', 100)`);
});

test('designs: delete one from its own editor; delete several by ticking; a design in use is protected and explained', async ({ page }) => {
  await page.goto(`${B}/api/dev/login?email=admin@example.com&role=admin&next=/admin/catalogue`);
  await page.goto(`${B}/admin/catalogue?tab=designs`);
  // one: from its editor
  await page.locator('details', { hasText: 'E2E Del Design One' }).first().locator(':scope > summary').click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete this design' }).first().click();
  await expect.poll(async () => (await q(`select 1 from designs where slug = 'e2e-del-d1'`)).length).toBe(0);   // its row disappears with it, so there is no message left to read
  await expect(page.getByText(/e2e-del-d1/)).toHaveCount(0);
  // several: Design Two (free) and Design Used (a product uses it)
  await page.getByText('Delete several designs…').click();
  await page.getByLabel('Find designs').fill('E2E Del');
  await page.getByRole('group', { name: 'designs' }).getByLabel(/E2E Del Design Two/).check();
  await page.getByRole('group', { name: 'designs' }).getByLabel(/E2E Del Design Used/).check();
  await expect(page.getByText(/^2 selected\. Anything/)).toBeVisible();
  // without the confirm box nothing is deleted
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete 2 selected' }).click();
  await expect(page.getByText('Tick the box to confirm the permanent delete.')).toBeVisible();
  expect(await q(`select 1 from designs where slug in ('e2e-del-d2','e2e-del-d3')`)).toHaveLength(2);
  await page.getByLabel('Yes, delete permanently').check();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete 2 selected' }).click();
  await expect(page.getByText(/1 design deleted\./)).toBeVisible();
  await expect(page.getByText(/E2E Del Design Used: not deleted, 1 product still uses it/)).toBeVisible();
  expect(await q(`select slug from designs where slug like 'e2e-del-d%' order by slug`)).toEqual([{ slug: 'e2e-del-d3' }]);
  const a = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(a.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
});

test('collections: deleting keeps their products, and says so', async ({ page }) => {
  await page.goto(`${B}/api/dev/login?email=admin@example.com&role=admin&next=/admin/catalogue`);
  await page.goto(`${B}/admin/catalogue?tab=collections`);
  await page.getByText('Delete several collections…').click();
  await page.getByLabel('Find collections').fill('E2E Del');
  await page.getByRole('group', { name: 'collections' }).getByLabel(/E2E Del Collection Two/).check();
  await page.getByLabel('Yes, delete permanently').check();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete 1 selected' }).click();
  await expect(page.getByText(/1 collection deleted\. Their 1 product and 0 designs were kept/)).toBeVisible();
  expect(await q(`select collection_id from products where slug = 'e2e-del-in-col'`)).toEqual([{ collection_id: null }]);
});

test('bundles: delete from the list and from the bundle page; one on a past order is protected', async ({ page }) => {
  await page.goto(`${B}/api/dev/login?email=admin@example.com&role=admin&next=/admin/catalogue`);
  // from the bundle's own page: goes back to the list
  const [b1] = await q(`select id from bundles where slug = 'e2e-del-b1'`);
  await page.goto(`${B}/admin/catalogue/bundles/${b1.id}`);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete this bundle' }).click();
  await page.waitForURL(/\/admin\/catalogue\?tab=bundles/);
  expect(await q(`select 1 from bundles where slug = 'e2e-del-b1'`)).toHaveLength(0);
  // a past order protects the other one
  const [o] = await q(`insert into orders (contact_email, contact_phone, address, subtotal_kobo, total_kobo) values ('e2e-del@example.com', '+2348031234567', '{}'::jsonb, 100, 100) returning id`);
  await q(`insert into order_items (order_id, kind, name, quantity, unit_price_kobo, bundle_id) select $1, 'bundle', 'x', 1, 100, id from bundles where slug = 'e2e-del-b2'`, [o.id]);
  await page.getByText('Delete several bundles…').click();
  await page.getByRole('group', { name: 'bundles' }).getByLabel(/E2E Del Bundle Two/).check();
  await page.getByLabel('Yes, delete permanently').check();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete 1 selected' }).click();
  await expect(page.getByText(/E2E Del Bundle Two: not deleted, it is on 1 past order line/)).toBeVisible();
  expect(await q(`select 1 from bundles where slug = 'e2e-del-b2'`)).toHaveLength(1);
  await q(`delete from order_items where bundle_id = (select id from bundles where slug = 'e2e-del-b2')`);
  await q(`delete from orders where id = $1`, [o.id]);
});
