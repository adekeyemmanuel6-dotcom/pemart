-- Delete designs, collections and bundles (single or several at once), with safety rules. Additive and safe to re-run.
-- Each function returns { deleted, blocked: [{ name, reason }], detached? } so the admin can explain exactly what was and was not deleted.

-- A design can only be deleted when nothing uses it: no product carries it and no bundle slot lists it. (Hide it instead, or move/delete those first.)
create or replace function public.admin_designs_delete(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record; deleted int := 0; blocked jsonb := '[]'::jsonb; n int; b text;
begin
  perform public._require((p->>'actor')::uuid, array['admin']);
  for d in select id, name from public.designs where id in (select (jsonb_array_elements_text(p->'ids'))::uuid) loop
    select count(*) into n from public.products where design_id = d.id;
    if n > 0 then blocked := blocked || jsonb_build_object('name', d.name, 'reason', n || ' product' || case when n = 1 then '' else 's' end || ' still use' || case when n = 1 then 's' else '' end || ' it. Delete or change those products first, or hide the design.'); continue; end if;
    select string_agg(distinct bu.name, ', ') into b from public.bundle_slots s join public.bundles bu on bu.id = s.bundle_id where d.id = any(s.allowed_design_ids);
    if b is not null then blocked := blocked || jsonb_build_object('name', d.name, 'reason', 'it is offered in ' || b || '.'); continue; end if;
    delete from public.designs where id = d.id; deleted := deleted + 1;
  end loop;
  return jsonb_build_object('deleted', deleted, 'blocked', blocked);
end $$;

-- A collection can be deleted unless a bundle slot is restricted to it. Its products and designs are kept, just no longer in a collection.
create or replace function public.admin_collections_delete(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; deleted int := 0; blocked jsonb := '[]'::jsonb; b text; np int := 0; nd int := 0; x int;
begin
  perform public._require((p->>'actor')::uuid, array['admin']);
  for c in select id, name from public.collections where id in (select (jsonb_array_elements_text(p->'ids'))::uuid) loop
    select string_agg(distinct bu.name, ', ') into b from public.bundle_slots s join public.bundles bu on bu.id = s.bundle_id where s.allowed_collection_id = c.id;
    if b is not null then blocked := blocked || jsonb_build_object('name', c.name, 'reason', 'it is used by ' || b || '. Change that bundle first.'); continue; end if;
    select count(*) into x from public.products where collection_id = c.id; np := np + x;
    select count(*) into x from public.designs where collection_id = c.id; nd := nd + x;
    delete from public.collections where id = c.id; deleted := deleted + 1;
  end loop;
  return jsonb_build_object('deleted', deleted, 'blocked', blocked, 'detached', jsonb_build_object('products', np, 'designs', nd));
end $$;

-- A bundle can be deleted unless it is on a past order (then hide it instead, so the order keeps its link). Its slots go with it.
create or replace function public.admin_bundles_delete(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare bu record; deleted int := 0; blocked jsonb := '[]'::jsonb; n int;
begin
  perform public._require((p->>'actor')::uuid, array['admin']);
  for bu in select id, name from public.bundles where id in (select (jsonb_array_elements_text(p->'ids'))::uuid) loop
    select count(*) into n from public.order_items where bundle_id = bu.id;
    if n > 0 then blocked := blocked || jsonb_build_object('name', bu.name, 'reason', 'it is on ' || n || ' past order line' || case when n = 1 then '' else 's' end || '. Hide it instead (Visible off).'); continue; end if;
    delete from public.bundles where id = bu.id; deleted := deleted + 1;
  end loop;
  return jsonb_build_object('deleted', deleted, 'blocked', blocked);
end $$;

do $$ declare f text; begin
  foreach f in array array['admin_designs_delete', 'admin_collections_delete', 'admin_bundles_delete'] loop
    execute format('revoke all on function public.%I(jsonb) from public, anon, authenticated', f);
    execute format('grant execute on function public.%I(jsonb) to service_role', f);
  end loop;
  if to_regclass('public.admin_function_permissions') is not null then
    insert into public.admin_function_permissions (fn, permissions) values
      ('admin_designs_delete', array['catalogue']), ('admin_collections_delete', array['catalogue']), ('admin_bundles_delete', array['catalogue'])
    on conflict (fn) do update set permissions = excluded.permissions;
  end if;
end $$;
