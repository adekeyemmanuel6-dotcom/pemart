-- A new word (design) needs its products before it can be priced. This creates them from the Designs screen:
-- Normal T-shirt, Premium T-shirt, Sweatshirt, Hoodie (every colour and size) and the frame, as DRAFTS with a price of ₦0.
-- Also lets the catalogue list say which design each product belongs to. Additive and safe to re-run.

create or replace function public.admin_design_make_products(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d public.designs; g record; pid uuid; colour text; sz text; fs jsonb;
  colours text[] := array(select jsonb_array_elements_text(p->'colours'));
  sizes   text[] := array(select jsonb_array_elements_text(p->'sizes'));
  made int := 0; vmade int := 0; existed int := 0; added int;
  care_garment text := 'Wash inside out in cold water. Do not bleach. Hang dry or tumble low. Iron inside out and never directly on the print.';
  ref text;
begin
  perform public._require((p->>'actor')::uuid, array['admin']);
  select * into d from public.designs where id = (p->>'design_id')::uuid;
  if not found then raise exception 'not_found'; end if;
  ref := coalesce(' (' || d.verse_reference || ')', '');

  if coalesce((p->>'garments')::boolean, true) then
    for g in select * from (values
        ('normal-tee',  'Normal T-shirt',  'tee',        'normal',  'A comfortable everyday T-shirt'),
        ('premium-tee', 'Premium T-shirt', 'tee',        'premium', 'A premium-quality T-shirt'),
        ('sweatshirt',  'Sweatshirt',      'sweatshirt', null,      'A cosy sweatshirt'),
        ('hoodie',      'Hoodie',          'hoodie',     null,      'A warm hoodie')) as t(suffix, label, ptype, quality, intro) loop
      pid := null;
      insert into public.products (slug, name, type, quality, design_id, collection_id, description, care, base_price_kobo, is_made_to_order, status, seo_description)
      values (d.slug || '-' || g.suffix, d.name || ' ' || g.label, g.ptype, g.quality, d.id, d.collection_id,
              g.intro || ' with the word "' || d.name || '"' || ref || '. Printed to order and delivered within 5 days.', care_garment, 0, true, 'draft',
              g.label || ' with the word "' || d.name || '"' || ref || '. Made to order in Nigeria.')
      on conflict (slug) do nothing returning id into pid;
      if pid is null then
        existed := existed + 1; select id into pid from public.products where slug = d.slug || '-' || g.suffix;
      else made := made + 1; end if;
      foreach colour in array colours loop
        foreach sz in array sizes loop
          insert into public.product_variants (product_id, sku, colour, size, stock_qty)
          values (pid, upper('WORD-' || d.slug || '-' || g.suffix || '-' || replace(colour, ' ', '') || '-' || sz), colour, sz, null) on conflict (sku) do nothing;
          get diagnostics added = row_count; vmade := vmade + added;
        end loop;
      end loop;
    end loop;
  end if;

  if coalesce((p->>'frame')::boolean, false) then
    pid := null;
    insert into public.products (slug, name, type, design_id, collection_id, description, care, base_price_kobo, is_made_to_order, status, seo_description)
    values (d.slug || '-frame', d.name || ' Frame', 'frame', d.id, d.collection_id,
            'The word "' || d.name || '"' || ref || ' as a framed Scripture print. Printed to order and ready to hang.',
            'Dust with a dry cloth. Keep out of direct sunlight and damp.', 0, true, 'draft', 'Framed Scripture print: "' || d.name || '"' || ref || '. Made to order in Nigeria.')
    on conflict (slug) do nothing returning id into pid;
    if pid is null then existed := existed + 1; select id into pid from public.products where slug = d.slug || '-frame'; else made := made + 1; end if;
    for fs in select * from jsonb_array_elements(coalesce(p->'frame_sizes', '[]'::jsonb)) loop
      insert into public.product_variants (product_id, sku, size, stock_qty)
      values (pid, 'WORD-' || upper(d.slug) || '-FRAME-' || upper(fs->>'code'), fs->>'label', null) on conflict (sku) do nothing;
      get diagnostics added = row_count; vmade := vmade + added;
    end loop;
  end if;
  return jsonb_build_object('products', made, 'variants', vmade, 'existing', existed);
end $$;
revoke all on function public.admin_design_make_products(jsonb) from public, anon, authenticated;
grant execute on function public.admin_design_make_products(jsonb) to service_role;

-- The catalogue list now says which design each product belongs to (0021 version plus design_id).
create or replace function public.admin_catalogue_list(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._require((p->>'actor')::uuid, array['admin']);
  return jsonb_build_object(
    'collections', (select coalesce(jsonb_agg(to_jsonb(c) - 'search' order by c.sort_order), '[]') from public.collections c),
    'designs', (select coalesce(jsonb_agg(to_jsonb(d) order by d.name), '[]') from public.designs d),
    'products', (select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'slug', pr.slug, 'name', pr.name, 'type', pr.type, 'is_active', pr.is_active, 'status', pr.status, 'base_price_kobo', pr.base_price_kobo, 'design_id', pr.design_id,
        'variants', (select count(*) from public.product_variants v where v.product_id = pr.id), 'images', (select count(*) from public.product_images i where i.product_id = pr.id)) order by pr.name), '[]') from public.products pr),
    'bundles', (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('slots', (select count(*) from public.bundle_slots s where s.bundle_id = b.id)) order by b.sort_order), '[]') from public.bundles b));
end $$;

do $$ begin
  if to_regclass('public.admin_function_permissions') is not null then
    insert into public.admin_function_permissions (fn, permissions) values ('admin_design_make_products', array['catalogue'])
    on conflict (fn) do update set permissions = excluded.permissions;
  end if;
end $$;
