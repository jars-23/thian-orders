-- =====================================================================
-- MARCHA ATRÁS de 20261209_maribel_lista_mora.sql
-- Deja los pedidos de Maribel como estaban, con los respaldos:
--   1. Anula las facturas nuevas que se hayan generado después del recálculo
--      (motivo «Marcha atrás recálculo lista Mora»).
--   2. Reactiva las facturas originales.
--   3. Devuelve unit_price, list_price y wholesale a sus valores anteriores.
-- Requiere las tablas backup_maribel_*_20261209.
-- =====================================================================
BEGIN;

DO $$
DECLARE v_admin uuid;
BEGIN
  SELECT ur.user_id INTO v_admin
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id AND r.code = 'admin'
   ORDER BY ur.created_at LIMIT 1;

  -- 1. Facturas nuevas de esos pedidos (no son las originales).
  UPDATE public.invoices v
     SET voided_at = now(), voided_by = v_admin,
         void_reason = 'Marcha atrás recálculo lista Mora'
   WHERE v.voided_at IS NULL
     AND v.order_id IN (SELECT id FROM public.backup_maribel_orders_20261209)
     AND v.id NOT IN (SELECT id FROM public.backup_maribel_invoices_20261209);

  -- 2. Facturas originales, activas otra vez.
  UPDATE public.invoices v
     SET voided_at = NULL, voided_by = NULL, void_reason = NULL
   WHERE v.id IN (SELECT id FROM public.backup_maribel_invoices_20261209)
     AND v.void_reason = 'Recálculo a lista Mora Factory';

  -- 3. Precios y marca de mayorista.
  PERFORM set_config('thian.order_edit', 'on', true);
  UPDATE public.order_items i
     SET unit_price = b.unit_price, list_price = b.list_price
    FROM public.backup_maribel_items_20261209 b
   WHERE b.id = i.id;
  UPDATE public.orders o
     SET wholesale = b.wholesale
    FROM public.backup_maribel_orders_20261209 b
   WHERE b.id = o.id;
END $$;

COMMIT;

-- Cuando ya no hagan falta (opcional):
-- DROP TABLE public.backup_maribel_items_20261209;
-- DROP TABLE public.backup_maribel_invoices_20261209;
-- DROP TABLE public.backup_maribel_orders_20261209;
