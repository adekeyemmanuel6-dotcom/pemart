import 'server-only';
import { FRAME_SIZES_DEFAULT, GARMENT_COLOURS_DEFAULT, GARMENT_SIZES_DEFAULT } from '@/lib/catalogue/garment-defaults';
import type { Profile } from '@/lib/auth';
import { adm, isMissingFunction } from './db';

export type DesignLite = { id: string; slug: string; name: string; verse_reference: string | null; collection_id: string | null };
export type MadeResult = { products: number; variants: number; existing: number };
const CARE_GARMENT = 'Wash inside out in cold water. Do not bleach. Hang dry or tumble low. Iron inside out and never directly on the print.';
const CARE_FRAME = 'Dust with a dry cloth. Keep out of direct sunlight and damp.';
const GARMENTS = [
  { suffix: 'normal-tee', label: 'Normal T-shirt', type: 'tee', quality: 'normal', intro: 'A comfortable everyday T-shirt' },
  { suffix: 'premium-tee', label: 'Premium T-shirt', type: 'tee', quality: 'premium', intro: 'A premium-quality T-shirt' },
  { suffix: 'sweatshirt', label: 'Sweatshirt', type: 'sweatshirt', quality: null, intro: 'A cosy sweatshirt' },
  { suffix: 'hoodie', label: 'Hoodie', type: 'hoodie', quality: null, intro: 'A warm hoodie' },
] as const;

/**
 * Creates a word's garments (and frame) as draft products with no price, with every colour and size.
 * Uses the database function from migration 0033; on a database that does not have it yet, builds the same products with the
 * functions every installation already has, so the Designs screen works either way. Never duplicates or overwrites anything.
 */
export async function createDesignProducts(me: Profile, design: DesignLite, opts: { garments: boolean; frame: boolean }, existingSlugs: Set<string>): Promise<MadeResult> {
  try {
    return await adm<MadeResult>('admin_design_make_products', me, {
      design_id: design.id, garments: opts.garments, frame: opts.frame, colours: GARMENT_COLOURS_DEFAULT, sizes: GARMENT_SIZES_DEFAULT, frame_sizes: FRAME_SIZES_DEFAULT,
    });
  } catch (e) {
    if (!isMissingFunction(e)) throw e;
  }
  const ref = design.verse_reference ? ` (${design.verse_reference})` : '';
  const out: MadeResult = { products: 0, variants: 0, existing: 0 };
  const make = async (slug: string, row: Record<string, unknown>, colours: readonly string[], sizes: readonly string[]) => {
    if (existingSlugs.has(slug)) { out.existing++; return; }
    const saved = await adm<{ id: string }>('admin_save', me, { table: 'products', row: { slug, design_id: design.id, collection_id: design.collection_id, base_price_kobo: 0, is_made_to_order: true, status: 'draft', is_active: false, ...row } });
    const v = await adm<{ created?: number; count?: number }>('admin_variants_generate', me, { product_id: saved.id, colours, sizes, options: [] });
    out.products++; out.variants += v?.created ?? v?.count ?? colours.length * sizes.length;
    existingSlugs.add(slug);
  };
  if (opts.garments) {
    for (const g of GARMENTS) {
      await make(`${design.slug}-${g.suffix}`, {
        name: `${design.name} ${g.label}`, type: g.type, quality: g.quality, care: CARE_GARMENT,
        description: `${g.intro} with the word "${design.name}"${ref}. Printed to order and delivered within 5 days.`,
        seo_description: `${g.label} with the word "${design.name}"${ref}. Made to order in Nigeria.`,
      }, GARMENT_COLOURS_DEFAULT, GARMENT_SIZES_DEFAULT);
    }
  }
  if (opts.frame) {
    await make(`${design.slug}-frame`, {
      name: `${design.name} Frame`, type: 'frame', care: CARE_FRAME,
      description: `The word "${design.name}"${ref} as a framed Scripture print. Printed to order and ready to hang.`,
      seo_description: `Framed Scripture print: "${design.name}"${ref}. Made to order in Nigeria.`,
    }, [], FRAME_SIZES_DEFAULT.map((f) => f.label));
  }
  return out;
}
