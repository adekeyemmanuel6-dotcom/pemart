import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/admin/action-form';
import { ProductBulk } from '@/components/admin/product-bulk';
import { DeleteMany, DeleteOne } from '@/components/admin/delete-many';
import { deleteBundlesAction, deleteCollectionsAction, deleteDesignsAction } from '@/lib/admin/actions-catalogue';
import { makeAllDesignProductsAction, makeDesignProductsAction } from '@/lib/admin/actions-admin';
import { Card, DataTable, PageTitle, inputCls, labelCls } from '@/components/admin/ui';
import { adm, requirePerm } from '@/lib/admin/db';
import { saveCollectionAction, saveDesignAction, saveProductAction } from '@/lib/admin/actions-admin';
import { formatNaira } from '@/lib/money';

export const metadata: Metadata = { title: 'Catalogue' };
type Cat = {
  collections: { id: string; slug: string; name: string; intro: string | null; hero_image: string | null; sort_order: number; is_active: boolean; is_seasonal: boolean }[];
  designs: { id: string; slug: string; name: string; story_or_verse: string | null; verse_reference: string | null; collection_id: string | null; artwork_front: string | null; artwork_back: string | null; preview_image: string | null; is_customisable: boolean; customisable_fields: string[]; is_active: boolean }[];
  products: { id: string; slug: string; name: string; type: string; design_id?: string | null; is_active: boolean; status?: 'draft' | 'active' | 'archived'; base_price_kobo: number; variants: number; images: number }[];
  bundles: { id: string; slug: string; name: string; kind: string; price_kobo: number; is_active: boolean; slots: number; available_until: string | null }[];
};
const TABS = ['products', 'bundles', 'designs', 'collections'] as const;
type Status = 'draft' | 'active' | 'archived';
/** Before migration 0021 there is no status column: derive it from visibility. */
const statusOf = (p: { status?: Status; is_active: boolean }): Status => p.status ?? (p.is_active ? 'active' : 'draft');
const TYPES = ['tee', 'sweatshirt', 'hoodie', 'frame', 'perfume', 'jewellery', 'bracelet', 'glasses', 'fun', 'gift_card'];

export default async function CataloguePage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; status?: string }> }) {
  const me = await requirePerm('catalogue', '/admin/catalogue');
  const sp = await searchParams; const tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? sp.tab! : 'products';
  const cat = await adm<Cat>('admin_catalogue_list', me);
  const q = (sp.q ?? '').toLowerCase();
  // Which products belong to which design. Older databases do not send design_id, so fall back to the product's web address (it starts with the design's).
  const byDesign = new Map<string, number>();
  const knowsDesign = cat.products.some((p) => p.design_id !== undefined);
  for (const d of cat.designs) byDesign.set(d.id, cat.products.filter((p) => (knowsDesign ? p.design_id === d.id : p.slug.startsWith(`${d.slug}-`))).length);
  const bareDesigns = cat.designs.filter((d) => (byDesign.get(d.id) ?? 0) === 0);
  const collOpts = cat.collections.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>));
  return (
    <>
      <PageTitle title="Catalogue" sub="Designs, products, bundles and collections. Changes appear on the store within minutes."
        actions={<div className="flex flex-wrap gap-2"><Link href="/admin/catalogue/import" className="inline-flex min-h-11 items-center rounded-btn border border-line px-4 text-sm font-semibold">Import CSV</Link><a href="/admin/catalogue/export" className="inline-flex min-h-11 items-center rounded-btn border border-line px-4 text-sm font-semibold">Export CSV</a></div>} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Catalogue sections">{TABS.map((t) => (<Link key={t} href={`?tab=${t}`} aria-current={tab === t ? 'page' : undefined} className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${tab === t ? 'bg-ink text-paper' : 'border border-line'}`}>{t[0]!.toUpperCase() + t.slice(1)}</Link>))}</nav>

      {tab === 'products' && (<>
        <form method="get" className="mb-3 flex gap-2"><input type="hidden" name="tab" value="products" /><label htmlFor="pq" className="sr-only">Search products</label><input id="pq" name="q" defaultValue={sp.q} placeholder="Search products" className={inputCls} /><button className="min-h-11 rounded-btn bg-ink px-5 text-sm font-semibold text-paper">Search</button></form>
        <nav className="mb-3 flex flex-wrap gap-2 text-sm" aria-label="Filter by status">
          {([['', 'All'], ['active', 'Active'], ['draft', 'Draft'], ['archived', 'Archived']] as const).map(([v, l]) => (
            <Link key={v} href={`?tab=products${v ? `&status=${v}` : ''}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ''}`} aria-current={(sp.status ?? '') === v ? 'page' : undefined}
              className={`inline-flex min-h-9 items-center rounded-full px-3 ${(sp.status ?? '') === v ? 'bg-ink text-paper' : 'border border-line'}`}>
              {l} <span className="ml-1 opacity-70">{cat.products.filter((p) => !v || statusOf(p) === v).length}</span>
            </Link>
          ))}
        </nav>
        {bareDesigns.length > 0 && (
          <section className="mb-4 rounded-lg border-2 border-ink bg-sand/50 p-4" aria-label="Designs without products">
            <h2 className="display text-2xl">{bareDesigns.length} design{bareDesigns.length === 1 ? ' has' : 's have'} no products yet</h2>
            <p className="mt-1 text-sm text-muted">A design needs products before you can set a price or add pictures. These are not in the list below yet: {bareDesigns.slice(0, 8).map((d) => d.name).join(', ')}{bareDesigns.length > 8 ? ` and ${bareDesigns.length - 8} more` : ''}.</p>
            <ActionForm action={makeAllDesignProductsAction} submitLabel={`Create products for ${bareDesigns.length === 1 ? 'this design' : 'all of them'}`} pendingLabel="Creating…" className="mt-2">
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="frame" className="size-5 accent-ink" />Also a framed print for each</label>
              <p className="text-xs text-muted">Creates a Normal T-shirt, Premium T-shirt, Sweatshirt and Hoodie for each, in every colour and size, as drafts with no price. They then appear in this list (filter: Draft).</p>
            </ActionForm>
          </section>)}
        <ProductBulk key={`${sp.status ?? ''}|${sp.q ?? ''}`} rows={cat.products.filter((p) => (!q || p.name.toLowerCase().includes(q) || p.slug.includes(q)) && (!sp.status || statusOf(p) === sp.status)).map((p) => ({ id: p.id, name: p.name, slug: p.slug, type: p.type, price: formatNaira(p.base_price_kobo), variants: p.variants, images: p.images, status: statusOf(p) }))} />
        <Card title="New product" className="mt-5"><ActionForm action={saveProductAction} submitLabel="Create product" pendingLabel="Creating…" resetOnSuccess>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><label className={labelCls} htmlFor="np-name">Name</label><input id="np-name" name="name" required className={inputCls} /></div>
            <div><label className={labelCls} htmlFor="np-slug">Slug (web address)</label><input id="np-slug" name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="my-new-tee" className={inputCls} /></div>
            <div><label className={labelCls} htmlFor="np-type">Type</label><select id="np-type" name="type" className={inputCls}>{TYPES.map((t) => (<option key={t}>{t}</option>))}</select></div>
            <div><label className={labelCls} htmlFor="np-price">Price (₦)</label><input id="np-price" name="price" inputMode="decimal" required placeholder="22000" className={inputCls} /></div>
          </div><div className="mt-3 max-w-xs"><label className={labelCls} htmlFor="np-status">Status</label><select id="np-status" name="status" defaultValue="draft" className={inputCls}><option value="draft">Draft (hidden until ready)</option><option value="active">Active (on the store)</option></select></div><label className="mt-2 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="is_made_to_order" defaultChecked className="size-5 accent-ink" />Made to order (no stock count)</label>
        </ActionForm></Card></>)}

      {tab === 'bundles' && (<>
        <DataTable caption="Bundles" head={['Bundle', 'Kind', 'Price', 'Items', 'Available until', 'Status']}>
          {cat.bundles.map((b) => (<tr key={b.id}><td className="px-3 py-2.5"><Link href={`/admin/catalogue/bundles/${b.id}`} className="font-semibold underline underline-offset-4">{b.name}</Link></td><td className="px-3 py-2.5">{b.kind}</td><td className="px-3 py-2.5">{formatNaira(b.price_kobo)}</td><td className="px-3 py-2.5">{b.slots}</td><td className="px-3 py-2.5">{b.available_until ? new Date(b.available_until).toLocaleDateString('en-NG') : '—'}</td><td className="px-3 py-2.5">{b.is_active ? 'Live' : 'Hidden'}</td></tr>))}
        </DataTable>
        <Link href="/admin/catalogue/bundles/new" className="mt-4 inline-flex min-h-11 items-center rounded-btn bg-ink px-5 text-sm font-semibold text-paper">New bundle</Link>
        <DeleteMany action={deleteBundlesAction} noun="bundle" items={cat.bundles.map((b) => ({ id: b.id, name: b.name, hint: b.kind }))} /></>)}

      {tab === 'designs' && (<div className="space-y-2">
        {cat.designs.map((d) => (<details key={d.id} className="rounded-lg border border-line bg-sand/30 p-3"><summary className="min-h-11 cursor-pointer font-semibold">{d.name} <span className="text-sm font-normal text-muted">· {d.slug}{d.is_active ? '' : ' · hidden'}</span>{(byDesign.get(d.id) ?? 0) === 0 ? <span className="ml-2 rounded-full bg-ember px-2 py-0.5 text-xs font-semibold text-[#141414]">No products yet</span> : <span className="ml-2 text-sm font-normal text-muted">· {byDesign.get(d.id)} product{byDesign.get(d.id) === 1 ? '' : 's'}</span>}</summary><DesignForm d={d} collOpts={collOpts} /><DeleteOne action={deleteDesignsAction} id={d.id} noun="design" name={d.name} /></details>))}
        <details className="rounded-lg border-2 border-ink p-3"><summary className="min-h-11 cursor-pointer font-semibold">+ New design</summary><DesignForm collOpts={collOpts} /></details>
        <DeleteMany action={deleteDesignsAction} noun="design" items={cat.designs.map((d) => ({ id: d.id, name: d.name, hint: d.slug }))} /></div>)}

      {tab === 'collections' && (<div className="space-y-2">
        {cat.collections.map((c) => (<details key={c.id} className="rounded-lg border border-line bg-sand/30 p-3"><summary className="min-h-11 cursor-pointer font-semibold">{c.name} <span className="text-sm font-normal text-muted">· {c.slug}{c.is_active ? '' : ' · hidden'}</span></summary><CollectionForm c={c} /><DeleteOne action={deleteCollectionsAction} id={c.id} noun="collection" name={c.name} /></details>))}
        <details className="rounded-lg border-2 border-ink p-3"><summary className="min-h-11 cursor-pointer font-semibold">+ New collection</summary><CollectionForm /></details>
        <DeleteMany action={deleteCollectionsAction} noun="collection" items={cat.collections.map((c) => ({ id: c.id, name: c.name, hint: c.slug }))} /></div>)}
    </>
  );
}

function CollectionForm({ c }: { c?: Cat['collections'][number] }) {
  const fid = `c-${c?.id ?? 'new'}`;
  return (<ActionForm action={saveCollectionAction} submitLabel="Save collection" className="mt-3">{c && <input type="hidden" name="id" value={c.id} />}
    <div className="grid gap-3 sm:grid-cols-2"><div><label className={labelCls} htmlFor={`${fid}-name`}>Name</label><input id={`${fid}-name`} name="name" defaultValue={c?.name} required className={inputCls} /></div><div><label className={labelCls} htmlFor={`${fid}-slug`}>Slug</label><input id={`${fid}-slug`} name="slug" defaultValue={c?.slug} required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputCls} /></div>
      <div className="sm:col-span-2"><label className={labelCls} htmlFor={`${fid}-intro`}>Intro (shown at the top of the page)</label><textarea id={`${fid}-intro`} name="intro" defaultValue={c?.intro ?? ''} rows={2} className={`${inputCls} py-2`} /></div>
      <div><label className={labelCls} htmlFor={`${fid}-hero_image`}>Hero image URL</label><input id={`${fid}-hero_image`} name="hero_image" defaultValue={c?.hero_image ?? ''} className={inputCls} /></div><div><label className={labelCls} htmlFor={`${fid}-sort_order`}>Sort order</label><input id={`${fid}-sort_order`} name="sort_order" type="number" defaultValue={c?.sort_order ?? 0} className={inputCls} /></div></div>
    <div className="mt-2 flex gap-5 text-sm"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={c?.is_active ?? true} className="size-5 accent-ink" />Visible</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="is_seasonal" defaultChecked={c?.is_seasonal} className="size-5 accent-ink" />Seasonal</label></div></ActionForm>);
}
function DesignForm({ d, collOpts }: { d?: Cat['designs'][number]; collOpts: React.ReactNode }) {
  const fid = `d-${d?.id ?? 'new'}`;
  return (<><ActionForm action={saveDesignAction} submitLabel="Save design" className="mt-3">{d && <input type="hidden" name="id" value={d.id} />}
    <div className="grid gap-3 sm:grid-cols-2"><div><label className={labelCls} htmlFor={`${fid}-name`}>Name</label><input id={`${fid}-name`} name="name" defaultValue={d?.name} required className={inputCls} /></div><div><label className={labelCls} htmlFor={`${fid}-slug`}>Slug</label><input id={`${fid}-slug`} name="slug" defaultValue={d?.slug} required pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputCls} /></div>
      <div><label className={labelCls} htmlFor={`${fid}-collection_id`}>Collection</label><select id={`${fid}-collection_id`} name="collection_id" defaultValue={d?.collection_id ?? ''} className={inputCls}><option value="">None</option>{collOpts}</select></div><div><label className={labelCls} htmlFor={`${fid}-verse_reference`}>Verse reference</label><input id={`${fid}-verse_reference`} name="verse_reference" defaultValue={d?.verse_reference ?? ''} className={inputCls} /></div>
      <div className="sm:col-span-2"><label className={labelCls} htmlFor={`${fid}-story_or_verse`}>Story or verse (KJV wording for scripture)</label><textarea id={`${fid}-story_or_verse`} name="story_or_verse" defaultValue={d?.story_or_verse ?? ''} rows={2} className={`${inputCls} py-2`} /></div>
      <div><label className={labelCls} htmlFor={`${fid}-artwork_back`}>Back artwork (URL)</label><input id={`${fid}-artwork_back`} name="artwork_back" defaultValue={d?.artwork_back ?? ''} className={inputCls} /></div><div><label className={labelCls} htmlFor={`${fid}-artwork_front`}>Front artwork (URL)</label><input id={`${fid}-artwork_front`} name="artwork_front" defaultValue={d?.artwork_front ?? ''} className={inputCls} /></div>
      <div><label className={labelCls} htmlFor={`${fid}-preview_image`}>Preview image (URL)</label><input id={`${fid}-preview_image`} name="preview_image" defaultValue={d?.preview_image ?? ''} className={inputCls} /></div><div><label className={labelCls} htmlFor={`${fid}-customisable_fields`}>Personalise fields (name, date, verse)</label><input id={`${fid}-customisable_fields`} name="customisable_fields" defaultValue={(d?.customisable_fields ?? []).join(', ')} className={inputCls} /></div></div>
    <div className="mt-2 flex gap-5 text-sm"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="is_customisable" defaultChecked={d?.is_customisable} className="size-5 accent-ink" />Can be personalised</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={d?.is_active ?? true} className="size-5 accent-ink" />Visible</label></div>{!d && (<div className="mt-3 rounded-md border border-line bg-paper p-3 text-sm"><label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" name="make_products" defaultChecked className="size-5 accent-ink" />Also create its products so I can set the prices</label><p className="ml-7 text-muted">Normal T-shirt, Premium T-shirt, Sweatshirt and Hoodie, each in every colour and size, as drafts with no price.</p>
      <label className="ml-7 flex min-h-11 items-center gap-2"><input type="checkbox" name="make_frame" className="size-5 accent-ink" />Also a framed print</label></div>)}</ActionForm>
  {d && (<div className="mt-4 rounded-md border border-line bg-paper p-3"><p className="font-semibold">Products for this word</p><p className="mb-2 text-sm text-muted">Creates what is missing (nothing is duplicated or overwritten), as drafts with no price. Then set the prices under Products, filter Draft.</p>
    <ActionForm action={makeDesignProductsAction} submitLabel="Create the garments and frame" pendingLabel="Creating…" variant="secondary"><input type="hidden" name="design_id" value={d.id} />
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="garments" defaultChecked className="size-5 accent-ink" />Normal T-shirt, Premium T-shirt, Sweatshirt, Hoodie</label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="frame" defaultChecked className="size-5 accent-ink" />Framed print</label></ActionForm></div>)}</>);
}
