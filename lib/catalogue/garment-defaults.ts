/** The colours, sizes and frame sizes used when products are created for a new word. Keep in step with supabase/migrations/0030_word_catalogue.sql. */
export const GARMENT_COLOURS_DEFAULT = ['Black', 'White', 'Royal Blue', 'Army Green', 'Yellow', 'Navy Blue', 'Pink', 'Brown'] as const;
export const GARMENT_SIZES_DEFAULT = ['S', 'M', 'L', 'XL', 'XXL'] as const;
export const FRAME_SIZES_DEFAULT = [{ code: '12X16', label: '12 × 16 inches' }, { code: '16X20', label: '16 × 20 inches' }] as const;
