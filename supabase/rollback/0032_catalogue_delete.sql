drop function if exists public.admin_designs_delete(jsonb);
drop function if exists public.admin_collections_delete(jsonb);
drop function if exists public.admin_bundles_delete(jsonb);
delete from public.admin_function_permissions where fn in ('admin_designs_delete', 'admin_collections_delete', 'admin_bundles_delete');
