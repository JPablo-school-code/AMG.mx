CREATE TABLE IF NOT EXISTS public.productos (
  id text PRIMARY KEY,
  nombre text NOT NULL,
  descripcion text NOT NULL DEFAULT '',
  precio numeric(10, 2) NOT NULL CHECK (precio > 0),
  categoria text NOT NULL,
  genero text NOT NULL CHECK (genero IN ('mujer', 'hombre')),
  color text NOT NULL DEFAULT 'Color único',
  materiales text NOT NULL DEFAULT '',
  imagen_url text NOT NULL DEFAULT '',
  stock integer NOT NULL DEFAULT 10
    CONSTRAINT amg_productos_stock_nonnegative CHECK (stock >= 0),
  es_a_medida boolean NOT NULL DEFAULT false,
  liquidacion_final boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE
  product_reference record;
BEGIN
  FOR product_reference IN
    SELECT conrelid::regclass AS table_name, conname
    FROM pg_constraint
    WHERE contype = 'f'
      AND confrelid = 'public.productos'::regclass
      AND conrelid IN (
        to_regclass('public.carrito'),
        to_regclass('public.favoritos')
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE %s DROP CONSTRAINT %I',
      product_reference.table_name,
      product_reference.conname
    );
  END LOOP;
END;
$$;

ALTER TABLE public.productos ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.productos ALTER COLUMN id TYPE text USING id::text;
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT 'Color único';
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS materiales text NOT NULL DEFAULT '';
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS imagen_url text NOT NULL DEFAULT '';
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS stock integer NOT NULL DEFAULT 10;
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS es_a_medida boolean NOT NULL DEFAULT false;
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS liquidacion_final boolean NOT NULL DEFAULT false;
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
UPDATE public.productos SET stock = 10 WHERE stock IS NULL;
UPDATE public.productos SET es_a_medida = false WHERE es_a_medida IS NULL;
UPDATE public.productos SET liquidacion_final = false WHERE liquidacion_final IS NULL;
ALTER TABLE public.productos ALTER COLUMN stock SET DEFAULT 10;
ALTER TABLE public.productos ALTER COLUMN stock SET NOT NULL;
ALTER TABLE public.productos ALTER COLUMN es_a_medida SET DEFAULT false;
ALTER TABLE public.productos ALTER COLUMN es_a_medida SET NOT NULL;
ALTER TABLE public.productos ALTER COLUMN liquidacion_final SET DEFAULT false;
ALTER TABLE public.productos ALTER COLUMN liquidacion_final SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.productos'::regclass
      AND conname = 'amg_productos_stock_nonnegative'
  ) THEN
    ALTER TABLE public.productos
      ADD CONSTRAINT amg_productos_stock_nonnegative CHECK (stock >= 0);
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.carrito (
  usuario_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  producto_id text NOT NULL,
  talla_seleccionada text NOT NULL CHECK (talla_seleccionada IN ('S', 'M', 'L', 'XL')),
  cantidad integer NOT NULL CHECK (cantidad > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, producto_id, talla_seleccionada),
  CONSTRAINT amg_carrito_producto_fk
    FOREIGN KEY (producto_id) REFERENCES public.productos (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.favoritos (
  usuario_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  producto_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, producto_id),
  CONSTRAINT amg_favoritos_producto_fk
    FOREIGN KEY (producto_id) REFERENCES public.productos (id) ON DELETE CASCADE
);

ALTER TABLE public.carrito ALTER COLUMN producto_id TYPE text USING producto_id::text;
ALTER TABLE public.favoritos ALTER COLUMN producto_id TYPE text USING producto_id::text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.carrito'::regclass
      AND conname = 'amg_carrito_producto_fk'
  ) THEN
    ALTER TABLE public.carrito
      ADD CONSTRAINT amg_carrito_producto_fk
      FOREIGN KEY (producto_id) REFERENCES public.productos (id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.favoritos'::regclass
      AND conname = 'amg_favoritos_producto_fk'
  ) THEN
    ALTER TABLE public.favoritos
      ADD CONSTRAINT amg_favoritos_producto_fk
      FOREIGN KEY (producto_id) REFERENCES public.productos (id) ON DELETE CASCADE;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS amg_carrito_user_product_size_key
  ON public.carrito (usuario_id, producto_id, talla_seleccionada);
CREATE UNIQUE INDEX IF NOT EXISTS amg_favoritos_user_product_key
  ON public.favoritos (usuario_id, producto_id);

CREATE TABLE IF NOT EXISTS public.medidas_usuario (
  usuario_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  altura_cm integer NOT NULL CHECK (altura_cm BETWEEN 145 AND 200),
  pecho_cm integer NOT NULL CHECK (pecho_cm BETWEEN 75 AND 125),
  cintura_cm integer NOT NULL CHECK (cintura_cm BETWEEN 60 AND 115),
  cadera_cm integer NOT NULL CHECK (cadera_cm BETWEEN 75 AND 130),
  silueta text NOT NULL CHECK (silueta IN ('mujer', 'hombre')),
  talla_recomendada text NOT NULL CHECK (talla_recomendada IN ('S', 'M', 'L', 'XL')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ordenes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  fecha timestamptz NOT NULL DEFAULT now(),
  cliente_nombre text NOT NULL,
  correo text NOT NULL,
  articulos jsonb NOT NULL CHECK (jsonb_typeof(articulos) = 'array'),
  total numeric(10, 2) NOT NULL CHECK (total > 0),
  estado text NOT NULL DEFAULT 'pagada',
  metodo_pago text NOT NULL DEFAULT 'simulado',
  legacy_id text,
  origen text NOT NULL DEFAULT 'checkout',
  politica_reembolso_aceptada boolean NOT NULL DEFAULT false,
  estado_envio text NOT NULL DEFAULT 'pendiente_preparacion'
    CHECK (estado_envio IN (
      'pendiente_preparacion',
      'preparado',
      'enviado',
      'en_transito',
      'entregado'
    )),
  guia_envio text,
  transportista text
);

ALTER TABLE public.ordenes ADD COLUMN IF NOT EXISTS legacy_id text;
ALTER TABLE public.ordenes ADD COLUMN IF NOT EXISTS origen text NOT NULL DEFAULT 'checkout';
ALTER TABLE public.ordenes
  ADD COLUMN IF NOT EXISTS politica_reembolso_aceptada boolean NOT NULL DEFAULT false;
ALTER TABLE public.ordenes
  ADD COLUMN IF NOT EXISTS estado_envio text NOT NULL DEFAULT 'pendiente_preparacion';
ALTER TABLE public.ordenes ADD COLUMN IF NOT EXISTS guia_envio text;
ALTER TABLE public.ordenes ADD COLUMN IF NOT EXISTS transportista text;
UPDATE public.ordenes
SET estado_envio = 'pendiente_preparacion'
WHERE estado_envio IS NULL
   OR estado_envio NOT IN (
     'pendiente_preparacion',
     'preparado',
     'enviado',
     'en_transito',
     'entregado'
   );
ALTER TABLE public.ordenes ALTER COLUMN estado_envio SET DEFAULT 'pendiente_preparacion';
ALTER TABLE public.ordenes ALTER COLUMN estado_envio SET NOT NULL;
ALTER TABLE public.ordenes DROP CONSTRAINT IF EXISTS ordenes_estado_envio_check;
ALTER TABLE public.ordenes DROP CONSTRAINT IF EXISTS amg_ordenes_estado_envio;
ALTER TABLE public.ordenes
  ADD CONSTRAINT amg_ordenes_estado_envio
  CHECK (estado_envio IN (
    'pendiente_preparacion',
    'preparado',
    'enviado',
    'en_transito',
    'entregado'
  ));
CREATE UNIQUE INDEX IF NOT EXISTS amg_ordenes_legacy_id_key
  ON public.ordenes (legacy_id)
  WHERE legacy_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.mensajes_soporte (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  fecha timestamptz NOT NULL DEFAULT now(),
  remitente text NOT NULL,
  correo text NOT NULL,
  asunto text NOT NULL,
  cuerpo text NOT NULL,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'en_proceso', 'resuelto')),
  migration_key text UNIQUE,
  solicitud_tipo text NOT NULL DEFAULT 'consulta'
    CONSTRAINT amg_mensajes_solicitud_tipo
    CHECK (solicitud_tipo IN ('consulta', 'reembolso')),
  orden_id uuid REFERENCES public.ordenes (id) ON DELETE SET NULL,
  condiciones_reembolso_confirmadas boolean NOT NULL DEFAULT false
);

ALTER TABLE public.mensajes_soporte
  ADD COLUMN IF NOT EXISTS solicitud_tipo text NOT NULL DEFAULT 'consulta';
ALTER TABLE public.mensajes_soporte
  ADD COLUMN IF NOT EXISTS orden_id uuid REFERENCES public.ordenes (id) ON DELETE SET NULL;
ALTER TABLE public.mensajes_soporte
  ADD COLUMN IF NOT EXISTS condiciones_reembolso_confirmadas boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.historial_inventario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_id text NOT NULL,
  producto_nombre text NOT NULL,
  accion text NOT NULL CHECK (accion IN ('alta', 'baja', 'venta', 'reembolso', 'ajuste')),
  cantidad_cambio integer NOT NULL,
  usuario_email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.historial_inventario
  DROP CONSTRAINT IF EXISTS historial_inventario_accion_check;
ALTER TABLE public.historial_inventario
  DROP CONSTRAINT IF EXISTS amg_historial_inventory_action;
ALTER TABLE public.historial_inventario
  ADD CONSTRAINT amg_historial_inventory_action
  CHECK (accion IN ('alta', 'baja', 'venta', 'reembolso', 'ajuste', 'entrada_lote', 'merma'));

CREATE TABLE IF NOT EXISTS public.lotes_inventario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_id text NOT NULL REFERENCES public.productos (id) ON DELETE CASCADE,
  codigo_lote text NOT NULL UNIQUE DEFAULT ('LOTE-' || gen_random_uuid()::text),
  cantidad_inicial integer NOT NULL CHECK (cantidad_inicial > 0),
  stock_disponible integer NOT NULL CHECK (
    stock_disponible >= 0 AND stock_disponible <= cantidad_inicial
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS amg_lotes_producto_fifo
  ON public.lotes_inventario (producto_id, created_at, id)
  WHERE stock_disponible > 0;

CREATE TABLE IF NOT EXISTS public.mermas_inventario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producto_id text NOT NULL,
  producto_nombre text NOT NULL,
  lote_id uuid REFERENCES public.lotes_inventario (id) ON DELETE SET NULL,
  codigo_lote text NOT NULL,
  cantidad integer NOT NULL CHECK (cantidad > 0),
  motivo text NOT NULL,
  colaborador_email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notas_almacen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asunto text NOT NULL,
  mensaje text NOT NULL,
  colaborador_email text NOT NULL,
  leido boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.historial_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orden_id uuid NOT NULL REFERENCES public.ordenes (id) ON DELETE CASCADE,
  estado_anterior text NOT NULL,
  estado_nuevo text NOT NULL,
  colaborador_email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.record_amg_new_shipment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.historial_envios (
    orden_id,
    estado_anterior,
    estado_nuevo,
    colaborador_email
  )
  VALUES (
    NEW.id,
    'nueva',
    NEW.estado_envio,
    'sistema'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS amg_record_new_shipment ON public.ordenes;
CREATE TRIGGER amg_record_new_shipment
AFTER INSERT ON public.ordenes
FOR EACH ROW
EXECUTE FUNCTION public.record_amg_new_shipment();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.mensajes_soporte'::regclass
      AND conname = 'amg_mensajes_solicitud_tipo'
  ) THEN
    ALTER TABLE public.mensajes_soporte
      ADD CONSTRAINT amg_mensajes_solicitud_tipo
      CHECK (solicitud_tipo IN ('consulta', 'reembolso'));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_amg_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS profile
    WHERE profile.id = (SELECT auth.uid())
      AND profile.rol = 'admin'
      AND lower(profile.email) = 'amgadmin@gmail.com'
  );
$$;

REVOKE ALL ON FUNCTION public.is_amg_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_amg_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_amg_logistics_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_amg_admin()
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.rol IN ('colaborador', 'distribuidor')
    );
$$;

REVOKE ALL ON FUNCTION public.is_amg_logistics_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_amg_logistics_user() TO authenticated;

CREATE OR REPLACE FUNCTION public.audit_amg_inventory_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_action text;
  v_quantity_change integer;
  v_product_id text;
  v_product_name text;
  v_user_email text;
BEGIN
  SELECT COALESCE(profile.email, 'sistema')
  INTO v_user_email
  FROM public.profiles AS profile
  WHERE profile.id = (SELECT auth.uid());
  v_user_email := COALESCE(v_user_email, 'sistema');

  IF TG_OP = 'INSERT' THEN
    v_action := 'alta';
    v_quantity_change := NEW.stock;
    v_product_id := NEW.id;
    v_product_name := NEW.nombre;
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'baja';
    v_quantity_change := -OLD.stock;
    v_product_id := OLD.id;
    v_product_name := OLD.nombre;
  ELSIF OLD.stock IS DISTINCT FROM NEW.stock THEN
    v_action := NULLIF(current_setting('amg.inventory_action', true), '');
    IF v_action NOT IN ('venta', 'reembolso', 'ajuste', 'entrada_lote', 'merma')
      OR v_action IS NULL THEN
      v_action := 'ajuste';
    END IF;
    v_quantity_change := NEW.stock - OLD.stock;
    v_product_id := NEW.id;
    v_product_name := NEW.nombre;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.historial_inventario (
    producto_id,
    producto_nombre,
    accion,
    cantidad_cambio,
    usuario_email
  )
  VALUES (
    v_product_id,
    v_product_name,
    v_action,
    v_quantity_change,
    v_user_email
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_amg_product_stock_lots()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_remaining integer;
  v_taken integer;
  v_delta integer;
  v_lot record;
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.stock > 0 THEN
      INSERT INTO public.lotes_inventario (
        producto_id,
        codigo_lote,
        cantidad_inicial,
        stock_disponible
      )
      VALUES (
        NEW.id,
        'INICIAL-' || gen_random_uuid()::text,
        NEW.stock,
        NEW.stock
      );
    END IF;
    RETURN NEW;
  END IF;

  v_delta := NEW.stock - OLD.stock;
  IF v_delta = 0 OR current_setting('amg.stock_lots_synced', true) = 'true' THEN
    RETURN NEW;
  END IF;

  v_action := NULLIF(current_setting('amg.inventory_action', true), '');
  IF v_delta > 0 THEN
    INSERT INTO public.lotes_inventario (
      producto_id,
      codigo_lote,
      cantidad_inicial,
      stock_disponible
    )
    VALUES (
      NEW.id,
      CASE
        WHEN v_action = 'reembolso' THEN 'DEV-' || gen_random_uuid()::text
        ELSE 'AJUSTE-' || gen_random_uuid()::text
      END,
      v_delta,
      v_delta
    );
    RETURN NEW;
  END IF;

  v_remaining := ABS(v_delta);
  FOR v_lot IN
    SELECT lot.id, lot.stock_disponible
    FROM public.lotes_inventario AS lot
    WHERE lot.producto_id = NEW.id
      AND lot.stock_disponible > 0
    ORDER BY lot.created_at, lot.id
    FOR UPDATE
  LOOP
    v_taken := LEAST(v_remaining, v_lot.stock_disponible);
    UPDATE public.lotes_inventario
    SET stock_disponible = stock_disponible - v_taken
    WHERE id = v_lot.id;
    v_remaining := v_remaining - v_taken;
    EXIT WHEN v_remaining = 0;
  END LOOP;

  IF v_remaining > 0 THEN
    RAISE EXCEPTION 'No hay existencias suficientes en los lotes para ajustar el inventario.';
  END IF;
  RETURN NEW;
END;
$$;

INSERT INTO public.lotes_inventario (
  producto_id,
  codigo_lote,
  cantidad_inicial,
  stock_disponible
)
SELECT
  product.id,
  'INICIAL-' || gen_random_uuid()::text,
  product.stock,
  product.stock
FROM public.productos AS product
WHERE product.stock > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.lotes_inventario AS lot
    WHERE lot.producto_id = product.id
  );

DROP TRIGGER IF EXISTS amg_sync_product_stock_lots ON public.productos;
CREATE TRIGGER amg_sync_product_stock_lots
AFTER INSERT OR UPDATE OF stock ON public.productos
FOR EACH ROW
EXECUTE FUNCTION public.sync_amg_product_stock_lots();

DROP TRIGGER IF EXISTS amg_product_inventory_audit ON public.productos;
CREATE TRIGGER amg_product_inventory_audit
AFTER INSERT OR UPDATE OF stock OR DELETE ON public.productos
FOR EACH ROW
EXECUTE FUNCTION public.audit_amg_inventory_change();

ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carrito ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favoritos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medidas_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ordenes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mensajes_soporte ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historial_inventario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lotes_inventario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mermas_inventario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notas_almacen ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historial_envios ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  existing_policy record;
BEGIN
  FOR existing_policy IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'productos',
        'carrito',
        'favoritos',
        'medidas_usuario',
        'ordenes',
        'mensajes_soporte',
        'historial_inventario',
        'lotes_inventario',
        'mermas_inventario',
        'notas_almacen',
        'historial_envios'
      )
  LOOP
    EXECUTE format(
      'DROP POLICY %I ON %I.%I',
      existing_policy.policyname,
      existing_policy.schemaname,
      existing_policy.tablename
    );
  END LOOP;
END;
$$;

REVOKE ALL ON public.productos, public.carrito, public.favoritos,
  public.medidas_usuario, public.ordenes, public.mensajes_soporte,
  public.historial_inventario, public.lotes_inventario,
  public.mermas_inventario, public.notas_almacen, public.historial_envios
FROM anon, authenticated;

GRANT SELECT ON public.productos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.productos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carrito TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.favoritos TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.medidas_usuario TO authenticated;
GRANT SELECT ON public.ordenes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.mensajes_soporte TO authenticated;
GRANT SELECT ON public.historial_inventario TO authenticated;
GRANT SELECT ON public.lotes_inventario, public.mermas_inventario,
  public.notas_almacen, public.historial_envios TO authenticated;
GRANT INSERT (asunto, mensaje, colaborador_email) ON public.notas_almacen TO authenticated;
GRANT UPDATE (leido) ON public.notas_almacen TO authenticated;

DROP POLICY IF EXISTS amg_inventory_history_admin_read ON public.historial_inventario;
CREATE POLICY amg_inventory_history_admin_read
  ON public.historial_inventario FOR SELECT TO authenticated
  USING ((SELECT public.is_amg_logistics_user()));

CREATE POLICY amg_inventory_lots_logistics_read
  ON public.lotes_inventario FOR SELECT TO authenticated
  USING ((SELECT public.is_amg_logistics_user()));

CREATE POLICY amg_inventory_losses_logistics_read
  ON public.mermas_inventario FOR SELECT TO authenticated
  USING ((SELECT public.is_amg_logistics_user()));

CREATE POLICY amg_warehouse_notes_logistics_read
  ON public.notas_almacen FOR SELECT TO authenticated
  USING ((SELECT public.is_amg_logistics_user()));

CREATE POLICY amg_warehouse_notes_logistics_insert
  ON public.notas_almacen FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_amg_logistics_user())
    AND lower(colaborador_email) = (
      SELECT lower(profile.email)
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
    )
    AND leido = false
  );

CREATE POLICY amg_warehouse_notes_logistics_update
  ON public.notas_almacen FOR UPDATE TO authenticated
  USING ((SELECT public.is_amg_logistics_user()))
  WITH CHECK ((SELECT public.is_amg_logistics_user()));

CREATE POLICY amg_shipping_history_logistics_read
  ON public.historial_envios FOR SELECT TO authenticated
  USING ((SELECT public.is_amg_logistics_user()));

DROP POLICY IF EXISTS amg_productos_public_read ON public.productos;
CREATE POLICY amg_productos_public_read
  ON public.productos FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS amg_productos_admin_insert ON public.productos;
CREATE POLICY amg_productos_admin_insert
  ON public.productos FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_amg_admin()));

DROP POLICY IF EXISTS amg_productos_admin_update ON public.productos;
CREATE POLICY amg_productos_admin_update
  ON public.productos FOR UPDATE TO authenticated
  USING ((SELECT public.is_amg_admin()))
  WITH CHECK ((SELECT public.is_amg_admin()));

DROP POLICY IF EXISTS amg_productos_admin_delete ON public.productos;
CREATE POLICY amg_productos_admin_delete
  ON public.productos FOR DELETE TO authenticated
  USING ((SELECT public.is_amg_admin()));

DROP POLICY IF EXISTS amg_carrito_own_rows ON public.carrito;
CREATE POLICY amg_carrito_own_rows
  ON public.carrito FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = usuario_id)
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS amg_favoritos_own_rows ON public.favoritos;
CREATE POLICY amg_favoritos_own_rows
  ON public.favoritos FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = usuario_id)
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS amg_medidas_own_rows ON public.medidas_usuario;
CREATE POLICY amg_medidas_own_rows
  ON public.medidas_usuario FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = usuario_id)
  WITH CHECK ((SELECT auth.uid()) = usuario_id);

DROP POLICY IF EXISTS amg_ordenes_own_or_admin_read ON public.ordenes;
CREATE POLICY amg_ordenes_own_or_admin_read
  ON public.ordenes FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = usuario_id
    OR (SELECT public.is_amg_admin())
  );

DROP POLICY IF EXISTS amg_soporte_own_or_admin_read ON public.mensajes_soporte;
CREATE POLICY amg_soporte_own_or_admin_read
  ON public.mensajes_soporte FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = usuario_id
    OR (SELECT public.is_amg_admin())
  );

DROP POLICY IF EXISTS amg_soporte_own_insert ON public.mensajes_soporte;
CREATE POLICY amg_soporte_own_insert
  ON public.mensajes_soporte FOR INSERT TO authenticated
  WITH CHECK (
    usuario_id = (SELECT auth.uid())
    AND estado = 'pendiente'
    AND solicitud_tipo = 'consulta'
    AND orden_id IS NULL
    AND lower(correo) = (
      SELECT lower(profile.email)
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS amg_soporte_admin_update ON public.mensajes_soporte;
CREATE POLICY amg_soporte_admin_update
  ON public.mensajes_soporte FOR UPDATE TO authenticated
  USING ((SELECT public.is_amg_admin()))
  WITH CHECK ((SELECT public.is_amg_admin()));

DROP FUNCTION IF EXISTS public.complete_amg_order(text);

CREATE OR REPLACE FUNCTION public.complete_amg_order(
  p_cliente_nombre text,
  p_acepta_politica boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario_id uuid := (SELECT auth.uid());
  v_correo text;
  v_articulos jsonb;
  v_total numeric(10, 2);
  v_orden public.ordenes%ROWTYPE;
BEGIN
  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión para completar la compra.';
  END IF;
  IF NULLIF(BTRIM(p_cliente_nombre), '') IS NULL THEN
    RAISE EXCEPTION 'El nombre del cliente es obligatorio.';
  END IF;
  IF p_acepta_politica IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Debes aceptar las condiciones de compra y reembolso.';
  END IF;

  SELECT profile.email
  INTO v_correo
  FROM public.profiles AS profile
  WHERE profile.id = v_usuario_id;

  IF NULLIF(BTRIM(v_correo), '') IS NULL THEN
    RAISE EXCEPTION 'El perfil no tiene un correo válido.';
  END IF;

  PERFORM 1
  FROM public.carrito AS cart
  WHERE cart.usuario_id = v_usuario_id
  FOR UPDATE;

  PERFORM product.id
  FROM public.productos AS product
  JOIN public.carrito AS cart ON cart.producto_id = product.id
  WHERE cart.usuario_id = v_usuario_id
  ORDER BY product.id
  FOR UPDATE OF product;

  IF EXISTS (
    SELECT 1
    FROM public.productos AS product
    JOIN (
      SELECT cart.producto_id, SUM(cart.cantidad)::integer AS cantidad
      FROM public.carrito AS cart
      WHERE cart.usuario_id = v_usuario_id
      GROUP BY cart.producto_id
    ) AS requested ON requested.producto_id = product.id
    WHERE product.stock < requested.cantidad
  ) THEN
    RAISE EXCEPTION 'No hay existencias suficientes para completar esta compra. Revisa las cantidades de tu carrito.';
  END IF;

  SELECT
    jsonb_agg(
      jsonb_build_object(
        'productoId', product.id,
        'nombre', product.nombre,
        'talla', cart.talla_seleccionada,
        'cantidad', cart.cantidad,
        'precioUnitario', product.precio,
        'subtotal', product.precio * cart.cantidad,
        'esAMedida', product.es_a_medida,
        'liquidacionFinal', product.liquidacion_final
      )
      ORDER BY product.nombre, cart.talla_seleccionada
    ),
    SUM(product.precio * cart.cantidad)
  INTO v_articulos, v_total
  FROM public.carrito AS cart
  JOIN public.productos AS product ON product.id = cart.producto_id
  WHERE cart.usuario_id = v_usuario_id;

  IF v_articulos IS NULL OR v_total IS NULL OR v_total <= 0 THEN
    RAISE EXCEPTION 'El carrito está vacío o no contiene productos válidos.';
  END IF;

  PERFORM set_config('amg.inventory_action', 'venta', true);
  UPDATE public.productos AS product
  SET stock = product.stock - requested.cantidad
  FROM (
    SELECT cart.producto_id, SUM(cart.cantidad)::integer AS cantidad
    FROM public.carrito AS cart
    WHERE cart.usuario_id = v_usuario_id
    GROUP BY cart.producto_id
  ) AS requested
  WHERE product.id = requested.producto_id;

  INSERT INTO public.ordenes (
    usuario_id,
    cliente_nombre,
    correo,
    articulos,
    total,
    estado,
    metodo_pago,
    politica_reembolso_aceptada
  )
  VALUES (
    v_usuario_id,
    BTRIM(p_cliente_nombre),
    v_correo,
    v_articulos,
    v_total,
    'pagada',
    'simulado',
    p_acepta_politica
  )
  RETURNING * INTO v_orden;

  DELETE FROM public.carrito
  WHERE usuario_id = v_usuario_id;

  RETURN jsonb_build_object(
    'id', v_orden.id,
    'fecha', v_orden.fecha,
    'clienteId', v_orden.usuario_id,
    'clienteNombre', v_orden.cliente_nombre,
    'correo', v_orden.correo,
    'articulos', v_orden.articulos,
    'total', v_orden.total,
    'estado', v_orden.estado,
    'metodoPago', v_orden.metodo_pago
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_amg_order(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_amg_order(text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_amg_refund(
  p_orden_id uuid,
  p_remitente text,
  p_cuerpo text,
  p_condiciones_confirmadas boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario_id uuid := (SELECT auth.uid());
  v_correo text;
  v_orden public.ordenes%ROWTYPE;
  v_mensaje_id uuid;
BEGIN
  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para solicitar un reembolso.';
  END IF;
  IF NULLIF(BTRIM(p_remitente), '') IS NULL OR NULLIF(BTRIM(p_cuerpo), '') IS NULL THEN
    RAISE EXCEPTION 'Completa tu nombre y el motivo de la solicitud.';
  END IF;
  IF p_condiciones_confirmadas IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Confirma que los artículos cumplen las condiciones de reembolso.';
  END IF;

  SELECT profile.email
  INTO v_correo
  FROM public.profiles AS profile
  WHERE profile.id = v_usuario_id;

  SELECT *
  INTO v_orden
  FROM public.ordenes AS order_record
  WHERE order_record.id = p_orden_id
    AND order_record.usuario_id = v_usuario_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró una orden asociada a tu cuenta.';
  END IF;
  IF v_orden.estado <> 'pagada' THEN
    RAISE EXCEPTION 'Esta orden ya tiene una solicitud o resolución de reembolso.';
  END IF;
  IF (now() AT TIME ZONE 'America/Mexico_City')::date
      > (v_orden.fecha AT TIME ZONE 'America/Mexico_City')::date + 15 THEN
    RAISE EXCEPTION 'El plazo de solicitud de reembolso es de 15 días naturales posteriores a la compra.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_orden.articulos) AS entries(item)
    WHERE entries.item ->> 'esAMedida' = 'true'
      OR entries.item ->> 'liquidacionFinal' = 'true'
  ) THEN
    RAISE EXCEPTION 'Las prendas hechas a la medida o de liquidación final no aplican para reembolso.';
  END IF;
  IF NULLIF(BTRIM(v_correo), '') IS NULL THEN
    RAISE EXCEPTION 'No se pudo verificar el correo de tu cuenta.';
  END IF;

  INSERT INTO public.mensajes_soporte (
    usuario_id,
    remitente,
    correo,
    asunto,
    cuerpo,
    estado,
    solicitud_tipo,
    orden_id,
    condiciones_reembolso_confirmadas
  )
  VALUES (
    v_usuario_id,
    BTRIM(p_remitente),
    v_correo,
    'Solicitud de reembolso · Orden ' || v_orden.id::text,
    BTRIM(p_cuerpo),
    'pendiente',
    'reembolso',
    v_orden.id,
    true
  )
  RETURNING id INTO v_mensaje_id;

  UPDATE public.ordenes
  SET estado = 'reembolso_solicitado'
  WHERE id = v_orden.id;

  RETURN v_mensaje_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_amg_refund(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_amg_refund(uuid, text, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.process_amg_refund(
  p_orden_id uuid,
  p_decision text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_orden public.ordenes%ROWTYPE;
  v_items jsonb;
BEGIN
  IF NOT (SELECT public.is_amg_admin()) THEN
    RAISE EXCEPTION 'Solo el administrador de AMG puede resolver reembolsos.';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('aprobar', 'denegar') THEN
    RAISE EXCEPTION 'La decisión de reembolso no es válida.';
  END IF;

  SELECT *
  INTO v_orden
  FROM public.ordenes AS order_record
  WHERE order_record.id = p_orden_id
  FOR UPDATE;

  IF NOT FOUND OR v_orden.estado <> 'reembolso_solicitado' THEN
    RAISE EXCEPTION 'La orden no tiene un reembolso pendiente de resolución.';
  END IF;

  IF p_decision = 'aprobar' THEN
    IF EXISTS (
      SELECT 1
      FROM (
        SELECT entries.item ->> 'productoId' AS producto_id
        FROM jsonb_array_elements(v_orden.articulos) AS entries(item)
        GROUP BY entries.item ->> 'productoId'
      ) AS requested
      LEFT JOIN public.productos AS product ON product.id = requested.producto_id
      WHERE product.id IS NULL
    ) THEN
      RAISE EXCEPTION 'No se puede reembolsar: falta una prenda del inventario asociada a la orden.';
    END IF;

    PERFORM product.id
    FROM public.productos AS product
    JOIN (
      SELECT entries.item ->> 'productoId' AS producto_id
      FROM jsonb_array_elements(v_orden.articulos) AS entries(item)
      GROUP BY entries.item ->> 'productoId'
    ) AS requested ON requested.producto_id = product.id
    ORDER BY product.id
    FOR UPDATE OF product;

    PERFORM set_config('amg.inventory_action', 'reembolso', true);
    UPDATE public.productos AS product
    SET stock = product.stock + requested.cantidad
    FROM (
      SELECT
        entries.item ->> 'productoId' AS producto_id,
        SUM((entries.item ->> 'cantidad')::integer)::integer AS cantidad
      FROM jsonb_array_elements(v_orden.articulos) AS entries(item)
      GROUP BY entries.item ->> 'productoId'
    ) AS requested
    WHERE product.id = requested.producto_id;
    UPDATE public.ordenes
    SET estado = 'reembolsada'
    WHERE id = v_orden.id;
  ELSE
    UPDATE public.ordenes
    SET estado = 'reembolso_denegado'
    WHERE id = v_orden.id;
  END IF;

  UPDATE public.mensajes_soporte
  SET estado = 'resuelto'
  WHERE orden_id = v_orden.id
    AND solicitud_tipo = 'reembolso';

  SELECT to_jsonb(order_record)
  INTO v_items
  FROM public.ordenes AS order_record
  WHERE order_record.id = v_orden.id;

  RETURN v_items;
END;
$$;

REVOKE ALL ON FUNCTION public.process_amg_refund(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_amg_refund(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_amg_logistics_shipments()
RETURNS TABLE (
  id uuid,
  fecha timestamptz,
  articulos jsonb,
  estado text,
  estado_envio text,
  guia_envio text,
  transportista text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (SELECT public.is_amg_logistics_user()) THEN
    RAISE EXCEPTION 'No tienes permiso para consultar los envíos.';
  END IF;

  RETURN QUERY
  SELECT
    order_record.id,
    order_record.fecha,
    item_summary.articulos,
    order_record.estado,
    order_record.estado_envio,
    order_record.guia_envio,
    order_record.transportista
  FROM public.ordenes AS order_record
  CROSS JOIN LATERAL (
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'productoId', line.item ->> 'productoId',
          'nombre', line.item ->> 'nombre',
          'talla', line.item ->> 'talla',
          'cantidad', (line.item ->> 'cantidad')::integer
        )
        ORDER BY line.ordinality
      ),
      '[]'::jsonb
    ) AS articulos
    FROM jsonb_array_elements(order_record.articulos)
      WITH ORDINALITY AS line(item, ordinality)
  ) AS item_summary
  WHERE order_record.estado IN ('pagada', 'reembolso_denegado')
  ORDER BY order_record.fecha DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_amg_logistics_shipments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_amg_logistics_shipments() TO authenticated;

CREATE OR REPLACE FUNCTION public.update_amg_shipping_status(
  p_orden_id uuid,
  p_estado_envio text,
  p_guia_envio text DEFAULT NULL,
  p_transportista text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_orden public.ordenes%ROWTYPE;
  v_email text;
  v_can_advance boolean := false;
BEGIN
  IF NOT (SELECT public.is_amg_logistics_user()) THEN
    RAISE EXCEPTION 'No tienes permiso para actualizar los envíos.';
  END IF;
  IF p_estado_envio IS NULL OR p_estado_envio NOT IN (
    'pendiente_preparacion',
    'preparado',
    'enviado',
    'en_transito',
    'entregado'
  ) THEN
    RAISE EXCEPTION 'El estado de envío seleccionado no es válido.';
  END IF;

  SELECT profile.email
  INTO v_email
  FROM public.profiles AS profile
  WHERE profile.id = (SELECT auth.uid());
  IF NULLIF(BTRIM(v_email), '') IS NULL THEN
    RAISE EXCEPTION 'No se pudo verificar el correo del colaborador.';
  END IF;

  SELECT *
  INTO v_orden
  FROM public.ordenes AS order_record
  WHERE order_record.id = p_orden_id
    AND order_record.estado IN ('pagada', 'reembolso_denegado')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró un envío pendiente para actualizar.';
  END IF;

  v_can_advance := CASE v_orden.estado_envio
    WHEN 'pendiente_preparacion' THEN p_estado_envio IN ('pendiente_preparacion', 'preparado')
    WHEN 'preparado' THEN p_estado_envio IN ('preparado', 'enviado')
    WHEN 'enviado' THEN p_estado_envio IN ('enviado', 'en_transito')
    WHEN 'en_transito' THEN p_estado_envio IN ('en_transito', 'entregado')
    WHEN 'entregado' THEN p_estado_envio = 'entregado'
    ELSE false
  END;
  IF NOT v_can_advance THEN
    RAISE EXCEPTION 'El envío debe avanzar al siguiente estado del flujo logístico.';
  END IF;

  UPDATE public.ordenes
  SET estado_envio = p_estado_envio,
      guia_envio = COALESCE(NULLIF(BTRIM(p_guia_envio), ''), guia_envio),
      transportista = COALESCE(NULLIF(BTRIM(p_transportista), ''), transportista)
  WHERE id = p_orden_id;

  IF p_estado_envio <> v_orden.estado_envio THEN
    INSERT INTO public.historial_envios (
      orden_id,
      estado_anterior,
      estado_nuevo,
      colaborador_email
    )
    VALUES (
      p_orden_id,
      v_orden.estado_envio,
      p_estado_envio,
      v_email
    );
  END IF;

  RETURN p_orden_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_amg_shipping_status(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_amg_shipping_status(uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.receive_amg_inventory_batch(
  p_producto_id text,
  p_codigo_lote text,
  p_cantidad integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_product public.productos%ROWTYPE;
  v_email text;
  v_lot_id uuid;
BEGIN
  IF NOT (SELECT public.is_amg_logistics_user()) THEN
    RAISE EXCEPTION 'No tienes permiso para registrar entradas de inventario.';
  END IF;
  IF p_cantidad IS NULL OR p_cantidad <= 0 THEN
    RAISE EXCEPTION 'La cantidad recibida debe ser mayor que cero.';
  END IF;

  SELECT profile.email
  INTO v_email
  FROM public.profiles AS profile
  WHERE profile.id = (SELECT auth.uid());
  IF NULLIF(BTRIM(v_email), '') IS NULL THEN
    RAISE EXCEPTION 'No se pudo verificar el correo del colaborador.';
  END IF;

  SELECT *
  INTO v_product
  FROM public.productos AS product
  WHERE product.id = p_producto_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el producto seleccionado.';
  END IF;

  INSERT INTO public.lotes_inventario (
    producto_id,
    codigo_lote,
    cantidad_inicial,
    stock_disponible
  )
  VALUES (
    p_producto_id,
    COALESCE(NULLIF(BTRIM(p_codigo_lote), ''), 'LOTE-' || gen_random_uuid()::text),
    p_cantidad,
    p_cantidad
  )
  RETURNING id INTO v_lot_id;

  PERFORM set_config('amg.inventory_action', 'entrada_lote', true);
  PERFORM set_config('amg.stock_lots_synced', 'true', true);
  UPDATE public.productos
  SET stock = stock + p_cantidad
  WHERE id = p_producto_id;

  RETURN v_lot_id;
END;
$$;

REVOKE ALL ON FUNCTION public.receive_amg_inventory_batch(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receive_amg_inventory_batch(text, text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.register_amg_inventory_loss(
  p_lote_id uuid,
  p_cantidad integer,
  p_motivo text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lot public.lotes_inventario%ROWTYPE;
  v_product public.productos%ROWTYPE;
  v_product_id text;
  v_email text;
  v_loss_id uuid;
BEGIN
  IF NOT (SELECT public.is_amg_logistics_user()) THEN
    RAISE EXCEPTION 'No tienes permiso para registrar mermas.';
  END IF;
  IF p_cantidad IS NULL OR p_cantidad <= 0 OR NULLIF(BTRIM(p_motivo), '') IS NULL THEN
    RAISE EXCEPTION 'Indica una cantidad positiva y el motivo de la merma.';
  END IF;

  SELECT lot.producto_id
  INTO v_product_id
  FROM public.lotes_inventario AS lot
  WHERE lot.id = p_lote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el lote seleccionado.';
  END IF;

  SELECT *
  INTO v_product
  FROM public.productos AS product
  WHERE product.id = v_product_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el producto asociado al lote.';
  END IF;

  SELECT *
  INTO v_lot
  FROM public.lotes_inventario AS lot
  WHERE lot.id = p_lote_id
    AND lot.producto_id = v_product_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el lote seleccionado.';
  END IF;
  IF v_lot.stock_disponible < p_cantidad THEN
    RAISE EXCEPTION 'La cantidad de merma supera las piezas disponibles en el lote.';
  END IF;
  IF v_product.stock < p_cantidad THEN
    RAISE EXCEPTION 'El stock del producto no coincide con las piezas disponibles del lote.';
  END IF;

  SELECT profile.email
  INTO v_email
  FROM public.profiles AS profile
  WHERE profile.id = (SELECT auth.uid());
  IF NULLIF(BTRIM(v_email), '') IS NULL THEN
    RAISE EXCEPTION 'No se pudo verificar el correo del colaborador.';
  END IF;

  UPDATE public.lotes_inventario
  SET stock_disponible = stock_disponible - p_cantidad
  WHERE id = p_lote_id;
  PERFORM set_config('amg.inventory_action', 'merma', true);
  PERFORM set_config('amg.stock_lots_synced', 'true', true);
  UPDATE public.productos
  SET stock = stock - p_cantidad
  WHERE id = v_product.id;

  INSERT INTO public.mermas_inventario (
    producto_id,
    producto_nombre,
    lote_id,
    codigo_lote,
    cantidad,
    motivo,
    colaborador_email
  )
  VALUES (
    v_product.id,
    v_product.nombre,
    v_lot.id,
    v_lot.codigo_lote,
    p_cantidad,
    BTRIM(p_motivo),
    v_email
  )
  RETURNING id INTO v_loss_id;

  RETURN v_loss_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_amg_inventory_loss(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_amg_inventory_loss(uuid, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.migrate_legacy_amg_order(p_orden jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario_id uuid := (SELECT auth.uid());
  v_correo text;
  v_legacy_id text;
  v_fecha timestamptz;
  v_articulos jsonb;
  v_total numeric(10, 2);
  v_calculated_total numeric(10, 2);
BEGIN
  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión para migrar una orden.';
  END IF;

  SELECT profile.email
  INTO v_correo
  FROM public.profiles AS profile
  WHERE profile.id = v_usuario_id;

  v_legacy_id := NULLIF(BTRIM(p_orden ->> 'id'), '');
  v_articulos := p_orden -> 'articulos';
  v_fecha := NULLIF(p_orden ->> 'fecha', '')::timestamptz;
  v_total := (p_orden ->> 'total')::numeric;

  IF jsonb_typeof(v_articulos) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Los artículos de la orden local no son válidos.';
  END IF;

  IF v_legacy_id IS NULL
    OR p_orden ->> 'clienteId' IS DISTINCT FROM v_usuario_id::text
    OR lower(COALESCE(p_orden ->> 'correo', '')) IS DISTINCT FROM lower(COALESCE(v_correo, ''))
    OR NULLIF(BTRIM(v_correo), '') IS NULL
    OR NULLIF(BTRIM(p_orden ->> 'clienteNombre'), '') IS NULL
    OR jsonb_array_length(v_articulos) = 0
    OR v_fecha IS NULL
    OR v_total IS NULL
    OR v_total <= 0
  THEN
    RAISE EXCEPTION 'La orden local no corresponde a la cuenta o está incompleta.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_articulos) AS elements(line)
    WHERE NULLIF(BTRIM(elements.line ->> 'productoId'), '') IS NULL
      OR NULLIF(BTRIM(elements.line ->> 'nombre'), '') IS NULL
      OR COALESCE(elements.line ->> 'talla', '') NOT IN ('S', 'M', 'L', 'XL')
      OR COALESCE(elements.line ->> 'cantidad', '') !~ '^[1-9][0-9]*$'
      OR COALESCE(elements.line ->> 'precioUnitario', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
      OR COALESCE(elements.line ->> 'subtotal', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
      OR (elements.line ->> 'precioUnitario')::numeric <= 0
      OR (elements.line ->> 'subtotal')::numeric
        <> (elements.line ->> 'precioUnitario')::numeric * (elements.line ->> 'cantidad')::integer
  ) THEN
    RAISE EXCEPTION 'Los artículos de la orden local no son válidos.';
  END IF;

  SELECT SUM(
    (elements.line ->> 'precioUnitario')::numeric
      * (elements.line ->> 'cantidad')::integer
  )
  INTO v_calculated_total
  FROM jsonb_array_elements(v_articulos) AS elements(line);

  IF ROUND(v_calculated_total, 2) <> ROUND(v_total, 2) THEN
    RAISE EXCEPTION 'El total de la orden local no coincide con sus artículos.';
  END IF;

  INSERT INTO public.ordenes (
    usuario_id,
    fecha,
    cliente_nombre,
    correo,
    articulos,
    total,
    estado,
    metodo_pago,
    legacy_id,
    origen
  )
  VALUES (
    v_usuario_id,
    v_fecha,
    BTRIM(p_orden ->> 'clienteNombre'),
    v_correo,
    v_articulos,
    v_total,
    'migrada_local',
    'simulado_local',
    v_legacy_id,
    'localStorage'
  )
  ON CONFLICT DO NOTHING;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.migrate_legacy_amg_order(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.migrate_legacy_amg_order(jsonb) TO authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ordenes'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.ordenes;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mensajes_soporte'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.mensajes_soporte;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'productos'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.productos;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'historial_inventario'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.historial_inventario;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'lotes_inventario'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.lotes_inventario;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'mermas_inventario'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.mermas_inventario;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'notas_almacen'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notas_almacen;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'historial_envios'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.historial_envios;
    END IF;
  END IF;
END;
$$;
