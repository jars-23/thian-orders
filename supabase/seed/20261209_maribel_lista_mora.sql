-- =====================================================================
-- 20261209 · Pedidos de Maribel Mora a precio de su lista (Mora Factory)
-- Orden expresa del usuario: «aplícale el precio mayorista a todas las
-- ventas de Maribel, tacha el precio real» y «anular y refacturar».
--
-- Qué hace (una sola transacción):
--   1. Respaldo de las líneas y las facturas de sus pedidos.
--   2. Se detiene si no encuentra exactamente 1 perfil «Maribel Mora» con
--      lista asignada, si algún pedido tiene abonos o si no son 11 pedidos.
--   3. Anula las facturas activas de esos pedidos
--      (motivo «Recálculo a lista Mora Factory»).
--   4. Recalcula TODAS sus líneas (también las finalizadas) con
--      line_price(): unit_price = precio de la lista y list_price = precio
--      general (el que se ve tachado). Los productos que no están en su
--      lista quedan con el precio que les da line_price (sin tachado).
--   5. Actualiza orders.wholesale.
-- Después: Facturación → generar de nuevo la factura de cada pedido.
--
-- ANTES DE EJECUTAR: corre la VISTA PREVIA (bloque 0) y revísala.
-- MARCHA ATRÁS: 20261209_maribel_lista_mora_rollback.sql
-- =====================================================================

-- ---------- 0. VISTA PREVIA (solo lectura; ejecútala sola primero) ----------
-- WITH m AS (
--   SELECT p.id FROM public.profiles p
--    JOIN public.seller_price_lists s ON s.seller_id = p.id
--   WHERE p.full_name = 'Maribel Mora'
-- ), q AS (
--   SELECT o.id AS order_id, o.order_number, i.product_id, sum(i.quantity)::integer AS units
--     FROM public.orders o JOIN public.order_items i ON i.order_id = o.id
--    WHERE o.seller_id = (SELECT id FROM m) AND o.cancelled_at IS NULL
--    GROUP BY o.id, o.order_number, i.product_id
-- )
-- SELECT q.order_number, pr.name, i.quantity,
--        i.unit_price AS precio_actual, lp.unit_price AS precio_nuevo,
--        lp.list_price AS tachado,
--        (lp.unit_price - i.unit_price) * i.quantity AS diferencia
--   FROM q
--   JOIN public.order_items i ON i.order_id = q.order_id AND i.product_id = q.product_id
--   JOIN public.products pr ON pr.id = q.product_id
--   CROSS JOIN LATERAL public.line_price((SELECT id FROM m), q.product_id, q.units) AS lp
--  ORDER BY q.order_number, pr.name;
-- (Total actual vs. nuevo: suma las columnas precio × cantidad.)

BEGIN;

-- ---------- 1. Respaldo ----------
CREATE TABLE IF NOT EXISTS public.backup_maribel_items_20261209 AS
  SELECT i.* FROM public.order_items i
    JOIN public.orders o ON o.id = i.order_id
    JOIN public.profiles p ON p.id = o.seller_id
   WHERE p.full_name = 'Maribel Mora' AND o.cancelled_at IS NULL;
CREATE TABLE IF NOT EXISTS public.backup_maribel_invoices_20261209 AS
  SELECT v.* FROM public.invoices v
    JOIN public.orders o ON o.id = v.order_id
    JOIN public.profiles p ON p.id = o.seller_id
   WHERE p.full_name = 'Maribel Mora' AND v.voided_at IS NULL;
CREATE TABLE IF NOT EXISTS public.backup_maribel_orders_20261209 AS
  SELECT o.* FROM public.orders o
    JOIN public.profiles p ON p.id = o.seller_id
   WHERE p.full_name = 'Maribel Mora' AND o.cancelled_at IS NULL;
ALTER TABLE public.backup_maribel_items_20261209    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_maribel_invoices_20261209 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_maribel_orders_20261209   ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.backup_maribel_items_20261209    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.backup_maribel_invoices_20261209 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.backup_maribel_orders_20261209   FROM PUBLIC, anon, authenticated;

-- ---------- 2-5. Recalcular ----------
DO $$
DECLARE
  v_seller uuid;
  v_admin  uuid;
  v_orders integer;
  v_paid   integer;
  v_void   integer;
  v_lines  integer;
BEGIN
  SELECT p.id INTO STRICT v_seller
    FROM public.profiles p
    JOIN public.seller_price_lists s ON s.seller_id = p.id
    JOIN public.price_lists l ON l.id = s.price_list_id AND l.active
   WHERE p.full_name = 'Maribel Mora';
  -- (INTO STRICT falla si hay 0 o más de 1: no se cambia nada.)

  SELECT count(*), count(*) FILTER (
           WHERE coalesce(o.amount_paid, 0) > 0
              OR EXISTS (SELECT 1 FROM public.order_payments op WHERE op.order_id = o.id))
    INTO v_orders, v_paid
    FROM public.orders o
   WHERE o.seller_id = v_seller AND o.cancelled_at IS NULL;
  IF v_orders <> 11 THEN
    RAISE EXCEPTION 'Se esperaban 11 pedidos de Maribel y hay %: revisar antes de seguir', v_orders;
  END IF;
  IF v_paid > 0 THEN
    RAISE EXCEPTION '% pedidos de Maribel tienen abonos: no se recalculan', v_paid;
  END IF;

  -- Administrador más antiguo (en el SQL Editor auth.uid() es nulo).
  SELECT ur.user_id INTO v_admin
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id AND r.code = 'admin'
   ORDER BY ur.created_at LIMIT 1;

  UPDATE public.invoices v
     SET voided_at = now(), voided_by = v_admin,
         void_reason = 'Recálculo a lista Mora Factory'
    FROM public.orders o
   WHERE o.id = v.order_id AND o.seller_id = v_seller
     AND o.cancelled_at IS NULL AND v.voided_at IS NULL;
  GET DIAGNOSTICS v_void = ROW_COUNT;

  PERFORM set_config('thian.order_edit', 'on', true);  -- solo esta transacción
  UPDATE public.order_items i
     SET unit_price = lp.unit_price, list_price = lp.list_price
    FROM (SELECT ii.order_id, ii.product_id, sum(ii.quantity)::integer AS units
            FROM public.order_items ii
            JOIN public.orders o ON o.id = ii.order_id
           WHERE o.seller_id = v_seller AND o.cancelled_at IS NULL
           GROUP BY ii.order_id, ii.product_id) AS q,
         LATERAL public.line_price(v_seller, q.product_id, q.units) AS lp
   WHERE i.order_id = q.order_id AND i.product_id = q.product_id;
  GET DIAGNOSTICS v_lines = ROW_COUNT;

  UPDATE public.orders o
     SET wholesale = EXISTS (SELECT 1 FROM public.order_items i
                              WHERE i.order_id = o.id AND i.list_price IS NOT NULL)
                  OR EXISTS (SELECT 1 FROM public.order_items i
                              WHERE i.order_id = o.id
                              GROUP BY i.product_id HAVING sum(i.quantity) >= 12)
   WHERE o.seller_id = v_seller AND o.cancelled_at IS NULL;

  RAISE NOTICE 'Pedidos: %, facturas anuladas: %, líneas recalculadas: %', v_orders, v_void, v_lines;
END $$;

COMMIT;

-- ---------- Verificación (solo lectura) ----------
-- Total por pedido, antes y después:
-- SELECT o.order_number,
--        (SELECT sum(b.unit_price * b.quantity) FROM public.backup_maribel_items_20261209 b WHERE b.order_id = o.id) AS antes,
--        (SELECT sum(i.unit_price * i.quantity) FROM public.order_items i WHERE i.order_id = o.id) AS despues
--   FROM public.backup_maribel_orders_20261209 o ORDER BY o.order_number;
-- Facturas anuladas por este recálculo (deben ser 11):
-- SELECT count(*) FROM public.invoices WHERE void_reason = 'Recálculo a lista Mora Factory';
