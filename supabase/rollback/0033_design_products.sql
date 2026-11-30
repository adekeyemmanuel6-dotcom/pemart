drop function if exists public.admin_design_make_products(jsonb);
delete from public.admin_function_permissions where fn = 'admin_design_make_products';
-- (admin_catalogue_list keeps the extra design_id field; re-run 0021 to restore the earlier definition.)
