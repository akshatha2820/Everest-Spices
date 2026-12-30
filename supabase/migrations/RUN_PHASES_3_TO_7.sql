-- === SOURCE: database_phase3_migration.sql ===
-- ============================================================================
-- TRENZO — PHASE 3 ADDITIVE DATABASE MIGRATION (STAFF PANEL & MANAGEMENT)
-- ============================================================================
-- Purpose:      Extends Phase 1 & Phase 2 database with operational Staff roles,
--               granular permissions, per-user permission overrides, order
--               assignment & status-transition enforcement, staff tasks,
--               customer support tickets, delivery shipments, and staff
--               self-scoped audit/notification/performance RPCs & RLS.
-- Execution:    NOT YET EXECUTED. Additive & non-destructive; run top-to-bottom
--               in Supabase SQL Editor AFTER database_setup.sql and
--               database_phase2_migration.sql.
-- Compatibility: 100% backward-compatible with Phase 1 Admin & Phase 2 Store.
-- ============================================================================

-- ============================================================================
-- SECTION 1: EXPAND ROLES FOR STAFF TIER & ADD STAFF PERMISSIONS
-- ============================================================================
ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS is_staff_tier boolean NOT NULL DEFAULT false;

-- Replace narrow Phase 1 role code check constraint safely to include operational staff roles.
ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS roles_code_check;
ALTER TABLE public.roles
  ADD CONSTRAINT roles_code_check CHECK (
    code IN (
      'super_admin',
      'admin',
      'operations_manager',
      'inventory_staff',
      'order_staff',
      'support_staff',
      'delivery_staff',
      'seller',
      'customer'
    )
  );

UPDATE public.roles
SET is_staff_tier = true
WHERE code IN ('support_staff', 'delivery_staff');

INSERT INTO public.roles (code, name, description, is_system, is_admin_tier, is_staff_tier)
VALUES
  ('operations_manager', 'Operations Manager', 'Coordinates orders, inventory, tasks, support, and operational reporting', true, false, true),
  ('inventory_staff', 'Inventory Staff', 'Manages stock balances, low-stock alerts, and warehouse movement logs', true, false, true),
  ('order_staff', 'Order Management Staff', 'Processes, confirms, assigns, and updates customer orders', true, false, true)
ON CONFLICT (code) DO UPDATE
  SET is_staff_tier = true;

-- Per-user permission overrides (Admin/Super Admin controlled; explicit deny > explicit grant > role default)
CREATE TABLE IF NOT EXISTS public.user_permission_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  effect text NOT NULL CHECK (effect IN ('grant', 'deny')),
  reason text,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT user_permission_overrides_unique UNIQUE (user_id, permission_id)
);

-- Additional granular permissions for Staff Panel modules
INSERT INTO public.permissions (code, module, description)
VALUES
  ('staff_dashboard.read', 'staff', 'Access Staff Panel workspace and operational summary'),
  ('orders.assign', 'orders', 'Assign orders to operational staff'),
  ('orders.cancel', 'orders', 'Cancel eligible customer orders'),
  ('support.read', 'support', 'View customer support tickets and permitted customer lookup'),
  ('support.write', 'support', 'Create, reply to, and update customer support tickets'),
  ('support.assign', 'support', 'Assign support tickets to support staff'),
  ('delivery.read', 'delivery', 'View assigned delivery shipments'),
  ('delivery.write', 'delivery', 'Update delivery status and proof/notes for assigned shipments'),
  ('delivery.assign', 'delivery', 'Create and assign delivery shipments to delivery staff'),
  ('tasks.read', 'tasks', 'View assigned staff tasks'),
  ('tasks.write', 'tasks', 'Start, update, comment on, and complete own tasks'),
  ('tasks.manage', 'tasks', 'Create, assign, and monitor staff tasks across team'),
  ('reports.read', 'reports', 'View operational performance reports'),
  ('reports.export', 'reports', 'Export operational report CSVs'),
  ('staff_admin.read', 'administration', 'View staff directory and staff performance in Admin'),
  ('staff_admin.write', 'administration', 'Manage staff accounts, staff roles, and overrides in Admin')
ON CONFLICT (code) DO NOTHING;

-- Grant Super Admin & Admin all new permissions (except Admin cannot grant admin_users.write)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.code = 'super_admin'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.code = 'admin'
  AND p.code <> 'admin_users.write'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Default permission mappings for each Staff role (configurable in Admin Roles & Permissions)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'staff_dashboard.read', 'catalog.read', 'inventory.read', 'inventory.write',
  'orders.read', 'orders.write', 'orders.assign', 'orders.cancel',
  'customers.read', 'support.read', 'support.write', 'support.assign',
  'delivery.read', 'delivery.write', 'delivery.assign',
  'tasks.read', 'tasks.write', 'tasks.manage', 'reports.read', 'reports.export'
)
WHERE r.code = 'operations_manager'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'staff_dashboard.read', 'catalog.read', 'inventory.read', 'inventory.write',
  'tasks.read', 'tasks.write'
)
WHERE r.code = 'inventory_staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'staff_dashboard.read', 'catalog.read', 'orders.read', 'orders.write',
  'customers.read', 'delivery.read', 'delivery.assign', 'tasks.read', 'tasks.write'
)
WHERE r.code = 'order_staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'staff_dashboard.read', 'orders.read', 'customers.read',
  'support.read', 'support.write', 'tasks.read', 'tasks.write'
)
WHERE r.code = 'support_staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'staff_dashboard.read', 'delivery.read', 'delivery.write', 'tasks.read', 'tasks.write'
)
WHERE r.code = 'delivery_staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ============================================================================
-- SECTION 2: ORDER ASSIGNMENT & OPERATIONAL TABLES (TASKS, SUPPORT, SHIPMENTS)
-- ============================================================================
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS specifications jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS specifications jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS assigned_staff_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_orders_assigned_staff ON public.orders(assigned_staff_id);

-- 2.1 Staff Tasks
CREATE TABLE IF NOT EXISTS public.staff_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) > 0),
  description text,
  assigned_to uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  due_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  related_entity_type text,
  related_entity_id text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.staff_task_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.staff_tasks(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  comment text NOT NULL CHECK (length(trim(comment)) > 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 2.2 Customer Support Tickets & Messages
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  subject text NOT NULL CHECK (length(trim(subject)) > 0),
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'order_issue', 'delivery', 'product_query', 'cancellation', 'account')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_internal_note boolean NOT NULL DEFAULT false,
  message text NOT NULL CHECK (length(trim(message)) > 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 2.3 Delivery Shipments & Events
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'shipment_status_enum' AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.shipment_status_enum AS ENUM (
      'pending',
      'packed',
      'dispatched',
      'in_transit',
      'out_for_delivery',
      'delivered',
      'failed_attempt',
      'returned'
    );
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  assigned_delivery_staff_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  tracking_code text NOT NULL UNIQUE,
  carrier_name text NOT NULL DEFAULT 'Trenzo Fleet',
  status public.shipment_status_enum NOT NULL DEFAULT 'pending',
  delivery_notes text,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.shipment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  from_status public.shipment_status_enum,
  to_status public.shipment_status_enum NOT NULL,
  note text,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_staff_tasks_assigned_to ON public.staff_tasks(assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_assigned_to ON public.support_tickets(assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_customer ON public.support_tickets(customer_id);
CREATE INDEX IF NOT EXISTS idx_shipments_delivery_staff ON public.shipments(assigned_delivery_staff_id, status);
CREATE INDEX IF NOT EXISTS idx_shipments_order_id ON public.shipments(order_id);

-- Updated-at triggers
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['user_permission_overrides', 'staff_tasks', 'support_tickets', 'shipments']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END
$$;

-- Immutable shipment events
DROP TRIGGER IF EXISTS trg_shipment_events_immutable ON public.shipment_events;
CREATE TRIGGER trg_shipment_events_immutable
  BEFORE UPDATE OR DELETE ON public.shipment_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_row_mutation();

-- ============================================================================
-- SECTION 3: UPDATED RBAC SECURITY HELPERS & TRUSTED OPERATIONAL RPCS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND ur.is_active = true
      AND p.is_active = true
      AND (r.is_admin_tier = true OR r.is_staff_tier = true)
  );
$$;

-- Updated permission resolver supporting:
-- 1) super_admin -> full access
-- 2) inactive profile/role -> deny
-- 3) explicit per-user 'deny' override -> deny
-- 4) explicit per-user 'grant' override -> grant
-- 5) role_permissions for active admin/staff tier role
CREATE OR REPLACE FUNCTION public.has_permission(p_permission_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN public.is_super_admin() THEN true
    WHEN NOT public.is_staff_or_admin() THEN false
    WHEN EXISTS (
      SELECT 1
      FROM public.user_permission_overrides upo
      JOIN public.permissions perm ON perm.id = upo.permission_id
      WHERE upo.user_id = auth.uid()
        AND perm.code = p_permission_code
        AND upo.effect = 'deny'
    ) THEN false
    WHEN EXISTS (
      SELECT 1
      FROM public.user_permission_overrides upo
      JOIN public.permissions perm ON perm.id = upo.permission_id
      WHERE upo.user_id = auth.uid()
        AND perm.code = p_permission_code
        AND upo.effect = 'grant'
    ) THEN true
    ELSE EXISTS (
      SELECT 1
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      JOIN public.profiles p ON p.id = ur.user_id
      JOIN public.role_permissions rp ON rp.role_id = r.id
      JOIN public.permissions perm ON perm.id = rp.permission_id
      WHERE ur.user_id = auth.uid()
        AND ur.is_active = true
        AND p.is_active = true
        AND (r.is_admin_tier = true OR r.is_staff_tier = true)
        AND perm.code = p_permission_code
    )
  END;
$$;

-- Allow both active Staff and Admins to record audit logs with their verified actor identity.
CREATE OR REPLACE FUNCTION public.log_admin_activity(
  p_action text,
  p_entity_type text,
  p_entity_id text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_email text;
  v_actor_role text;
  v_log_id uuid;
BEGIN
  IF NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'Unauthorized: staff or admin access required to record activity.';
  END IF;

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();
  v_actor_role := public.current_user_role_code();

  INSERT INTO public.audit_logs (actor_id, actor_email, actor_role, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), v_actor_email, v_actor_role, p_action, p_entity_type, p_entity_id, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

-- Align profile admin-field trigger with staff_admin.write & customers.write while protecting
-- admin-tier targets and blocking self-modification of is_active/admin_notes.
CREATE OR REPLACE FUNCTION public.protect_profile_admin_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_role public.roles;
BEGIN
  IF auth.uid() IS NOT NULL AND (
    NEW.is_active IS DISTINCT FROM OLD.is_active
    OR NEW.admin_notes IS DISTINCT FROM OLD.admin_notes
  ) THEN
    IF public.is_super_admin() THEN
      RETURN NEW;
    END IF;

    SELECT r.* INTO v_target_role
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = OLD.id
    LIMIT 1;

    -- Non-super-admin users can never suspend/modify Admin/Super Admin profiles or themselves
    IF OLD.id = auth.uid() OR COALESCE(v_target_role.is_admin_tier, false) THEN
      RAISE EXCEPTION 'Unauthorized: cannot modify administrative profile fields.';
    END IF;

    IF COALESCE(v_target_role.is_staff_tier, false) THEN
      IF NOT (public.has_permission('staff_admin.write') OR public.is_admin_or_super()) THEN
        RAISE EXCEPTION 'Unauthorized: missing staff_admin.write permission.';
      END IF;
    ELSE
      IF NOT (public.has_permission('customers.write') OR public.has_permission('staff_admin.write') OR public.is_admin_or_super()) THEN
        RAISE EXCEPTION 'Unauthorized: missing permission to update profile status or notes.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Extend assign_user_role so Admins with staff_admin.write can manage STAFF-tier roles,
-- while ONLY Super Admin can assign/modify Admin or Super Admin roles.
CREATE OR REPLACE FUNCTION public.assign_user_role(
  p_target_user_id uuid,
  p_role_code text,
  p_is_active boolean DEFAULT true
)
RETURNS public.user_roles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_role public.roles;
  v_existing_role public.roles;
  v_result public.user_roles;
BEGIN
  SELECT * INTO v_target_role FROM public.roles WHERE code = p_role_code;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid role code: %', p_role_code;
  END IF;

  SELECT r.* INTO v_existing_role
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id
  WHERE ur.user_id = p_target_user_id;

  IF NOT public.is_super_admin() THEN
    IF NOT public.has_permission('staff_admin.write') THEN
      RAISE EXCEPTION 'Unauthorized: missing role management permission.';
    END IF;
    IF v_target_role.is_admin_tier OR COALESCE(v_existing_role.is_admin_tier, false) THEN
      RAISE EXCEPTION 'Unauthorized: only Super Admin can create or modify Admin/Super Admin roles.';
    END IF;
  END IF;

  IF p_target_user_id = auth.uid() AND (p_role_code <> 'super_admin' OR p_is_active = false) THEN
    RAISE EXCEPTION 'Safety block: cannot demote or deactivate your own access.';
  END IF;

  INSERT INTO public.user_roles (user_id, role_id, assigned_by, is_active)
  VALUES (p_target_user_id, v_target_role.id, auth.uid(), p_is_active)
  ON CONFLICT (user_id) DO UPDATE
  SET role_id = EXCLUDED.role_id,
      assigned_by = EXCLUDED.assigned_by,
      is_active = EXCLUDED.is_active
  RETURNING * INTO v_result;

  PERFORM public.log_admin_activity(
    'user_role.assigned',
    'profile',
    p_target_user_id::text,
    jsonb_build_object('role_code', p_role_code, 'is_active', p_is_active)
  );

  RETURN v_result;
END;
$$;

-- Validated order status transitions (enforced at database level)
CREATE OR REPLACE FUNCTION public.update_order_status_safe(
  p_order_id uuid,
  p_new_status public.order_status_enum,
  p_note text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_old_status public.order_status_enum;
  v_allowed boolean := false;
BEGIN
  IF p_new_status = 'cancelled' THEN
    IF NOT (public.has_permission('orders.cancel') OR public.has_permission('orders.write')) THEN
      RAISE EXCEPTION 'Unauthorized: missing orders.cancel permission.';
    END IF;
  ELSIF NOT public.has_permission('orders.write') THEN
    RAISE EXCEPTION 'Unauthorized: missing orders.write permission.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  v_old_status := v_order.status;
  IF v_old_status = p_new_status THEN
    RETURN v_order;
  END IF;

  v_allowed := CASE v_old_status
    WHEN 'pending' THEN p_new_status IN ('confirmed', 'processing', 'cancelled')
    WHEN 'confirmed' THEN p_new_status IN ('processing', 'shipped', 'cancelled')
    WHEN 'processing' THEN p_new_status IN ('shipped', 'cancelled')
    WHEN 'shipped' THEN p_new_status IN ('delivered', 'returned')
    WHEN 'delivered' THEN p_new_status IN ('returned')
    ELSE false
  END;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Invalid order status transition: % -> %.', v_old_status, p_new_status;
  END IF;

  UPDATE public.orders
  SET status = p_new_status
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (p_order_id, v_old_status, p_new_status, auth.uid(), p_note);

  PERFORM public.log_admin_activity(
    'order.status_updated',
    'order',
    p_order_id::text,
    jsonb_build_object('order_number', v_order.order_number, 'from', v_old_status, 'to', p_new_status, 'note', p_note)
  );

  RETURN v_order;
END;
$$;

-- Order assignment RPC (orders.assign)
CREATE OR REPLACE FUNCTION public.assign_order_to_staff(
  p_order_id uuid,
  p_staff_user_id uuid
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
BEGIN
  IF NOT public.has_permission('orders.assign') THEN
    RAISE EXCEPTION 'Unauthorized: missing orders.assign permission.';
  END IF;

  UPDATE public.orders
  SET assigned_staff_id = p_staff_user_id,
      assigned_at = CASE WHEN p_staff_user_id IS NULL THEN NULL ELSE timezone('utc', now()) END
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  IF p_staff_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_user_id, title, message, severity, entity_type, entity_id, action_url)
    VALUES (
      p_staff_user_id,
      'Order Assigned',
      format('Order %s has been assigned to you.', v_order.order_number),
      'info',
      'order',
      v_order.id,
      format('/staff/orders/%s', v_order.id)
    );
  END IF;

  PERFORM public.log_admin_activity(
    'order.assigned',
    'order',
    v_order.id::text,
    jsonb_build_object('order_number', v_order.order_number, 'assigned_staff_id', p_staff_user_id)
  );

  RETURN v_order;
END;
$$;

-- Delivery Staff scoped shipment list RPC (prevents exposing full customer DB or unrelated orders)
CREATE OR REPLACE FUNCTION public.get_my_assigned_deliveries()
RETURNS TABLE (
  shipment_id uuid,
  order_id uuid,
  order_number text,
  tracking_code text,
  carrier_name text,
  shipment_status public.shipment_status_enum,
  delivery_notes text,
  recipient_name text,
  recipient_phone text,
  delivery_address jsonb,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    s.id AS shipment_id,
    o.id AS order_id,
    o.order_number,
    s.tracking_code,
    s.carrier_name,
    s.status AS shipment_status,
    s.delivery_notes,
    o.shipping_address_snapshot ->> 'recipient_name' AS recipient_name,
    o.shipping_address_snapshot ->> 'phone' AS recipient_phone,
    o.shipping_address_snapshot AS delivery_address,
    s.dispatched_at,
    s.delivered_at,
    s.updated_at
  FROM public.shipments s
  JOIN public.orders o ON o.id = s.order_id
  WHERE public.has_permission('delivery.read')
    AND (
      s.assigned_delivery_staff_id = auth.uid()
      OR public.has_permission('delivery.assign')
      OR public.is_admin_or_super()
    )
  ORDER BY s.updated_at DESC;
$$;

-- Atomic shipment status transition RPC
CREATE OR REPLACE FUNCTION public.update_shipment_status_safe(
  p_shipment_id uuid,
  p_new_status public.shipment_status_enum,
  p_note text DEFAULT NULL
)
RETURNS public.shipments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ship public.shipments;
  v_old public.shipment_status_enum;
BEGIN
  IF NOT public.has_permission('delivery.write') THEN
    RAISE EXCEPTION 'Unauthorized: missing delivery.write permission.';
  END IF;

  SELECT * INTO v_ship FROM public.shipments WHERE id = p_shipment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shipment not found.';
  END IF;

  IF NOT (
    v_ship.assigned_delivery_staff_id = auth.uid()
    OR public.has_permission('delivery.assign')
    OR public.is_admin_or_super()
  ) THEN
    RAISE EXCEPTION 'Unauthorized: shipment is not assigned to you.';
  END IF;

  v_old := v_ship.status;
  IF v_old = p_new_status AND (p_note IS NULL OR length(trim(p_note)) = 0) THEN
    RETURN v_ship;
  END IF;

  UPDATE public.shipments
  SET status = p_new_status,
      delivery_notes = COALESCE(NULLIF(trim(COALESCE(p_note, '')), ''), delivery_notes),
      dispatched_at = CASE WHEN p_new_status IN ('dispatched', 'in_transit', 'out_for_delivery') AND dispatched_at IS NULL THEN timezone('utc', now()) ELSE dispatched_at END,
      delivered_at = CASE WHEN p_new_status = 'delivered' THEN timezone('utc', now()) ELSE delivered_at END
  WHERE id = p_shipment_id
  RETURNING * INTO v_ship;

  INSERT INTO public.shipment_events (shipment_id, from_status, to_status, note, actor_id)
  VALUES (p_shipment_id, v_old, p_new_status, NULLIF(trim(COALESCE(p_note, '')), ''), auth.uid());

  PERFORM public.log_admin_activity(
    'shipment.status_updated',
    'shipment',
    p_shipment_id::text,
    jsonb_build_object('tracking_code', v_ship.tracking_code, 'from', v_old, 'to', p_new_status)
  );

  RETURN v_ship;
END;
$$;

-- Staff-safe directory lookup for dropdowns (assigning orders, tasks, tickets, deliveries)
CREATE OR REPLACE FUNCTION public.list_active_staff_members()
RETURNS TABLE (
  user_id uuid,
  email text,
  full_name text,
  role_code text,
  role_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.id, p.email, p.full_name, r.code, r.name
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  JOIN public.roles r ON r.id = ur.role_id
  WHERE public.is_staff_or_admin()
    AND p.is_active = true
    AND ur.is_active = true
    AND (r.is_staff_tier = true OR r.is_admin_tier = true)
  ORDER BY r.name, p.full_name, p.email;
$$;

REVOKE ALL ON FUNCTION public.assign_order_to_staff(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_order_to_staff(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_assigned_deliveries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_assigned_deliveries() TO authenticated;

REVOKE ALL ON FUNCTION public.update_shipment_status_safe(uuid, public.shipment_status_enum, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_shipment_status_safe(uuid, public.shipment_status_enum, text) TO authenticated;

REVOKE ALL ON FUNCTION public.list_active_staff_members() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_active_staff_members() TO authenticated;

-- ============================================================================
-- SECTION 4: ENABLE RLS & GRANULAR STAFF POLICIES
-- ============================================================================
ALTER TABLE public.user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_events ENABLE ROW LEVEL SECURITY;

-- User permission overrides: users can read own overrides; Super Admin / staff_admin.read can view; Super Admin / staff_admin.write (staff tier only) writes.
DROP POLICY IF EXISTS user_perm_overrides_select ON public.user_permission_overrides;
CREATE POLICY user_perm_overrides_select ON public.user_permission_overrides
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_permission('admin_users.read')
    OR public.has_permission('staff_admin.read')
  );

DROP POLICY IF EXISTS user_perm_overrides_write ON public.user_permission_overrides;
CREATE POLICY user_perm_overrides_write ON public.user_permission_overrides
  FOR ALL TO authenticated
  USING (
    public.is_super_admin()
    OR (
      public.has_permission('staff_admin.write')
      AND user_id <> auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = user_permission_overrides.user_id
          AND r.is_staff_tier = true
          AND r.is_admin_tier = false
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.permissions perm
        WHERE perm.id = user_permission_overrides.permission_id
          AND perm.code IN ('admin_users.read', 'admin_users.write', 'staff_admin.write', 'settings.write')
      )
    )
  )
  WITH CHECK (
    public.is_super_admin()
    OR (
      public.has_permission('staff_admin.write')
      AND user_id <> auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.user_roles ur
        JOIN public.roles r ON r.id = ur.role_id
        WHERE ur.user_id = user_permission_overrides.user_id
          AND r.is_staff_tier = true
          AND r.is_admin_tier = false
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.permissions perm
        WHERE perm.id = user_permission_overrides.permission_id
          AND perm.code IN ('admin_users.read', 'admin_users.write', 'staff_admin.write', 'settings.write')
      )
    )
  );

-- Update roles, permissions, role_permissions, user_roles SELECT so staff can read their own role/permissions cleanly
DROP POLICY IF EXISTS roles_select_admin ON public.roles;
CREATE POLICY roles_select_admin ON public.roles
  FOR SELECT TO authenticated
  USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS permissions_select_admin ON public.permissions;
CREATE POLICY permissions_select_admin ON public.permissions
  FOR SELECT TO authenticated
  USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS role_permissions_select_admin ON public.role_permissions;
CREATE POLICY role_permissions_select_admin ON public.role_permissions
  FOR SELECT TO authenticated
  USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS user_roles_select_policy ON public.user_roles;
CREATE POLICY user_roles_select_policy ON public.user_roles
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_permission('admin_users.read')
    OR public.has_permission('staff_admin.read')
  );

DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
CREATE POLICY profiles_select_policy ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.has_permission('customers.read')
    OR public.has_permission('admin_users.read')
    OR public.has_permission('staff_admin.read')
  );

DROP POLICY IF EXISTS profiles_update_self_or_admin ON public.profiles;
CREATE POLICY profiles_update_self_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    id = auth.uid()
    OR public.has_permission('customers.write')
    OR public.has_permission('staff_admin.write')
    OR public.is_super_admin()
  )
  WITH CHECK (
    id = auth.uid()
    OR public.has_permission('customers.write')
    OR public.has_permission('staff_admin.write')
    OR public.is_super_admin()
  );

-- Notifications: allow active staff & admins to read/update their own or role-targeted notifications
DROP POLICY IF EXISTS notifications_admin_select ON public.notifications;
CREATE POLICY notifications_admin_select ON public.notifications
  FOR SELECT TO authenticated
  USING (
    public.is_staff_or_admin() AND (
      recipient_user_id = auth.uid()
      OR (recipient_user_id IS NULL AND (target_role_code IS NULL OR target_role_code = public.current_user_role_code()))
    )
  );

DROP POLICY IF EXISTS notifications_admin_update ON public.notifications;
CREATE POLICY notifications_admin_update ON public.notifications
  FOR UPDATE TO authenticated
  USING (public.is_staff_or_admin() AND (recipient_user_id = auth.uid() OR recipient_user_id IS NULL))
  WITH CHECK (public.is_staff_or_admin() AND (recipient_user_id = auth.uid() OR recipient_user_id IS NULL));

DROP POLICY IF EXISTS notifications_admin_insert ON public.notifications;
CREATE POLICY notifications_admin_insert ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_or_admin());

-- Audit logs: Admins with audit.read see all; Staff see ONLY their own actor_id activity!
DROP POLICY IF EXISTS audit_logs_admin_select ON public.audit_logs;
CREATE POLICY audit_logs_admin_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    public.has_permission('audit.read')
    OR (public.is_staff_or_admin() AND actor_id = auth.uid())
  );

-- Staff Tasks & Comments
DROP POLICY IF EXISTS staff_tasks_select ON public.staff_tasks;
CREATE POLICY staff_tasks_select ON public.staff_tasks
  FOR SELECT TO authenticated
  USING (
    public.has_permission('tasks.manage')
    OR public.has_permission('staff_admin.read')
    OR (public.has_permission('tasks.read') AND assigned_to = auth.uid())
  );

DROP POLICY IF EXISTS staff_tasks_insert ON public.staff_tasks;
CREATE POLICY staff_tasks_insert ON public.staff_tasks
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('tasks.manage') OR public.is_admin_or_super());

DROP POLICY IF EXISTS staff_tasks_update ON public.staff_tasks;
CREATE POLICY staff_tasks_update ON public.staff_tasks
  FOR UPDATE TO authenticated
  USING (
    public.has_permission('tasks.manage')
    OR public.is_admin_or_super()
    OR (public.has_permission('tasks.write') AND assigned_to = auth.uid())
  )
  WITH CHECK (
    public.has_permission('tasks.manage')
    OR public.is_admin_or_super()
    OR (public.has_permission('tasks.write') AND assigned_to = auth.uid())
  );

DROP POLICY IF EXISTS staff_task_comments_select ON public.staff_task_comments;
CREATE POLICY staff_task_comments_select ON public.staff_task_comments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.staff_tasks t
      WHERE t.id = task_id
        AND (t.assigned_to = auth.uid() OR public.has_permission('tasks.manage') OR public.is_admin_or_super())
    )
  );

DROP POLICY IF EXISTS staff_task_comments_insert ON public.staff_task_comments;
CREATE POLICY staff_task_comments_insert ON public.staff_task_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.staff_tasks t
      WHERE t.id = task_id
        AND (
          (t.assigned_to = auth.uid() AND public.has_permission('tasks.write'))
          OR public.has_permission('tasks.manage')
          OR public.is_admin_or_super()
        )
    )
  );

-- Support Tickets & Messages
DROP POLICY IF EXISTS support_tickets_select ON public.support_tickets;
CREATE POLICY support_tickets_select ON public.support_tickets
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.has_permission('support.read')
  );

DROP POLICY IF EXISTS support_tickets_insert ON public.support_tickets;
CREATE POLICY support_tickets_insert ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    OR public.has_permission('support.write')
  );

DROP POLICY IF EXISTS support_tickets_update ON public.support_tickets;
CREATE POLICY support_tickets_update ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (public.has_permission('support.write') OR public.has_permission('support.assign'))
  WITH CHECK (public.has_permission('support.write') OR public.has_permission('support.assign'));

DROP POLICY IF EXISTS support_ticket_messages_select ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_select ON public.support_ticket_messages
  FOR SELECT TO authenticated
  USING (
    public.has_permission('support.read')
    OR (
      is_internal_note = false
      AND EXISTS (
        SELECT 1 FROM public.support_tickets st
        WHERE st.id = ticket_id AND st.customer_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS support_ticket_messages_insert ON public.support_ticket_messages;
CREATE POLICY support_ticket_messages_insert ON public.support_ticket_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (
      public.has_permission('support.write')
      OR (
        is_internal_note = false
        AND EXISTS (
          SELECT 1 FROM public.support_tickets st
          WHERE st.id = ticket_id AND st.customer_id = auth.uid()
        )
      )
    )
  );

-- Shipments & Shipment Events
DROP POLICY IF EXISTS shipments_select ON public.shipments;
CREATE POLICY shipments_select ON public.shipments
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('delivery.read') AND assigned_delivery_staff_id = auth.uid())
    OR public.has_permission('delivery.assign')
    OR public.has_permission('orders.read')
  );

DROP POLICY IF EXISTS shipments_insert ON public.shipments;
CREATE POLICY shipments_insert ON public.shipments
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('delivery.assign') OR public.is_admin_or_super());

DROP POLICY IF EXISTS shipments_update ON public.shipments;
CREATE POLICY shipments_update ON public.shipments
  FOR UPDATE TO authenticated
  USING (public.has_permission('delivery.assign') OR public.is_admin_or_super())
  WITH CHECK (public.has_permission('delivery.assign') OR public.is_admin_or_super());

DROP POLICY IF EXISTS shipment_events_select ON public.shipment_events;
CREATE POLICY shipment_events_select ON public.shipment_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.shipments s
      WHERE s.id = shipment_id
        AND (
          (public.has_permission('delivery.read') AND s.assigned_delivery_staff_id = auth.uid())
          OR public.has_permission('delivery.assign')
          OR public.has_permission('orders.read')
        )
    )
  );

-- ============================================================================
-- SECTION 5: VERIFICATION QUERIES (RUN AFTER EXECUTION)
-- ============================================================================
-- SELECT code, name, is_admin_tier, is_staff_tier FROM public.roles ORDER BY is_admin_tier DESC, is_staff_tier DESC, code;
-- SELECT tablename, rowsecurity FROM pg_tables
-- WHERE schemaname = 'public'
--   AND tablename IN ('user_permission_overrides', 'staff_tasks', 'staff_task_comments', 'support_tickets', 'support_ticket_messages', 'shipments', 'shipment_events')
-- ORDER BY tablename;
-- ============================================================================


-- === SOURCE: database_phase4_delivery_migration.sql ===
-- ============================================================================
-- TRENZO — PHASE 4: COMPLETE END-TO-END DELIVERY & SHIPMENT TRACKING MIGRATION
-- Target: Supabase PostgreSQL (idempotent; safe to run after Phase 1-3 scripts)
-- Adds:
--   1. Delivery proof/failure/COD columns on public.shipments
--   2. Customer RLS policies so buyers can track shipments & shipment_events
--      for their own orders
--   3. create_shipment_safe() & reassign_shipment_staff() trusted RPCs
--   4. Enhanced update_shipment_status_safe() that records shipment_events,
--      COD collection, failure reasons, and automatically syncs parent
--      orders.status + order_status_history + payment_status
--   5. Enhanced get_my_assigned_deliveries() returning order totals, payment
--      status, assigned driver details, COD state, and failure reasons
-- ============================================================================

-- 1. Extend public.shipments safely
ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS proof_note text,
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS cod_collected boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cod_collected_at timestamptz;

-- 2. Customer + Staff/Admin RLS policies on shipments and shipment_events
DROP POLICY IF EXISTS shipments_select ON public.shipments;
CREATE POLICY shipments_select ON public.shipments
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('delivery.read') AND assigned_delivery_staff_id = auth.uid())
    OR public.has_permission('delivery.assign')
    OR public.has_permission('orders.read')
    OR public.is_admin_or_super()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND o.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS shipment_events_select ON public.shipment_events;
CREATE POLICY shipment_events_select ON public.shipment_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.shipments s
      JOIN public.orders o ON o.id = s.order_id
      WHERE s.id = shipment_id
        AND (
          (public.has_permission('delivery.read') AND s.assigned_delivery_staff_id = auth.uid())
          OR public.has_permission('delivery.assign')
          OR public.has_permission('orders.read')
          OR public.is_admin_or_super()
          OR o.customer_id = auth.uid()
        )
    )
  );

-- 3. Trusted Shipment Creation RPC (records initial shipment_events + audit + notification)
DROP FUNCTION IF EXISTS public.create_shipment_safe(uuid, uuid, text, text);
CREATE OR REPLACE FUNCTION public.create_shipment_safe(
  p_order_id uuid,
  p_assigned_delivery_staff_id uuid DEFAULT NULL,
  p_tracking_code text DEFAULT NULL,
  p_carrier_name text DEFAULT 'Trenzo Fleet'
)
RETURNS public.shipments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_ship public.shipments;
  v_tracking text;
  v_carrier text;
BEGIN
  IF NOT (public.has_permission('delivery.assign') OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Unauthorized: missing delivery.assign permission.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF v_order.status IN ('cancelled', 'returned') THEN
    RAISE EXCEPTION 'Cannot create shipment for a % order.', v_order.status;
  END IF;

  v_tracking := upper(NULLIF(trim(COALESCE(p_tracking_code, '')), ''));
  IF v_tracking IS NULL THEN
    v_tracking := 'TRZ-SHP-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  END IF;

  v_carrier := COALESCE(NULLIF(trim(COALESCE(p_carrier_name, '')), ''), 'Trenzo Fleet');

  INSERT INTO public.shipments (
    order_id,
    assigned_delivery_staff_id,
    tracking_code,
    carrier_name,
    status,
    created_by
  ) VALUES (
    p_order_id,
    p_assigned_delivery_staff_id,
    v_tracking,
    v_carrier,
    'pending',
    auth.uid()
  )
  RETURNING * INTO v_ship;

  INSERT INTO public.shipment_events (shipment_id, from_status, to_status, note, actor_id)
  VALUES (
    v_ship.id,
    NULL,
    'pending',
    format('Shipment created under %s', v_carrier),
    auth.uid()
  );

  IF p_assigned_delivery_staff_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_user_id, title, message, severity, entity_type, entity_id, action_url)
    VALUES (
      p_assigned_delivery_staff_id,
      'Delivery Assigned',
      format('Shipment %s for order %s assigned to you.', v_tracking, v_order.order_number),
      'info',
      'shipment',
      v_ship.id,
      '/staff/deliveries'
    );
  END IF;

  PERFORM public.log_admin_activity(
    'shipment.created',
    'shipment',
    v_ship.id::text,
    jsonb_build_object(
      'order_id', p_order_id,
      'order_number', v_order.order_number,
      'tracking_code', v_tracking,
      'assigned_delivery_staff_id', p_assigned_delivery_staff_id
    )
  );

  RETURN v_ship;
END;
$$;

-- 4. Reassign Delivery Staff RPC
DROP FUNCTION IF EXISTS public.reassign_shipment_staff(uuid, uuid);
CREATE OR REPLACE FUNCTION public.reassign_shipment_staff(
  p_shipment_id uuid,
  p_assigned_delivery_staff_id uuid DEFAULT NULL
)
RETURNS public.shipments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ship public.shipments;
  v_order public.orders;
BEGIN
  IF NOT (public.has_permission('delivery.assign') OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Unauthorized: missing delivery.assign permission.';
  END IF;

  UPDATE public.shipments
  SET assigned_delivery_staff_id = p_assigned_delivery_staff_id
  WHERE id = p_shipment_id
  RETURNING * INTO v_ship;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shipment not found.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_ship.order_id;

  IF p_assigned_delivery_staff_id IS NOT NULL THEN
    INSERT INTO public.notifications (recipient_user_id, title, message, severity, entity_type, entity_id, action_url)
    VALUES (
      p_assigned_delivery_staff_id,
      'Delivery Assigned',
      format('Shipment %s for order %s assigned to you.', v_ship.tracking_code, COALESCE(v_order.order_number, v_ship.order_id::text)),
      'info',
      'shipment',
      v_ship.id,
      '/staff/deliveries'
    );
  END IF;

  PERFORM public.log_admin_activity(
    'shipment.reassigned',
    'shipment',
    v_ship.id::text,
    jsonb_build_object(
      'tracking_code', v_ship.tracking_code,
      'assigned_delivery_staff_id', p_assigned_delivery_staff_id
    )
  );

  RETURN v_ship;
END;
$$;

-- 5. Enhanced Atomic Shipment Status RPC (syncs orders.status, order_status_history, COD payment_status)
DROP FUNCTION IF EXISTS public.update_shipment_status_safe(uuid, public.shipment_status_enum, text);
DROP FUNCTION IF EXISTS public.update_shipment_status_safe(uuid, public.shipment_status_enum, text, text, boolean);
CREATE OR REPLACE FUNCTION public.update_shipment_status_safe(
  p_shipment_id uuid,
  p_new_status public.shipment_status_enum,
  p_note text DEFAULT NULL,
  p_failure_reason text DEFAULT NULL,
  p_cod_collected boolean DEFAULT NULL
)
RETURNS public.shipments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ship public.shipments;
  v_old public.shipment_status_enum;
  v_order public.orders;
  v_note_clean text;
  v_failure_clean text;
  v_target_order_status public.order_status_enum;
BEGIN
  IF NOT (
    public.has_permission('delivery.write')
    OR public.has_permission('delivery.assign')
    OR public.is_admin_or_super()
  ) THEN
    RAISE EXCEPTION 'Unauthorized: missing delivery update permission.';
  END IF;

  SELECT * INTO v_ship FROM public.shipments WHERE id = p_shipment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shipment not found.';
  END IF;

  IF NOT (
    v_ship.assigned_delivery_staff_id = auth.uid()
    OR public.has_permission('delivery.assign')
    OR public.is_admin_or_super()
  ) THEN
    RAISE EXCEPTION 'Unauthorized: shipment is not assigned to you.';
  END IF;

  v_old := v_ship.status;
  v_note_clean := NULLIF(trim(COALESCE(p_note, '')), '');
  v_failure_clean := NULLIF(trim(COALESCE(p_failure_reason, '')), '');

  IF p_new_status = 'failed_attempt' AND v_failure_clean IS NULL AND v_note_clean IS NULL THEN
    RAISE EXCEPTION 'Provide a failure reason or delivery remark for a failed delivery attempt.';
  END IF;

  UPDATE public.shipments
  SET status = p_new_status,
      delivery_notes = COALESCE(v_note_clean, delivery_notes),
      proof_note = CASE
        WHEN p_new_status = 'delivered' THEN COALESCE(v_note_clean, proof_note)
        ELSE proof_note
      END,
      failure_reason = CASE
        WHEN p_new_status = 'failed_attempt' THEN COALESCE(v_failure_clean, v_note_clean, failure_reason)
        WHEN p_new_status = 'delivered' THEN NULL
        ELSE failure_reason
      END,
      cod_collected = COALESCE(p_cod_collected, cod_collected),
      cod_collected_at = CASE
        WHEN COALESCE(p_cod_collected, false) = true AND cod_collected_at IS NULL THEN timezone('utc', now())
        ELSE cod_collected_at
      END,
      dispatched_at = CASE
        WHEN p_new_status IN ('dispatched', 'in_transit', 'out_for_delivery', 'delivered') AND dispatched_at IS NULL
          THEN timezone('utc', now())
        ELSE dispatched_at
      END,
      delivered_at = CASE
        WHEN p_new_status = 'delivered' THEN COALESCE(delivered_at, timezone('utc', now()))
        ELSE delivered_at
      END
  WHERE id = p_shipment_id
  RETURNING * INTO v_ship;

  IF v_old IS DISTINCT FROM p_new_status OR v_note_clean IS NOT NULL OR v_failure_clean IS NOT NULL THEN
    INSERT INTO public.shipment_events (shipment_id, from_status, to_status, note, actor_id)
    VALUES (
      p_shipment_id,
      v_old,
      p_new_status,
      COALESCE(
        CASE
          WHEN p_new_status = 'failed_attempt' AND v_failure_clean IS NOT NULL
            THEN COALESCE(v_failure_clean || COALESCE(' — ' || v_note_clean, ''), v_failure_clean)
          ELSE v_note_clean
        END,
        format('Status updated to %s', replace(p_new_status::text, '_', ' '))
      ),
      auth.uid()
    );
  END IF;

  -- Sync parent order status & COD settlement cleanly
  SELECT * INTO v_order FROM public.orders WHERE id = v_ship.order_id FOR UPDATE;
  IF FOUND THEN
    v_target_order_status := NULL;

    IF p_new_status IN ('dispatched', 'in_transit', 'out_for_delivery')
       AND v_order.status IN ('pending', 'confirmed', 'processing') THEN
      v_target_order_status := 'shipped';
    ELSIF p_new_status = 'delivered'
       AND v_order.status IN ('pending', 'confirmed', 'processing', 'shipped') THEN
      v_target_order_status := 'delivered';
    ELSIF p_new_status = 'returned'
       AND v_order.status IN ('shipped', 'delivered') THEN
      v_target_order_status := 'returned';
    END IF;

    IF v_target_order_status IS NOT NULL AND v_target_order_status IS DISTINCT FROM v_order.status THEN
      UPDATE public.orders
      SET status = v_target_order_status,
          payment_status = CASE
            WHEN p_new_status = 'delivered'
             AND COALESCE(p_cod_collected, false) = true
             AND payment_status IN ('pending', 'authorized')
              THEN 'paid'::public.payment_status_enum
            ELSE payment_status
          END
      WHERE id = v_order.id;

      INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
      VALUES (
        v_order.id,
        v_order.status,
        v_target_order_status,
        auth.uid(),
        format('Synced from shipment %s (%s)', v_ship.tracking_code, replace(p_new_status::text, '_', ' '))
      );
    ELSIF p_new_status = 'delivered'
      AND COALESCE(p_cod_collected, false) = true
      AND v_order.payment_status IN ('pending', 'authorized') THEN
      UPDATE public.orders
      SET payment_status = 'paid'::public.payment_status_enum
      WHERE id = v_order.id;
    END IF;
  END IF;

  PERFORM public.log_admin_activity(
    'shipment.status_updated',
    'shipment',
    p_shipment_id::text,
    jsonb_build_object(
      'tracking_code', v_ship.tracking_code,
      'from', v_old,
      'to', p_new_status,
      'cod_collected', v_ship.cod_collected
    )
  );

  RETURN v_ship;
END;
$$;

-- 6. Enhanced Scoped Delivery Queue RPC
DROP FUNCTION IF EXISTS public.get_my_assigned_deliveries();
CREATE OR REPLACE FUNCTION public.get_my_assigned_deliveries()
RETURNS TABLE (
  shipment_id uuid,
  order_id uuid,
  order_number text,
  order_status public.order_status_enum,
  payment_status public.payment_status_enum,
  grand_total numeric,
  tracking_code text,
  carrier_name text,
  shipment_status public.shipment_status_enum,
  delivery_notes text,
  proof_note text,
  failure_reason text,
  cod_collected boolean,
  assigned_delivery_staff_id uuid,
  assigned_staff_name text,
  assigned_staff_email text,
  recipient_name text,
  recipient_phone text,
  delivery_address jsonb,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    s.id AS shipment_id,
    o.id AS order_id,
    o.order_number,
    o.status AS order_status,
    o.payment_status,
    o.grand_total,
    s.tracking_code,
    s.carrier_name,
    s.status AS shipment_status,
    s.delivery_notes,
    s.proof_note,
    s.failure_reason,
    s.cod_collected,
    s.assigned_delivery_staff_id,
    ap.full_name AS assigned_staff_name,
    ap.email AS assigned_staff_email,
    o.shipping_address_snapshot ->> 'recipient_name' AS recipient_name,
    o.shipping_address_snapshot ->> 'phone' AS recipient_phone,
    o.shipping_address_snapshot AS delivery_address,
    s.dispatched_at,
    s.delivered_at,
    s.created_at,
    s.updated_at
  FROM public.shipments s
  JOIN public.orders o ON o.id = s.order_id
  LEFT JOIN public.profiles ap ON ap.id = s.assigned_delivery_staff_id
  WHERE (
    public.has_permission('delivery.read')
    OR public.has_permission('delivery.assign')
    OR public.is_admin_or_super()
  )
    AND (
      s.assigned_delivery_staff_id = auth.uid()
      OR public.has_permission('delivery.assign')
      OR public.is_admin_or_super()
    )
  ORDER BY s.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION public.create_shipment_safe(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_shipment_safe(uuid, uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reassign_shipment_staff(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reassign_shipment_staff(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.update_shipment_status_safe(uuid, public.shipment_status_enum, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_shipment_status_safe(uuid, public.shipment_status_enum, text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_assigned_deliveries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_assigned_deliveries() TO authenticated;


-- === SOURCE: database_phase5_payments_gst_invoices.sql ===
-- ============================================================================
-- TRENZO — PHASE 5: RAZORPAY PAYMENTS, GST ENGINE, INVOICES & PRODUCTION CONFIG
-- Target: Supabase PostgreSQL (additive & idempotent after Phases 1–4 SQL)
-- IMPORTANT: Does NOT drop or reset existing tables, enums, or historical orders.
-- ============================================================================

-- 1. Additive columns on public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'cod',
  ADD COLUMN IF NOT EXISTS razorpay_order_id text,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS tax_mode text NOT NULL DEFAULT 'exclusive',
  ADD COLUMN IF NOT EXISTS taxable_amount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cgst_total numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sgst_total numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS igst_total numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shipping_tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS business_state_snapshot text,
  ADD COLUMN IF NOT EXISTS place_of_supply_state text,
  ADD COLUMN IF NOT EXISTS stock_state text NOT NULL DEFAULT 'deducted',
  ADD COLUMN IF NOT EXISTS cod_collected_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cod_collected_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_payment_method_check') THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_payment_method_check
      CHECK (payment_method IN ('razorpay', 'cod'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_tax_mode_check') THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_tax_mode_check
      CHECK (tax_mode IN ('exclusive', 'inclusive'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_stock_state_check') THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_stock_state_check
      CHECK (stock_state IN ('reserved', 'deducted', 'released'));
  END IF;
END
$$;

-- 2. Additive snapshot columns on public.order_items
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS taxable_value numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_mode_snapshot text NOT NULL DEFAULT 'exclusive';

-- 3. Additive non-secret Business, GST, Invoice, Gateway & Email Settings on public.website_settings
ALTER TABLE public.website_settings
  ADD COLUMN IF NOT EXISTS platform_state text,
  ADD COLUMN IF NOT EXISTS platform_state_code text,
  ADD COLUMN IF NOT EXISTS platform_pan text,
  ADD COLUMN IF NOT EXISTS gst_pricing_mode text NOT NULL DEFAULT 'inclusive',
  ADD COLUMN IF NOT EXISTS shipping_tax_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shipping_gst_rate numeric(5,2) NOT NULL DEFAULT 18,
  ADD COLUMN IF NOT EXISTS shipping_sac_code text NOT NULL DEFAULT '996812',
  ADD COLUMN IF NOT EXISTS invoice_prefix text NOT NULL DEFAULT 'TRZ',
  ADD COLUMN IF NOT EXISTS invoice_next_seq integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS invoice_fy_aware boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS invoice_generation_event text NOT NULL DEFAULT 'payment_confirmed',
  ADD COLUMN IF NOT EXISTS invoice_terms text DEFAULT 'Subject to jurisdiction of registered business location. Computer-generated tax invoice.',
  ADD COLUMN IF NOT EXISTS razorpay_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS razorpay_mode text NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS razorpay_key_id_public text,
  ADD COLUMN IF NOT EXISTS razorpay_secret_configured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS razorpay_webhook_configured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cod_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_confirm_paid_orders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS supported_payment_methods text[] NOT NULL DEFAULT ARRAY['upi','qr_code','card','netbanking','wallet']::text[],
  ADD COLUMN IF NOT EXISTS smtp_provider text DEFAULT 'custom',
  ADD COLUMN IF NOT EXISTS smtp_host text,
  ADD COLUMN IF NOT EXISTS smtp_port integer DEFAULT 587,
  ADD COLUMN IF NOT EXISTS smtp_sender_name text DEFAULT 'TRENZO',
  ADD COLUMN IF NOT EXISTS smtp_sender_email text,
  ADD COLUMN IF NOT EXISTS smtp_secret_configured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notify_order_confirmation boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_payment_confirmation boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_payment_failed boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_refund_status boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notify_invoice_ready boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'website_settings_gst_mode_check') THEN
    ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_gst_mode_check
      CHECK (gst_pricing_mode IN ('exclusive', 'inclusive'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'website_settings_inv_event_check') THEN
    ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_inv_event_check
      CHECK (invoice_generation_event IN ('payment_confirmed', 'order_dispatched', 'order_delivered'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'website_settings_rzp_mode_check') THEN
    ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_rzp_mode_check
      CHECK (razorpay_mode IN ('test', 'live'));
  END IF;
END
$$;

-- 4. New Tables: payments, payment_attempts, refunds, webhook_events, invoices
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'razorpay' CHECK (provider IN ('razorpay', 'cod')),
  razorpay_order_id text,
  razorpay_qr_id text,
  razorpay_payment_id text,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  refunded_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  payment_method text,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'authorized', 'paid', 'failed', 'cancelled', 'refunded', 'partially_refunded')
  ),
  signature_verified boolean NOT NULL DEFAULT false,
  captured_at timestamptz,
  provider_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS razorpay_qr_id text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_rzp_order_unique
  ON public.payments(razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_rzp_qr_unique
  ON public.payments(razorpay_qr_id) WHERE razorpay_qr_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_rzp_payment_unique
  ON public.payments(razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_order_id ON public.payments(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_customer_status ON public.payments(customer_id, status);

CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  payment_id uuid REFERENCES public.payments(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL CHECK (attempt_number >= 1),
  razorpay_order_id text,
  razorpay_qr_id text,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  status text NOT NULL DEFAULT 'created' CHECK (
    status IN ('created', 'pending', 'authorized', 'paid', 'failed', 'cancelled')
  ),
  failure_code text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  completed_at timestamptz,
  CONSTRAINT payment_attempts_order_attempt_unique UNIQUE (order_id, attempt_number)
);

ALTER TABLE public.payment_attempts ADD COLUMN IF NOT EXISTS razorpay_qr_id text;
CREATE INDEX IF NOT EXISTS idx_payment_attempts_rzp_order ON public.payment_attempts(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_rzp_qr ON public.payment_attempts(razorpay_qr_id);

CREATE TABLE IF NOT EXISTS public.refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  razorpay_refund_id text UNIQUE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  reason text,
  initiated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider_reference jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  processed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_refunds_order_id ON public.refunds(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refunds_payment_id ON public.refunds(payment_id);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'razorpay',
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  razorpay_order_id text,
  razorpay_payment_id text,
  processing_status text NOT NULL DEFAULT 'received' CHECK (
    processing_status IN ('received', 'processed', 'ignored', 'failed')
  ),
  retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  error_message text,
  received_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  processed_at timestamptz,
  CONSTRAINT webhook_events_provider_event_unique UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_type_status ON public.webhook_events(event_type, processing_status, received_at DESC);

CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  invoice_number text NOT NULL UNIQUE,
  financial_year text NOT NULL,
  invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  invoice_status text NOT NULL DEFAULT 'issued' CHECK (invoice_status IN ('issued', 'cancelled', 'credit_note')),
  trigger_event text NOT NULL DEFAULT 'payment_confirmed',
  business_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  customer_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  items_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  tax_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  subtotal_amount numeric(12,2) NOT NULL DEFAULT 0,
  discount_amount numeric(12,2) NOT NULL DEFAULT 0,
  taxable_amount numeric(12,2) NOT NULL DEFAULT 0,
  cgst_total numeric(12,2) NOT NULL DEFAULT 0,
  sgst_total numeric(12,2) NOT NULL DEFAULT 0,
  igst_total numeric(12,2) NOT NULL DEFAULT 0,
  shipping_amount numeric(12,2) NOT NULL DEFAULT 0,
  shipping_tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  tax_total numeric(12,2) NOT NULL DEFAULT 0,
  grand_total numeric(12,2) NOT NULL DEFAULT 0,
  currency char(3) NOT NULL DEFAULT 'INR',
  storage_ref text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Updated-at triggers on mutable financial tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['payments', 'refunds']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END
$$;

-- Protect immutable financial snapshots on issued invoices
CREATE OR REPLACE FUNCTION public.protect_invoice_snapshots()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Invoices cannot be deleted once issued; cancel or issue a credit note instead.';
  END IF;
  IF OLD.invoice_number IS DISTINCT FROM NEW.invoice_number
     OR OLD.order_id IS DISTINCT FROM NEW.order_id
     OR OLD.grand_total IS DISTINCT FROM NEW.grand_total
     OR OLD.items_snapshot IS DISTINCT FROM NEW.items_snapshot
     OR OLD.business_snapshot IS DISTINCT FROM NEW.business_snapshot
     OR OLD.tax_snapshot IS DISTINCT FROM NEW.tax_snapshot THEN
    RAISE EXCEPTION 'Historical invoice snapshots are immutable.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invoices_immutable ON public.invoices;
CREATE TRIGGER trg_invoices_immutable
  BEFORE UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.protect_invoice_snapshots();

-- 5. Seed New Permissions
INSERT INTO public.permissions (code, module, description)
VALUES
  ('payments.read', 'finance', 'View Razorpay transactions, payment attempts, and webhook logs'),
  ('payments.refund', 'finance', 'Initiate and manage Razorpay refunds'),
  ('invoices.read', 'finance', 'View and download customer tax invoices'),
  ('invoices.write', 'finance', 'Generate or cancel tax invoices')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN ('payments.read', 'payments.refund', 'invoices.read', 'invoices.write')
WHERE r.code IN ('super_admin', 'admin')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN ('invoices.read')
WHERE r.code IN ('operations_manager', 'order_staff')
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 6. Indian Financial Year Helper (Apr 1 - Mar 31)
CREATE OR REPLACE FUNCTION public.get_indian_financial_year(p_date date DEFAULT CURRENT_DATE)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_year integer := EXTRACT(YEAR FROM p_date)::integer;
  v_month integer := EXTRACT(MONTH FROM p_date)::integer;
  v_start integer;
  v_end integer;
BEGIN
  IF v_month >= 4 THEN
    v_start := v_year;
    v_end := (v_year + 1) % 100;
  ELSE
    v_start := v_year - 1;
    v_end := v_year % 100;
  END IF;
  RETURN format('%s-%s', v_start, lpad(v_end::text, 2, '0'));
END;
$$;

-- 7. Shared Checkout Pricing, Tax & Eligibility Preview RPC
--    Ensures Checkout UI matches place_customer_order() down to the paise.
CREATE OR REPLACE FUNCTION public.calculate_order_pricing_preview(
  p_address_id uuid,
  p_coupon_code text DEFAULT NULL,
  p_payment_method text DEFAULT 'razorpay'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_address public.customer_addresses;
  v_cart public.carts;
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_item record;
  v_balance public.inventory_balances;
  v_items jsonb := '[]'::jsonb;
  v_tax_mode text;
  v_subtotal numeric(12,2) := 0;
  v_discount_total numeric(12,2) := 0;
  v_coupon_res jsonb;
  v_coupon_applied text := NULL;
  v_pincode_rec public.serviceable_pincodes;
  v_ship_rule public.shipping_rules;
  v_prior_orders integer := 0;
  v_shipping_base numeric(12,2) := 0;
  v_shipping_tax numeric(12,2) := 0;
  v_shipping_cgst numeric(12,2) := 0;
  v_shipping_sgst numeric(12,2) := 0;
  v_shipping_igst numeric(12,2) := 0;
  v_business_state text := '';
  v_customer_state text := '';
  v_is_intra boolean := false;
  v_idx integer := 0;
  v_count integer := 0;
  v_alloc_discount numeric(12,2);
  v_remaining_discount numeric(12,2);
  v_line_gross numeric(12,2);
  v_line_net numeric(12,2);
  v_line_taxable numeric(12,2);
  v_line_tax numeric(12,2);
  v_line_cgst numeric(12,2);
  v_line_sgst numeric(12,2);
  v_line_igst numeric(12,2);
  v_line_total numeric(12,2);
  v_taxable_total numeric(12,2) := 0;
  v_cgst_total numeric(12,2) := 0;
  v_sgst_total numeric(12,2) := 0;
  v_igst_total numeric(12,2) := 0;
  v_tax_total numeric(12,2) := 0;
  v_grand_total numeric(12,2) := 0;
  v_tax_rate numeric(5,2);
  v_hsn_sac text;
  v_cod_allowed boolean := false;
  v_days_min integer;
  v_days_max integer;
  v_raw_lines jsonb := '[]'::jsonb;
  v_line jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_address FROM public.customer_addresses WHERE id = p_address_id AND user_id = v_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected delivery address is invalid.';
  END IF;

  SELECT * INTO v_cart FROM public.carts WHERE user_id = v_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Your shopping cart is empty.';
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  v_tax_mode := COALESCE(v_settings.gst_pricing_mode, 'inclusive');
  v_business_state := lower(trim(COALESCE(v_settings.platform_state, '')));
  v_customer_state := lower(trim(COALESCE(v_address.state, '')));
  v_is_intra := (v_business_state <> '' AND v_customer_state <> '' AND v_business_state = v_customer_state);

  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;

  -- Pass 1: Collect live active prices, HSN & GST rates
  FOR v_item IN
    SELECT
      ci.quantity,
      ci.product_id,
      ci.variant_id,
      p.title AS product_title,
      p.sku AS product_sku,
      p.mrp AS product_mrp,
      p.selling_price AS product_price,
      p.seller_id,
      p.tax_category_id,
      p.status AS product_status,
      p.moderation_status,
      p.is_archived AS product_archived,
      pv.sku AS variant_sku,
      pv.variant_name,
      pv.mrp AS variant_mrp,
      pv.selling_price AS variant_price,
      pv.is_active AS variant_active,
      pv.is_archived AS variant_archived
    FROM public.cart_items ci
    JOIN public.products p ON p.id = ci.product_id
    LEFT JOIN public.product_variants pv ON pv.id = ci.variant_id
    WHERE ci.cart_id = v_cart.id
    ORDER BY ci.created_at
  LOOP
    IF v_item.product_status <> 'active' OR v_item.moderation_status <> 'approved' OR v_item.product_archived THEN
      RAISE EXCEPTION 'Product "%" is currently unavailable.', v_item.product_title;
    END IF;
    IF v_item.variant_id IS NULL AND EXISTS (
      SELECT 1 FROM public.product_variants pv_req
      WHERE pv_req.product_id = v_item.product_id AND pv_req.is_active = true AND pv_req.is_archived = false
    ) THEN
      RAISE EXCEPTION 'Please select an available variant for "%".', v_item.product_title;
    END IF;
    IF v_item.variant_id IS NOT NULL THEN
      IF NOT COALESCE(v_item.variant_active, false) OR COALESCE(v_item.variant_archived, false) THEN
        RAISE EXCEPTION 'Selected variant for "%" is unavailable.', v_item.product_title;
      END IF;
      IF v_default_loc_id IS NOT NULL THEN
        SELECT * INTO v_balance FROM public.inventory_balances
        WHERE variant_id = v_item.variant_id AND location_id = v_default_loc_id;
        IF NOT FOUND OR (v_balance.quantity_on_hand - v_balance.reserved_quantity) < v_item.quantity THEN
          RAISE EXCEPTION 'Insufficient stock for "% (%)"', v_item.product_title, v_item.variant_name;
        END IF;
      END IF;
    END IF;

    v_tax_rate := 0;
    v_hsn_sac := NULL;
    IF v_item.tax_category_id IS NOT NULL THEN
      SELECT tc.hsn_sac_code INTO v_hsn_sac FROM public.tax_categories tc WHERE tc.id = v_item.tax_category_id;
      SELECT tr.gst_percentage INTO v_tax_rate
      FROM public.tax_rates tr
      WHERE tr.tax_category_id = v_item.tax_category_id
        AND tr.is_active = true
        AND tr.effective_from <= CURRENT_DATE
        AND (tr.effective_to IS NULL OR tr.effective_to >= CURRENT_DATE)
      ORDER BY tr.effective_from DESC
      LIMIT 1;
      v_tax_rate := COALESCE(v_tax_rate, 0);
    END IF;

    v_line_gross := ROUND(COALESCE(v_item.variant_price, v_item.product_price) * v_item.quantity, 2);
    v_subtotal := v_subtotal + v_line_gross;
    v_count := v_count + 1;

    v_raw_lines := v_raw_lines || jsonb_build_object(
      'product_id', v_item.product_id,
      'variant_id', v_item.variant_id,
      'seller_id', v_item.seller_id,
      'product_title', v_item.product_title,
      'sku', COALESCE(v_item.variant_sku, v_item.product_sku, 'SKU-UNSET'),
      'variant_name', v_item.variant_name,
      'hsn_sac', v_hsn_sac,
      'quantity', v_item.quantity,
      'unit_mrp', COALESCE(v_item.variant_mrp, v_item.product_mrp),
      'unit_price', COALESCE(v_item.variant_price, v_item.product_price),
      'line_gross', v_line_gross,
      'gst_rate', v_tax_rate
    );
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Your shopping cart is empty.';
  END IF;

  -- Coupon validation
  IF p_coupon_code IS NOT NULL AND length(trim(p_coupon_code)) > 0 THEN
    v_coupon_res := public.validate_coupon_for_customer(p_coupon_code, v_subtotal);
    IF NOT COALESCE((v_coupon_res ->> 'valid')::boolean, false) THEN
      RAISE EXCEPTION '%', COALESCE(v_coupon_res ->> 'message', 'Invalid coupon.');
    END IF;
    v_discount_total := LEAST(v_subtotal, COALESCE((v_coupon_res ->> 'discount_amount')::numeric, 0));
    v_coupon_applied := v_coupon_res ->> 'code';
  END IF;

  -- Pass 2: Proportional coupon allocation & deterministic CGST/SGST vs IGST split
  v_remaining_discount := v_discount_total;
  FOR v_idx IN 0 .. (v_count - 1) LOOP
    v_line := v_raw_lines -> v_idx;
    v_line_gross := (v_line ->> 'line_gross')::numeric;
    v_tax_rate := (v_line ->> 'gst_rate')::numeric;

    IF v_idx = v_count - 1 THEN
      v_alloc_discount := v_remaining_discount;
    ELSIF v_subtotal > 0 THEN
      v_alloc_discount := ROUND((v_line_gross / v_subtotal) * v_discount_total, 2);
      v_alloc_discount := LEAST(v_alloc_discount, v_remaining_discount);
    ELSE
      v_alloc_discount := 0;
    END IF;
    v_remaining_discount := v_remaining_discount - v_alloc_discount;
    v_line_net := GREATEST(0, v_line_gross - v_alloc_discount);

    IF v_tax_mode = 'inclusive' THEN
      IF v_tax_rate > 0 THEN
        v_line_taxable := ROUND(v_line_net / (1.0 + (v_tax_rate / 100.0)), 2);
        v_line_tax := v_line_net - v_line_taxable;
      ELSE
        v_line_taxable := v_line_net;
        v_line_tax := 0;
      END IF;
      v_line_total := v_line_net;
    ELSE
      v_line_taxable := v_line_net;
      v_line_tax := ROUND((v_line_taxable * v_tax_rate) / 100.0, 2);
      v_line_total := v_line_taxable + v_line_tax;
    END IF;

    IF v_is_intra THEN
      v_line_cgst := ROUND(v_line_tax / 2.0, 2);
      v_line_sgst := v_line_tax - v_line_cgst;
      v_line_igst := 0;
    ELSE
      v_line_cgst := 0;
      v_line_sgst := 0;
      v_line_igst := v_line_tax;
    END IF;

    v_taxable_total := v_taxable_total + v_line_taxable;
    v_cgst_total := v_cgst_total + v_line_cgst;
    v_sgst_total := v_sgst_total + v_line_sgst;
    v_igst_total := v_igst_total + v_line_igst;
    v_tax_total := v_tax_total + v_line_tax;

    v_items := v_items || jsonb_build_object(
      'product_id', v_line -> 'product_id',
      'variant_id', v_line -> 'variant_id',
      'seller_id', v_line -> 'seller_id',
      'product_title', v_line ->> 'product_title',
      'sku', v_line ->> 'sku',
      'variant_name', v_line ->> 'variant_name',
      'hsn_sac', v_line ->> 'hsn_sac',
      'quantity', (v_line ->> 'quantity')::integer,
      'unit_mrp', (v_line ->> 'unit_mrp')::numeric,
      'unit_price', (v_line ->> 'unit_price')::numeric,
      'discount_amount', v_alloc_discount,
      'taxable_value', v_line_taxable,
      'gst_rate', v_tax_rate,
      'cgst_amount', v_line_cgst,
      'sgst_amount', v_line_sgst,
      'igst_amount', v_line_igst,
      'tax_amount', v_line_tax,
      'line_total', v_line_total
    );
  END LOOP;

  -- Pincode & Shipping evaluation
  SELECT * INTO v_pincode_rec FROM public.serviceable_pincodes WHERE pincode = v_address.pincode LIMIT 1;
  IF FOUND AND NOT v_pincode_rec.is_serviceable THEN
    RAISE EXCEPTION 'Delivery is currently unavailable for pincode %.', v_address.pincode;
  END IF;

  v_cod_allowed := COALESCE(v_settings.cod_enabled, true)
    AND (v_pincode_rec.id IS NULL OR (v_pincode_rec.is_serviceable AND COALESCE(v_pincode_rec.is_cod_available, true)));

  SELECT COUNT(*) INTO v_prior_orders
  FROM public.orders
  WHERE customer_id = v_user_id AND status NOT IN ('cancelled', 'returned');

  SELECT * INTO v_ship_rule
  FROM public.shipping_rules sr
  WHERE sr.is_active = true
    AND (sr.zone_id IS NULL OR sr.zone_id = v_pincode_rec.zone_id)
    AND (sr.min_order_value IS NULL OR v_subtotal >= sr.min_order_value)
    AND (sr.max_order_value IS NULL OR v_subtotal <= sr.max_order_value)
  ORDER BY (sr.zone_id IS NOT NULL) DESC, sr.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    IF v_ship_rule.first_order_free_enabled AND v_prior_orders = 0 THEN
      v_shipping_base := 0;
    ELSE
      v_shipping_base := COALESCE(v_ship_rule.charge_amount, 0);
    END IF;
    v_days_min := COALESCE(v_pincode_rec.estimated_days, v_ship_rule.estimated_days_min);
    v_days_max := COALESCE(v_pincode_rec.estimated_days, v_ship_rule.estimated_days_max, v_days_min);
  ELSE
    v_days_min := v_pincode_rec.estimated_days;
    v_days_max := v_pincode_rec.estimated_days;
  END IF;

  IF COALESCE(v_settings.shipping_tax_enabled, false) AND v_shipping_base > 0 AND COALESCE(v_settings.shipping_gst_rate, 0) > 0 THEN
    v_shipping_tax := ROUND((v_shipping_base * v_settings.shipping_gst_rate) / 100.0, 2);
    IF v_is_intra THEN
      v_shipping_cgst := ROUND(v_shipping_tax / 2.0, 2);
      v_shipping_sgst := v_shipping_tax - v_shipping_cgst;
      v_shipping_igst := 0;
    ELSE
      v_shipping_cgst := 0;
      v_shipping_sgst := 0;
      v_shipping_igst := v_shipping_tax;
    END IF;
    v_cgst_total := v_cgst_total + v_shipping_cgst;
    v_sgst_total := v_sgst_total + v_shipping_sgst;
    v_igst_total := v_igst_total + v_shipping_igst;
    v_tax_total := v_tax_total + v_shipping_tax;
  END IF;

  IF v_tax_mode = 'inclusive' THEN
    v_grand_total := GREATEST(0, ROUND((v_subtotal - v_discount_total) + v_shipping_base + v_shipping_tax, 2));
  ELSE
    v_grand_total := GREATEST(0, ROUND((v_subtotal - v_discount_total) + (v_tax_total - v_shipping_tax) + v_shipping_base + v_shipping_tax, 2));
  END IF;

  RETURN jsonb_build_object(
    'currency', 'INR',
    'tax_mode', v_tax_mode,
    'business_state', NULLIF(COALESCE(v_settings.platform_state, ''), ''),
    'place_of_supply_state', v_address.state,
    'is_intra_state', v_is_intra,
    'coupon_code', v_coupon_applied,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_total,
    'taxable_amount', v_taxable_total,
    'cgst_total', v_cgst_total,
    'sgst_total', v_sgst_total,
    'igst_total', v_igst_total,
    'shipping_amount', v_shipping_base,
    'shipping_tax_amount', v_shipping_tax,
    'tax_amount', v_tax_total,
    'grand_total', v_grand_total,
    'cod_allowed', v_cod_allowed,
    'razorpay_enabled', COALESCE(v_settings.razorpay_enabled, true),
    'estimated_days_min', v_days_min,
    'estimated_days_max', v_days_max,
    'items', v_items
  );
END;
$$;

-- 8. Sequential Invoice Generation RPC (Concurrency-safe, Immutable Snapshots)
CREATE OR REPLACE FUNCTION public.generate_invoice_for_order(
  p_order_id uuid,
  p_trigger_event text DEFAULT 'manual'
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.invoices;
  v_order public.orders;
  v_settings public.website_settings;
  v_customer public.profiles;
  v_items jsonb;
  v_seq integer;
  v_prefix text;
  v_fy text;
  v_inv_number text;
  v_inv public.invoices;
BEGIN
  SELECT * INTO v_existing FROM public.invoices WHERE order_id = p_order_id LIMIT 1;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found for invoice generation.';
  END IF;

  -- Authorization guard when called directly by an authenticated user
  IF auth.uid() IS NOT NULL AND current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    IF NOT (
      public.has_permission('invoices.write')
      OR public.has_permission('orders.write')
      OR public.has_permission('delivery.write')
      OR public.is_admin_or_super()
    ) THEN
      RAISE EXCEPTION 'Unauthorized: missing permission to issue invoice.';
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' FOR UPDATE;
  SELECT * INTO v_customer FROM public.profiles WHERE id = v_order.customer_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_title', oi.product_title_snapshot,
    'sku', oi.sku_snapshot,
    'variant_description', oi.variant_description_snapshot,
    'hsn_sac', oi.hsn_sac_snapshot,
    'quantity', oi.quantity,
    'unit_mrp', oi.unit_mrp,
    'unit_price', oi.unit_price,
    'discount_amount', oi.discount_amount,
    'taxable_value', oi.taxable_value,
    'gst_rate', oi.tax_rate_snapshot,
    'cgst_amount', oi.cgst_amount,
    'sgst_amount', oi.sgst_amount,
    'igst_amount', oi.igst_amount,
    'tax_amount', oi.tax_amount,
    'line_total', oi.line_total
  ) ORDER BY oi.created_at), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  v_prefix := COALESCE(NULLIF(trim(v_settings.invoice_prefix), ''), 'TRZ');
  v_fy := public.get_indian_financial_year(CURRENT_DATE);
  v_seq := COALESCE(v_settings.invoice_next_seq, 1);

  IF COALESCE(v_settings.invoice_fy_aware, true) THEN
    v_inv_number := format('%s/%s/%s', v_prefix, v_fy, lpad(v_seq::text, 5, '0'));
  ELSE
    v_inv_number := format('%s-%s', v_prefix, lpad(v_seq::text, 6, '0'));
  END IF;

  IF v_settings.id IS NOT NULL THEN
    UPDATE public.website_settings
    SET invoice_next_seq = v_seq + 1
    WHERE id = v_settings.id;
  END IF;

  INSERT INTO public.invoices (
    order_id,
    invoice_number,
    financial_year,
    invoice_date,
    invoice_status,
    trigger_event,
    business_snapshot,
    customer_snapshot,
    items_snapshot,
    tax_snapshot,
    subtotal_amount,
    discount_amount,
    taxable_amount,
    cgst_total,
    sgst_total,
    igst_total,
    shipping_amount,
    shipping_tax_amount,
    tax_total,
    grand_total,
    currency,
    created_by
  ) VALUES (
    v_order.id,
    v_inv_number,
    v_fy,
    CURRENT_DATE,
    'issued',
    p_trigger_event,
    jsonb_build_object(
      'site_name', v_settings.site_name,
      'legal_name', v_settings.platform_legal_name,
      'gstin', v_settings.platform_gstin,
      'pan', v_settings.platform_pan,
      'address', v_settings.platform_address,
      'state', v_settings.platform_state,
      'state_code', v_settings.platform_state_code,
      'support_email', v_settings.support_email,
      'support_phone', v_settings.support_phone,
      'terms', v_settings.invoice_terms
    ),
    jsonb_build_object(
      'full_name', COALESCE(v_customer.full_name, v_order.shipping_address_snapshot ->> 'recipient_name'),
      'email', v_customer.email,
      'phone', COALESCE(v_order.shipping_address_snapshot ->> 'phone', v_customer.phone),
      'shipping_address', v_order.shipping_address_snapshot,
      'billing_address', COALESCE(v_order.billing_address_snapshot, v_order.shipping_address_snapshot)
    ),
    v_items,
    jsonb_build_object(
      'tax_mode', v_order.tax_mode,
      'business_state', v_order.business_state_snapshot,
      'place_of_supply_state', v_order.place_of_supply_state,
      'payment_method', v_order.payment_method,
      'payment_status', v_order.payment_status,
      'razorpay_payment_id', v_order.razorpay_payment_id,
      'shipping_sac_code', COALESCE(v_settings.shipping_sac_code, '996812')
    ),
    v_order.subtotal_amount,
    v_order.discount_amount,
    v_order.taxable_amount,
    v_order.cgst_total,
    v_order.sgst_total,
    v_order.igst_total,
    v_order.shipping_amount,
    v_order.shipping_tax_amount,
    v_order.tax_amount,
    v_order.grand_total,
    v_order.currency,
    auth.uid()
  )
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$$;

-- 9. Updated Atomic Customer Order Placement (Supports Razorpay reservation & COD deduction)
DROP FUNCTION IF EXISTS public.place_customer_order(uuid, text, text);
DROP FUNCTION IF EXISTS public.place_customer_order(uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.place_customer_order(
  p_address_id uuid,
  p_coupon_code text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_payment_method text DEFAULT 'cod'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles;
  v_existing_order public.orders;
  v_address public.customer_addresses;
  v_cart public.carts;
  v_pricing jsonb;
  v_method text := lower(trim(COALESCE(p_payment_method, 'cod')));
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_order_number text;
  v_order public.orders;
  v_coupon public.coupons;
  v_line jsonb;
  v_balance public.inventory_balances;
  v_qty integer;
  v_variant_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to place an order.';
  END IF;

  IF v_method NOT IN ('razorpay', 'cod') THEN
    RAISE EXCEPTION 'Unsupported payment method.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND OR NOT v_profile.is_active THEN
    RAISE EXCEPTION 'Your account is inactive or unavailable.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE customer_id = v_user_id AND idempotency_key = trim(p_idempotency_key)
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing_order;
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  IF v_method = 'razorpay' AND NOT COALESCE(v_settings.razorpay_enabled, true) THEN
    RAISE EXCEPTION 'Online Razorpay payment is currently disabled.';
  END IF;

  v_pricing := public.calculate_order_pricing_preview(p_address_id, p_coupon_code, v_method);

  IF v_method = 'cod' AND NOT COALESCE((v_pricing ->> 'cod_allowed')::boolean, false) THEN
    RAISE EXCEPTION 'Cash on Delivery is unavailable for this delivery pincode or currently disabled.';
  END IF;

  SELECT * INTO v_address FROM public.customer_addresses WHERE id = p_address_id AND user_id = v_user_id;
  SELECT * INTO v_cart FROM public.carts WHERE user_id = v_user_id;
  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;

  v_order_number := 'TRZ-' || to_char(timezone('utc', now()), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.orders (
    order_number,
    customer_id,
    status,
    payment_status,
    payment_method,
    currency,
    subtotal_amount,
    discount_amount,
    tax_mode,
    taxable_amount,
    cgst_total,
    sgst_total,
    igst_total,
    tax_amount,
    shipping_amount,
    shipping_tax_amount,
    grand_total,
    business_state_snapshot,
    place_of_supply_state,
    stock_state,
    coupon_code_snapshot,
    shipping_address_snapshot,
    billing_address_snapshot,
    idempotency_key
  ) VALUES (
    v_order_number,
    v_user_id,
    'pending',
    'pending',
    v_method,
    'INR',
    (v_pricing ->> 'subtotal_amount')::numeric,
    (v_pricing ->> 'discount_amount')::numeric,
    COALESCE(v_pricing ->> 'tax_mode', 'inclusive'),
    (v_pricing ->> 'taxable_amount')::numeric,
    (v_pricing ->> 'cgst_total')::numeric,
    (v_pricing ->> 'sgst_total')::numeric,
    (v_pricing ->> 'igst_total')::numeric,
    (v_pricing ->> 'tax_amount')::numeric,
    (v_pricing ->> 'shipping_amount')::numeric,
    (v_pricing ->> 'shipping_tax_amount')::numeric,
    (v_pricing ->> 'grand_total')::numeric,
    v_pricing ->> 'business_state',
    v_pricing ->> 'place_of_supply_state',
    CASE WHEN v_method = 'razorpay' THEN 'reserved' ELSE 'deducted' END,
    v_pricing ->> 'coupon_code',
    jsonb_build_object(
      'label', v_address.label,
      'recipient_name', v_address.recipient_name,
      'phone', v_address.phone,
      'address_line1', v_address.address_line1,
      'address_line2', v_address.address_line2,
      'landmark', v_address.landmark,
      'city', v_address.city,
      'state', v_address.state,
      'pincode', v_address.pincode
    ),
    jsonb_build_object(
      'recipient_name', v_address.recipient_name,
      'city', v_address.city,
      'state', v_address.state,
      'pincode', v_address.pincode
    ),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING * INTO v_order;

  PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

  FOR v_line IN SELECT * FROM jsonb_array_elements(v_pricing -> 'items') LOOP
    v_qty := (v_line ->> 'quantity')::integer;
    v_variant_id := NULLIF(v_line ->> 'variant_id', '')::uuid;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, seller_id,
      product_title_snapshot, sku_snapshot, variant_description_snapshot, hsn_sac_snapshot,
      quantity, unit_mrp, unit_price, discount_amount,
      tax_mode_snapshot, taxable_value, tax_rate_snapshot,
      cgst_amount, sgst_amount, igst_amount, tax_amount, line_total
    ) VALUES (
      v_order.id,
      NULLIF(v_line ->> 'product_id', '')::uuid,
      v_variant_id,
      NULLIF(v_line ->> 'seller_id', '')::uuid,
      v_line ->> 'product_title',
      v_line ->> 'sku',
      NULLIF(v_line ->> 'variant_name', ''),
      NULLIF(v_line ->> 'hsn_sac', ''),
      v_qty,
      (v_line ->> 'unit_mrp')::numeric,
      (v_line ->> 'unit_price')::numeric,
      (v_line ->> 'discount_amount')::numeric,
      COALESCE(v_pricing ->> 'tax_mode', 'inclusive'),
      (v_line ->> 'taxable_value')::numeric,
      (v_line ->> 'gst_rate')::numeric,
      (v_line ->> 'cgst_amount')::numeric,
      (v_line ->> 'sgst_amount')::numeric,
      (v_line ->> 'igst_amount')::numeric,
      (v_line ->> 'tax_amount')::numeric,
      (v_line ->> 'line_total')::numeric
    );

    IF v_variant_id IS NOT NULL AND v_default_loc_id IS NOT NULL THEN
      SELECT * INTO v_balance
      FROM public.inventory_balances
      WHERE variant_id = v_variant_id AND location_id = v_default_loc_id
      FOR UPDATE;

      IF FOUND THEN
        IF (v_balance.quantity_on_hand - v_balance.reserved_quantity) < v_qty THEN
          RAISE EXCEPTION 'Insufficient stock for "%".', v_line ->> 'product_title';
        END IF;

        IF v_method = 'razorpay' THEN
          UPDATE public.inventory_balances
          SET reserved_quantity = reserved_quantity + v_qty
          WHERE id = v_balance.id;
        ELSE
          UPDATE public.inventory_balances
          SET quantity_on_hand = quantity_on_hand - v_qty
          WHERE id = v_balance.id;

          INSERT INTO public.inventory_movements (
            inventory_balance_id, variant_id, location_id, movement_type,
            quantity_delta, balance_before, balance_after, reason,
            reference_type, reference_id, actor_id
          ) VALUES (
            v_balance.id, v_variant_id, v_default_loc_id, 'order_deduction',
            -v_qty, v_balance.quantity_on_hand, v_balance.quantity_on_hand - v_qty,
            format('COD order %s placed', v_order_number), 'order', v_order.id, v_user_id
          );
        END IF;
      END IF;
    END IF;
  END LOOP;

  IF v_method = 'cod' THEN
    INSERT INTO public.payments (
      order_id, customer_id, provider, amount, currency, payment_method, status, signature_verified
    ) VALUES (
      v_order.id, v_user_id, 'cod', v_order.grand_total, v_order.currency, 'cod', 'pending', false
    );
  END IF;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (
    v_order.id,
    NULL,
    'pending',
    v_user_id,
    CASE WHEN v_method = 'razorpay'
      THEN 'Order created; awaiting Razorpay payment confirmation'
      ELSE 'COD order placed via customer checkout'
    END
  );

  IF v_pricing ->> 'coupon_code' IS NOT NULL THEN
    SELECT * INTO v_coupon FROM public.coupons WHERE code = v_pricing ->> 'coupon_code' FOR UPDATE;
    IF FOUND THEN
      INSERT INTO public.coupon_redemptions (coupon_id, user_id, order_id, discount_amount)
      VALUES (v_coupon.id, v_user_id, v_order.id, (v_pricing ->> 'discount_amount')::numeric);

      UPDATE public.coupons SET used_count = used_count + 1 WHERE id = v_coupon.id;
    END IF;
  END IF;

  DELETE FROM public.cart_items WHERE cart_id = v_cart.id;
  RETURN v_order;
END;
$$;

-- 10. Trusted Service-Role Transaction RPCs (Called only by Edge Functions)
DROP FUNCTION IF EXISTS public.confirm_razorpay_payment_tx(uuid, text, text, text, numeric, boolean, jsonb, text);
CREATE OR REPLACE FUNCTION public.confirm_razorpay_payment_tx(
  p_order_id uuid,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_payment_method text,
  p_amount numeric,
  p_signature_verified boolean,
  p_provider_metadata jsonb DEFAULT '{}'::jsonb,
  p_source text DEFAULT 'verify_api',
  p_razorpay_qr_id text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_payment public.payments;
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_item record;
  v_balance public.inventory_balances;
  v_next_status public.order_status_enum;
  v_clean_rzp_order_id text := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  v_clean_qr_id text := NULLIF(trim(COALESCE(p_razorpay_qr_id, '')), '');
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  -- Idempotency check
  IF v_order.payment_status = 'paid' AND v_order.razorpay_payment_id = p_razorpay_payment_id THEN
    RETURN v_order;
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;

  -- Upsert payment record atomically
  SELECT * INTO v_payment
  FROM public.payments
  WHERE order_id = p_order_id
    AND (
      (v_clean_rzp_order_id IS NOT NULL AND razorpay_order_id = v_clean_rzp_order_id)
      OR (v_clean_qr_id IS NOT NULL AND razorpay_qr_id = v_clean_qr_id)
      OR razorpay_payment_id = p_razorpay_payment_id
    )
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.payments
    SET razorpay_order_id = COALESCE(v_clean_rzp_order_id, razorpay_order_id),
        razorpay_qr_id = COALESCE(v_clean_qr_id, razorpay_qr_id),
        razorpay_payment_id = p_razorpay_payment_id,
        payment_method = COALESCE(NULLIF(trim(p_payment_method), ''), payment_method),
        status = 'paid',
        signature_verified = COALESCE(p_signature_verified, signature_verified),
        captured_at = COALESCE(captured_at, timezone('utc', now())),
        provider_metadata = COALESCE(p_provider_metadata, provider_metadata)
    WHERE id = v_payment.id
    RETURNING * INTO v_payment;
  ELSE
    INSERT INTO public.payments (
      order_id, customer_id, provider, razorpay_order_id, razorpay_qr_id, razorpay_payment_id,
      amount, currency, payment_method, status, signature_verified, captured_at, provider_metadata
    ) VALUES (
      p_order_id, v_order.customer_id, 'razorpay', v_clean_rzp_order_id, v_clean_qr_id, p_razorpay_payment_id,
      p_amount, v_order.currency, p_payment_method, 'paid', p_signature_verified,
      timezone('utc', now()), COALESCE(p_provider_metadata, '{}'::jsonb)
    )
    RETURNING * INTO v_payment;
  END IF;

  UPDATE public.payment_attempts
  SET payment_id = v_payment.id,
      status = 'paid',
      completed_at = COALESCE(completed_at, timezone('utc', now()))
  WHERE order_id = p_order_id
    AND (
      (v_clean_rzp_order_id IS NOT NULL AND razorpay_order_id = v_clean_rzp_order_id)
      OR (v_clean_qr_id IS NOT NULL AND razorpay_qr_id = v_clean_qr_id)
    );

  -- Convert reserved stock into deducted stock atomically once
  IF v_order.stock_state = 'reserved' AND v_default_loc_id IS NOT NULL THEN
    PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);
    FOR v_item IN SELECT variant_id, quantity FROM public.order_items WHERE order_id = v_order.id LOOP
      IF v_item.variant_id IS NOT NULL THEN
        SELECT * INTO v_balance FROM public.inventory_balances
        WHERE variant_id = v_item.variant_id AND location_id = v_default_loc_id FOR UPDATE;
        IF FOUND THEN
          UPDATE public.inventory_balances
          SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity),
              quantity_on_hand = GREATEST(0, quantity_on_hand - v_item.quantity)
          WHERE id = v_balance.id;

          INSERT INTO public.inventory_movements (
            inventory_balance_id, variant_id, location_id, movement_type,
            quantity_delta, balance_before, balance_after, reason,
            reference_type, reference_id, actor_id
          ) VALUES (
            v_balance.id, v_item.variant_id, v_default_loc_id, 'order_deduction',
            -v_item.quantity, v_balance.quantity_on_hand, GREATEST(0, v_balance.quantity_on_hand - v_item.quantity),
            format('Payment verified (%s) for order %s', p_razorpay_payment_id, v_order.order_number),
            'order', v_order.id, v_order.customer_id
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  v_next_status := CASE
    WHEN v_order.status = 'pending' AND COALESCE(v_settings.auto_confirm_paid_orders, true) THEN 'confirmed'
    ELSE v_order.status
  END;

  UPDATE public.orders
  SET payment_status = 'paid',
      payment_method = 'razorpay',
      razorpay_order_id = COALESCE(v_clean_rzp_order_id, razorpay_order_id),
      razorpay_payment_id = p_razorpay_payment_id,
      paid_at = COALESCE(paid_at, timezone('utc', now())),
      stock_state = CASE WHEN stock_state = 'reserved' THEN 'deducted' ELSE stock_state END,
      status = v_next_status
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  IF v_next_status IS DISTINCT FROM 'pending' THEN
    INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
    VALUES (
      v_order.id, 'pending', v_next_status, v_order.customer_id,
      format('Payment verified (%s via %s)', p_razorpay_payment_id, p_source)
    );
  END IF;

  IF COALESCE(v_settings.invoice_generation_event, 'payment_confirmed') = 'payment_confirmed' THEN
    PERFORM public.generate_invoice_for_order(v_order.id, 'payment_confirmed');
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    v_order.customer_id, 'system', 'payment.verified', 'order', v_order.id::text,
    jsonb_build_object(
      'order_number', v_order.order_number,
      'razorpay_payment_id', p_razorpay_payment_id,
      'razorpay_qr_id', v_clean_qr_id,
      'amount', p_amount,
      'source', p_source
    )
  );

  RETURN v_order;
END;
$$;

DROP FUNCTION IF EXISTS public.mark_razorpay_payment_failed_tx(uuid, text, text, text, text, text);
CREATE OR REPLACE FUNCTION public.mark_razorpay_payment_failed_tx(
  p_order_id uuid,
  p_razorpay_order_id text DEFAULT NULL,
  p_razorpay_payment_id text DEFAULT NULL,
  p_failure_code text DEFAULT NULL,
  p_failure_reason text DEFAULT NULL,
  p_target_status text DEFAULT 'failed',
  p_razorpay_qr_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_safe_status text := CASE WHEN p_target_status IN ('failed', 'cancelled') THEN p_target_status ELSE 'failed' END;
  v_clean_rzp_order_id text := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  v_clean_qr_id text := NULLIF(trim(COALESCE(p_razorpay_qr_id, '')), '');
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.payment_status = 'paid' THEN
    RETURN;
  END IF;

  UPDATE public.payments
  SET status = v_safe_status,
      razorpay_payment_id = COALESCE(p_razorpay_payment_id, razorpay_payment_id),
      provider_metadata = provider_metadata || jsonb_build_object('failure_code', p_failure_code, 'failure_reason', p_failure_reason)
  WHERE order_id = p_order_id
    AND (
      (v_clean_rzp_order_id IS NOT NULL AND razorpay_order_id = v_clean_rzp_order_id)
      OR (v_clean_qr_id IS NOT NULL AND razorpay_qr_id = v_clean_qr_id)
    )
    AND status NOT IN ('paid', 'refunded', 'partially_refunded');

  UPDATE public.payment_attempts
  SET status = v_safe_status,
      failure_code = p_failure_code,
      failure_reason = p_failure_reason,
      completed_at = COALESCE(completed_at, timezone('utc', now()))
  WHERE order_id = p_order_id
    AND (
      (v_clean_rzp_order_id IS NOT NULL AND razorpay_order_id = v_clean_rzp_order_id)
      OR (v_clean_qr_id IS NOT NULL AND razorpay_qr_id = v_clean_qr_id)
    )
    AND status <> 'paid';

  IF v_safe_status = 'failed' THEN
    UPDATE public.orders
    SET payment_status = 'failed'
    WHERE id = p_order_id AND payment_status = 'pending';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_refund_tx(
  p_payment_id uuid,
  p_razorpay_refund_id text,
  p_amount numeric,
  p_refund_status text,
  p_reason text DEFAULT NULL,
  p_actor_id uuid DEFAULT NULL,
  p_provider_ref jsonb DEFAULT '{}'::jsonb
)
RETURNS public.refunds
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment public.payments;
  v_refund public.refunds;
  v_total_processed numeric(12,2);
  v_next_pay_status text;
  v_order_pay_status public.payment_status_enum;
BEGIN
  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment record not found.';
  END IF;

  SELECT * INTO v_refund FROM public.refunds WHERE razorpay_refund_id = p_razorpay_refund_id FOR UPDATE;
  IF FOUND THEN
    UPDATE public.refunds
    SET status = p_refund_status,
        provider_reference = COALESCE(p_provider_ref, provider_reference),
        processed_at = CASE WHEN p_refund_status = 'processed' THEN COALESCE(processed_at, timezone('utc', now())) ELSE processed_at END
    WHERE id = v_refund.id
    RETURNING * INTO v_refund;
  ELSE
    INSERT INTO public.refunds (
      payment_id, order_id, razorpay_refund_id, amount, status, reason, initiated_by, provider_reference, processed_at
    ) VALUES (
      v_payment.id, v_payment.order_id, p_razorpay_refund_id, p_amount, p_refund_status, p_reason, p_actor_id,
      COALESCE(p_provider_ref, '{}'::jsonb),
      CASE WHEN p_refund_status = 'processed' THEN timezone('utc', now()) ELSE NULL END
    )
    RETURNING * INTO v_refund;
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_total_processed
  FROM public.refunds
  WHERE payment_id = v_payment.id AND status = 'processed';

  IF v_total_processed > 0 THEN
    IF v_total_processed >= v_payment.amount THEN
      v_next_pay_status := 'refunded';
      v_order_pay_status := 'refunded';
    ELSE
      v_next_pay_status := 'partially_refunded';
      v_order_pay_status := 'partially_refunded';
    END IF;

    UPDATE public.payments
    SET refunded_amount = v_total_processed,
        status = v_next_pay_status
    WHERE id = v_payment.id;

    UPDATE public.orders
    SET payment_status = v_order_pay_status
    WHERE id = v_payment.order_id;
  END IF;

  RETURN v_refund;
END;
$$;

-- 11. Extend update_order_status_safe & update_shipment_status_safe for Stock Release + Auto Invoice
DROP FUNCTION IF EXISTS public.update_order_status_safe(uuid, public.order_status_enum, text);
CREATE OR REPLACE FUNCTION public.update_order_status_safe(
  p_order_id uuid,
  p_new_status public.order_status_enum,
  p_note text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_old_status public.order_status_enum;
  v_allowed boolean := false;
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_item record;
  v_balance public.inventory_balances;
BEGIN
  IF p_new_status = 'cancelled' THEN
    IF NOT (public.has_permission('orders.cancel') OR public.has_permission('orders.write')) THEN
      RAISE EXCEPTION 'Unauthorized: missing orders.cancel or orders.write permission.';
    END IF;
  ELSE
    IF NOT public.has_permission('orders.write') THEN
      RAISE EXCEPTION 'Unauthorized: missing orders.write permission.';
    END IF;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  v_old_status := v_order.status;
  IF v_old_status = p_new_status THEN
    RETURN v_order;
  END IF;

  v_allowed := CASE v_old_status
    WHEN 'pending' THEN p_new_status IN ('confirmed', 'processing', 'cancelled')
    WHEN 'confirmed' THEN p_new_status IN ('processing', 'shipped', 'cancelled')
    WHEN 'processing' THEN p_new_status IN ('shipped', 'cancelled')
    WHEN 'shipped' THEN p_new_status IN ('delivered', 'returned')
    WHEN 'delivered' THEN p_new_status IN ('returned')
    ELSE false
  END;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Invalid order status transition: % -> %.', v_old_status, p_new_status;
  END IF;

  IF p_new_status = 'cancelled' AND v_order.stock_state IN ('reserved', 'deducted') THEN
    SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
    IF v_default_loc_id IS NOT NULL THEN
      PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);
      FOR v_item IN SELECT variant_id, quantity FROM public.order_items WHERE order_id = v_order.id LOOP
        IF v_item.variant_id IS NOT NULL THEN
          SELECT * INTO v_balance FROM public.inventory_balances
          WHERE variant_id = v_item.variant_id AND location_id = v_default_loc_id FOR UPDATE;
          IF FOUND THEN
            IF v_order.stock_state = 'reserved' THEN
              UPDATE public.inventory_balances
              SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity)
              WHERE id = v_balance.id;
            ELSE
              UPDATE public.inventory_balances
              SET quantity_on_hand = quantity_on_hand + v_item.quantity
              WHERE id = v_balance.id;

              INSERT INTO public.inventory_movements (
                inventory_balance_id, variant_id, location_id, movement_type,
                quantity_delta, balance_before, balance_after, reason,
                reference_type, reference_id, actor_id
              ) VALUES (
                v_balance.id, v_item.variant_id, v_default_loc_id, 'return_restock',
                v_item.quantity, v_balance.quantity_on_hand, v_balance.quantity_on_hand + v_item.quantity,
                format('Order %s cancelled; stock restored', v_order.order_number),
                'order', v_order.id, auth.uid()
              );
            END IF;
          END IF;
        END IF;
      END LOOP;
    END IF;
  END IF;

  UPDATE public.orders
  SET status = p_new_status,
      stock_state = CASE WHEN p_new_status = 'cancelled' THEN 'released' ELSE stock_state END
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (p_order_id, v_old_status, p_new_status, auth.uid(), p_note);

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  IF (p_new_status = 'shipped' AND v_settings.invoice_generation_event = 'order_dispatched')
     OR (p_new_status = 'delivered' AND v_settings.invoice_generation_event IN ('order_dispatched', 'order_delivered')) THEN
    PERFORM public.generate_invoice_for_order(v_order.id, v_settings.invoice_generation_event);
  END IF;

  PERFORM public.log_admin_activity(
    'order.status_updated',
    'order',
    p_order_id::text,
    jsonb_build_object('order_number', v_order.order_number, 'from', v_old_status, 'to', p_new_status, 'note', p_note)
  );

  RETURN v_order;
END;
$$;

-- Extend update_shipment_status_safe to track COD staff collection + payment record + invoice trigger
DROP FUNCTION IF EXISTS public.update_shipment_status_safe(uuid, public.shipment_status_enum, text, text, boolean);
CREATE OR REPLACE FUNCTION public.update_shipment_status_safe(
  p_shipment_id uuid,
  p_new_status public.shipment_status_enum,
  p_note text DEFAULT NULL,
  p_failure_reason text DEFAULT NULL,
  p_cod_collected boolean DEFAULT NULL
)
RETURNS public.shipments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ship public.shipments;
  v_old public.shipment_status_enum;
  v_order public.orders;
  v_note_clean text;
  v_failure_clean text;
  v_prev_order_status public.order_status_enum;
  v_target_order_status public.order_status_enum;
  v_settings public.website_settings;
BEGIN
  IF NOT (
    public.has_permission('delivery.write')
    OR public.has_permission('delivery.assign')
    OR public.is_admin_or_super()
  ) THEN
    RAISE EXCEPTION 'Unauthorized: missing delivery update permission.';
  END IF;

  SELECT * INTO v_ship FROM public.shipments WHERE id = p_shipment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shipment not found.';
  END IF;

  IF NOT (
    v_ship.assigned_delivery_staff_id = auth.uid()
    OR public.has_permission('delivery.assign')
    OR public.is_admin_or_super()
  ) THEN
    RAISE EXCEPTION 'Unauthorized: shipment is not assigned to you.';
  END IF;

  v_old := v_ship.status;
  v_note_clean := NULLIF(trim(COALESCE(p_note, '')), '');
  v_failure_clean := NULLIF(trim(COALESCE(p_failure_reason, '')), '');

  IF p_new_status = 'failed_attempt' AND v_failure_clean IS NULL AND v_note_clean IS NULL THEN
    RAISE EXCEPTION 'Provide a failure reason or delivery remark for a failed delivery attempt.';
  END IF;

  UPDATE public.shipments
  SET status = p_new_status,
      delivery_notes = COALESCE(v_note_clean, delivery_notes),
      proof_note = CASE
        WHEN p_new_status = 'delivered' THEN COALESCE(v_note_clean, proof_note)
        ELSE proof_note
      END,
      failure_reason = CASE
        WHEN p_new_status = 'failed_attempt' THEN COALESCE(v_failure_clean, v_note_clean, failure_reason)
        WHEN p_new_status = 'delivered' THEN NULL
        ELSE failure_reason
      END,
      cod_collected = COALESCE(p_cod_collected, cod_collected),
      cod_collected_at = CASE
        WHEN COALESCE(p_cod_collected, false) = true AND cod_collected_at IS NULL THEN timezone('utc', now())
        ELSE cod_collected_at
      END,
      dispatched_at = CASE
        WHEN p_new_status IN ('dispatched', 'in_transit', 'out_for_delivery', 'delivered') AND dispatched_at IS NULL
          THEN timezone('utc', now())
        ELSE dispatched_at
      END,
      delivered_at = CASE
        WHEN p_new_status = 'delivered' THEN COALESCE(delivered_at, timezone('utc', now()))
        ELSE delivered_at
      END
  WHERE id = p_shipment_id
  RETURNING * INTO v_ship;

  IF v_old IS DISTINCT FROM p_new_status OR v_note_clean IS NOT NULL OR v_failure_clean IS NOT NULL THEN
    INSERT INTO public.shipment_events (shipment_id, from_status, to_status, note, actor_id)
    VALUES (
      p_shipment_id,
      v_old,
      p_new_status,
      COALESCE(
        CASE
          WHEN p_new_status = 'failed_attempt' AND v_failure_clean IS NOT NULL
            THEN COALESCE(v_failure_clean || COALESCE(' — ' || v_note_clean, ''), v_failure_clean)
          ELSE v_note_clean
        END,
        format('Status updated to %s', replace(p_new_status::text, '_', ' '))
      ),
      auth.uid()
    );
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = v_ship.order_id FOR UPDATE;
  IF FOUND THEN
    v_target_order_status := NULL;

    IF p_new_status IN ('dispatched', 'in_transit', 'out_for_delivery')
       AND v_order.status IN ('pending', 'confirmed', 'processing') THEN
      v_target_order_status := 'shipped';
    ELSIF p_new_status = 'delivered'
       AND v_order.status IN ('pending', 'confirmed', 'processing', 'shipped') THEN
      v_target_order_status := 'delivered';
    ELSIF p_new_status = 'returned'
       AND v_order.status IN ('shipped', 'delivered') THEN
      v_target_order_status := 'returned';
    END IF;

    IF v_target_order_status IS NOT NULL AND v_target_order_status IS DISTINCT FROM v_order.status THEN
      v_prev_order_status := v_order.status;
      UPDATE public.orders
      SET status = v_target_order_status,
          payment_status = CASE
            WHEN p_new_status = 'delivered'
             AND COALESCE(p_cod_collected, false) = true
             AND payment_status IN ('pending', 'authorized')
              THEN 'paid'::public.payment_status_enum
            ELSE payment_status
          END,
          cod_collected_by = CASE
            WHEN p_new_status = 'delivered' AND COALESCE(p_cod_collected, false) = true THEN auth.uid()
            ELSE cod_collected_by
          END,
          cod_collected_at = CASE
            WHEN p_new_status = 'delivered' AND COALESCE(p_cod_collected, false) = true THEN COALESCE(cod_collected_at, timezone('utc', now()))
            ELSE cod_collected_at
          END,
          paid_at = CASE
            WHEN p_new_status = 'delivered' AND COALESCE(p_cod_collected, false) = true THEN COALESCE(paid_at, timezone('utc', now()))
            ELSE paid_at
          END
      WHERE id = v_order.id
      RETURNING * INTO v_order;

      INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
      VALUES (
        v_order.id,
        v_prev_order_status,
        v_target_order_status,
        auth.uid(),
        format('Synced from shipment %s (%s)', v_ship.tracking_code, replace(p_new_status::text, '_', ' '))
      );
    ELSIF p_new_status = 'delivered'
      AND COALESCE(p_cod_collected, false) = true
      AND v_order.payment_status IN ('pending', 'authorized') THEN
      UPDATE public.orders
      SET payment_status = 'paid'::public.payment_status_enum,
          cod_collected_by = auth.uid(),
          cod_collected_at = COALESCE(cod_collected_at, timezone('utc', now())),
          paid_at = COALESCE(paid_at, timezone('utc', now()))
      WHERE id = v_order.id;
    END IF;

    IF p_new_status = 'delivered' AND COALESCE(p_cod_collected, false) = true THEN
      UPDATE public.payments
      SET status = 'paid',
          captured_at = COALESCE(captured_at, timezone('utc', now())),
          provider_metadata = provider_metadata || jsonb_build_object('collected_by', auth.uid(), 'tracking_code', v_ship.tracking_code)
      WHERE order_id = v_order.id AND provider = 'cod' AND status <> 'paid';

      IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.payments WHERE order_id = v_order.id AND provider = 'cod') THEN
        INSERT INTO public.payments (
          order_id, customer_id, provider, amount, currency, payment_method, status, signature_verified, captured_at, provider_metadata
        ) VALUES (
          v_order.id, v_order.customer_id, 'cod', v_order.grand_total, v_order.currency, 'cod', 'paid', false,
          timezone('utc', now()), jsonb_build_object('collected_by', auth.uid(), 'tracking_code', v_ship.tracking_code)
        );
      END IF;
    END IF;

    SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
    IF (v_target_order_status = 'shipped' AND v_settings.invoice_generation_event = 'order_dispatched')
       OR (p_new_status = 'delivered' AND v_settings.invoice_generation_event IN ('order_dispatched', 'order_delivered'))
       OR (p_new_status = 'delivered' AND COALESCE(p_cod_collected, false) = true AND v_settings.invoice_generation_event = 'payment_confirmed') THEN
      PERFORM public.generate_invoice_for_order(v_order.id, CASE WHEN p_new_status = 'delivered' THEN 'order_delivered' ELSE 'order_dispatched' END);
    END IF;
  END IF;

  PERFORM public.log_admin_activity(
    'shipment.status_updated',
    'shipment',
    p_shipment_id::text,
    jsonb_build_object(
      'tracking_code', v_ship.tracking_code,
      'from', v_old,
      'to', p_new_status,
      'cod_collected', v_ship.cod_collected
    )
  );

  RETURN v_ship;
END;
$$;

-- 12. RLS Policies on Financial & Invoice Tables
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payments_select ON public.payments;
CREATE POLICY payments_select ON public.payments
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.has_permission('payments.read')
    OR public.is_admin_or_super()
  );

DROP POLICY IF EXISTS payment_attempts_select ON public.payment_attempts;
CREATE POLICY payment_attempts_select ON public.payment_attempts
  FOR SELECT TO authenticated
  USING (
    public.has_permission('payments.read')
    OR public.is_admin_or_super()
    OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS refunds_select ON public.refunds;
CREATE POLICY refunds_select ON public.refunds
  FOR SELECT TO authenticated
  USING (
    public.has_permission('payments.read')
    OR public.is_admin_or_super()
    OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS webhook_events_admin_select ON public.webhook_events;
CREATE POLICY webhook_events_admin_select ON public.webhook_events
  FOR SELECT TO authenticated
  USING (public.has_permission('payments.read') OR public.is_admin_or_super());

DROP POLICY IF EXISTS invoices_select ON public.invoices;
CREATE POLICY invoices_select ON public.invoices
  FOR SELECT TO authenticated
  USING (
    public.has_permission('invoices.read')
    OR public.has_permission('orders.read')
    OR public.is_admin_or_super()
    OR EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid()
    )
  );

-- 13. Grants & Privileges
REVOKE ALL ON FUNCTION public.calculate_order_pricing_preview(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_order_pricing_preview(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.place_customer_order(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_customer_order(uuid, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.generate_invoice_for_order(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_invoice_for_order(uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_order_status_safe(uuid, public.order_status_enum, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_order_status_safe(uuid, public.order_status_enum, text) TO authenticated;

REVOKE ALL ON FUNCTION public.update_shipment_status_safe(uuid, public.shipment_status_enum, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_shipment_status_safe(uuid, public.shipment_status_enum, text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.confirm_razorpay_payment_tx(uuid, text, text, text, numeric, boolean, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_razorpay_payment_tx(uuid, text, text, text, numeric, boolean, jsonb, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.mark_razorpay_payment_failed_tx(uuid, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_razorpay_payment_failed_tx(uuid, text, text, text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.apply_refund_tx(uuid, text, numeric, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_refund_tx(uuid, text, numeric, text, text, uuid, jsonb) TO service_role;


-- === SOURCE: database_phase6_everest_grocery_batches.sql ===
-- =============================================================================
-- EVEREST SPICES PLATFORM — PHASE 6 MIGRATION
-- Spice/Grocery Product Metadata, Batch-Wise FEFO Inventory, Expiry Blocking,
-- Purchase Orders, Return & Refund Requests, Recipes & Newsletter
-- =============================================================================

-- 1. Extend products & product_variants for Indian Spices & Grocery compliance
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ingredients text,
  ADD COLUMN IF NOT EXISTS allergen_info text,
  ADD COLUMN IF NOT EXISTS nutritional_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS storage_instructions text,
  ADD COLUMN IF NOT EXISTS shelf_life_days integer,
  ADD COLUMN IF NOT EXISTS origin_region text,
  ADD COLUMN IF NOT EXISTS spice_level text,
  ADD COLUMN IF NOT EXISTS is_veg boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS hsn_code text,
  ADD COLUMN IF NOT EXISTS gst_rate_hint numeric(5,2);

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS weight_grams integer,
  ADD COLUMN IF NOT EXISTS weight_label text;

-- 2. Purchase Orders & Purchase Order Items (Supplier Restocking)
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number text NOT NULL UNIQUE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  location_id uuid REFERENCES public.inventory_locations(id),
  status text NOT NULL DEFAULT 'ordered' CHECK (status IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  expected_date date,
  received_at timestamptz,
  subtotal_amount numeric(12,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id),
  ordered_qty integer NOT NULL CHECK (ordered_qty > 0),
  received_qty integer NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  unit_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  batch_number text,
  manufacturing_date date,
  expiry_date date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 3. Batch-Wise Inventory & Expiry Tracking (FEFO)
CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  location_id uuid REFERENCES public.inventory_locations(id),
  supplier_id uuid REFERENCES public.suppliers(id),
  purchase_order_id uuid REFERENCES public.purchase_orders(id),
  batch_number text NOT NULL,
  manufacturing_date date,
  expiry_date date NOT NULL,
  quantity_received integer NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
  quantity_on_hand integer NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  reserved_quantity integer NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  unit_cost numeric(12,2),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'quarantined', 'expired', 'depleted')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (variant_id, batch_number)
);

CREATE INDEX IF NOT EXISTS idx_inventory_batches_fefo
  ON public.inventory_batches (variant_id, status, expiry_date ASC);

CREATE TABLE IF NOT EXISTS public.order_batch_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_item_id uuid REFERENCES public.order_items(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id),
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  allocation_state text NOT NULL DEFAULT 'reserved' CHECK (allocation_state IN ('reserved', 'deducted', 'released')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_order_batch_allocations_order
  ON public.order_batch_allocations (order_id);

-- 4. Return & Refund Requests (Customer -> Staff/Admin Workflow)
CREATE TABLE IF NOT EXISTS public.return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number text NOT NULL UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.profiles(id),
  reason text NOT NULL,
  description text,
  requested_resolution text NOT NULL DEFAULT 'refund' CHECK (requested_resolution IN ('refund', 'replacement')),
  items_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  refund_amount numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'pickup_scheduled', 'received', 'refunded', 'rejected')),
  admin_note text,
  assigned_staff_id uuid REFERENCES public.profiles(id),
  resolved_by uuid REFERENCES public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 5. Recipes & Newsletter Subscribers
CREATE TABLE IF NOT EXISTS public.recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  category_tag text,
  prep_time_minutes integer,
  cook_time_minutes integer,
  servings integer,
  difficulty text DEFAULT 'Medium',
  image_url text,
  summary text,
  ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  featured_product_slugs jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  subscribed_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Updated_at triggers
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'purchase_orders',
    'inventory_batches',
    'order_batch_allocations',
    'return_requests',
    'recipes'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 6. RLS Policies for New Tables
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_batch_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- Purchase orders: inventory/suppliers staff & admin
DROP POLICY IF EXISTS purchase_orders_read ON public.purchase_orders;
CREATE POLICY purchase_orders_read ON public.purchase_orders
  FOR SELECT USING (public.has_permission('inventory.read') OR public.has_permission('suppliers.read'));

DROP POLICY IF EXISTS purchase_orders_write ON public.purchase_orders;
CREATE POLICY purchase_orders_write ON public.purchase_orders
  FOR ALL USING (public.has_permission('inventory.write') OR public.has_permission('suppliers.write'))
  WITH CHECK (public.has_permission('inventory.write') OR public.has_permission('suppliers.write'));

DROP POLICY IF EXISTS purchase_order_items_read ON public.purchase_order_items;
CREATE POLICY purchase_order_items_read ON public.purchase_order_items
  FOR SELECT USING (public.has_permission('inventory.read') OR public.has_permission('suppliers.read'));

DROP POLICY IF EXISTS purchase_order_items_write ON public.purchase_order_items;
CREATE POLICY purchase_order_items_write ON public.purchase_order_items
  FOR ALL USING (public.has_permission('inventory.write') OR public.has_permission('suppliers.write'))
  WITH CHECK (public.has_permission('inventory.write') OR public.has_permission('suppliers.write'));

-- Inventory batches: public can read non-sensitive stock/expiry summary for active products; write restricted
DROP POLICY IF EXISTS inventory_batches_read ON public.inventory_batches;
CREATE POLICY inventory_batches_read ON public.inventory_batches
  FOR SELECT USING (true);

DROP POLICY IF EXISTS inventory_batches_write ON public.inventory_batches;
CREATE POLICY inventory_batches_write ON public.inventory_batches
  FOR ALL USING (public.has_permission('inventory.write'))
  WITH CHECK (public.has_permission('inventory.write'));

-- Order batch allocations: customer sees own order allocations, staff/admin sees permitted
DROP POLICY IF EXISTS order_batch_allocations_read ON public.order_batch_allocations;
CREATE POLICY order_batch_allocations_read ON public.order_batch_allocations
  FOR SELECT USING (
    public.has_permission('orders.read') OR public.has_permission('inventory.read')
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid())
  );

-- Return requests: customer owns or staff/admin with orders/support
DROP POLICY IF EXISTS return_requests_customer_read ON public.return_requests;
CREATE POLICY return_requests_customer_read ON public.return_requests
  FOR SELECT USING (
    customer_id = auth.uid()
    OR public.has_permission('orders.read')
    OR public.has_permission('support.read')
  );

DROP POLICY IF EXISTS return_requests_customer_insert ON public.return_requests;
CREATE POLICY return_requests_customer_insert ON public.return_requests
  FOR INSERT WITH CHECK (
    customer_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND o.customer_id = auth.uid() AND o.status = 'delivered'
    )
  );

DROP POLICY IF EXISTS return_requests_staff_update ON public.return_requests;
CREATE POLICY return_requests_staff_update ON public.return_requests
  FOR UPDATE USING (
    public.has_permission('orders.write') OR public.has_permission('support.write')
  );

-- Recipes: public read published, admin write
DROP POLICY IF EXISTS recipes_public_read ON public.recipes;
CREATE POLICY recipes_public_read ON public.recipes
  FOR SELECT USING (is_published = true OR public.has_permission('content.read'));

DROP POLICY IF EXISTS recipes_admin_write ON public.recipes;
CREATE POLICY recipes_admin_write ON public.recipes
  FOR ALL USING (public.has_permission('content.write'))
  WITH CHECK (public.has_permission('content.write'));

-- Newsletter: anyone can subscribe; admin can view
DROP POLICY IF EXISTS newsletter_public_insert ON public.newsletter_subscribers;
CREATE POLICY newsletter_public_insert ON public.newsletter_subscribers
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS newsletter_admin_read ON public.newsletter_subscribers;
CREATE POLICY newsletter_admin_read ON public.newsletter_subscribers
  FOR SELECT USING (public.has_permission('marketing.read') OR public.has_permission('customers.read'));

-- 7. Sync Helper: Recalculate inventory_balances from active non-expired batches
CREATE OR REPLACE FUNCTION public.sync_variant_balance_from_batches(
  p_variant_id uuid,
  p_location_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_loc_id uuid := p_location_id;
  v_has_batches boolean;
  v_sum_on_hand integer := 0;
  v_sum_reserved integer := 0;
BEGIN
  IF v_loc_id IS NULL THEN
    SELECT id INTO v_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  END IF;
  IF v_loc_id IS NULL THEN
    RETURN;
  END IF;

  -- Mark any expired active batches
  UPDATE public.inventory_batches
  SET status = 'expired'
  WHERE variant_id = p_variant_id
    AND status = 'active'
    AND expiry_date <= CURRENT_DATE;

  SELECT EXISTS(SELECT 1 FROM public.inventory_batches WHERE variant_id = p_variant_id) INTO v_has_batches;
  IF NOT v_has_batches THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(SUM(quantity_on_hand), 0),
    COALESCE(SUM(reserved_quantity), 0)
  INTO v_sum_on_hand, v_sum_reserved
  FROM public.inventory_batches
  WHERE variant_id = p_variant_id
    AND status = 'active'
    AND expiry_date > CURRENT_DATE;

  PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

  INSERT INTO public.inventory_balances (variant_id, location_id, quantity_on_hand, reserved_quantity)
  VALUES (p_variant_id, v_loc_id, v_sum_on_hand, v_sum_reserved)
  ON CONFLICT (variant_id, location_id) DO UPDATE
  SET quantity_on_hand = EXCLUDED.quantity_on_hand,
      reserved_quantity = EXCLUDED.reserved_quantity;
END;
$$;

-- 8. Receive Purchase Order -> Create Batch + Update Balance + Ledger
CREATE OR REPLACE FUNCTION public.receive_purchase_order_tx(
  p_purchase_order_id uuid
)
RETURNS public.purchase_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_po public.purchase_orders;
  v_item record;
  v_loc_id uuid;
  v_bal public.inventory_balances;
  v_before integer;
  v_batch_num text;
BEGIN
  IF NOT (public.has_permission('inventory.write') OR public.has_permission('suppliers.write')) THEN
    RAISE EXCEPTION 'Unauthorized: missing inventory.write or suppliers.write permission.';
  END IF;

  SELECT * INTO v_po FROM public.purchase_orders WHERE id = p_purchase_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase order not found.';
  END IF;
  IF v_po.status = 'received' THEN
    RETURN v_po;
  END IF;

  v_loc_id := v_po.location_id;
  IF v_loc_id IS NULL THEN
    SELECT id INTO v_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  END IF;

  PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

  FOR v_item IN
    SELECT * FROM public.purchase_order_items WHERE purchase_order_id = p_purchase_order_id
  LOOP
    v_batch_num := COALESCE(
      NULLIF(trim(v_item.batch_number), ''),
      'BAT-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 4))
    );

    INSERT INTO public.inventory_batches (
      variant_id, location_id, supplier_id, purchase_order_id,
      batch_number, manufacturing_date, expiry_date,
      quantity_received, quantity_on_hand, reserved_quantity, unit_cost, status
    ) VALUES (
      v_item.variant_id, v_loc_id, v_po.supplier_id, v_po.id,
      v_batch_num, v_item.manufacturing_date,
      COALESCE(v_item.expiry_date, (CURRENT_DATE + INTERVAL '365 days')::date),
      v_item.ordered_qty, v_item.ordered_qty, 0, v_item.unit_cost,
      CASE WHEN COALESCE(v_item.expiry_date, CURRENT_DATE + 365) <= CURRENT_DATE THEN 'expired' ELSE 'active' END
    )
    ON CONFLICT (variant_id, batch_number) DO UPDATE
    SET quantity_received = public.inventory_batches.quantity_received + EXCLUDED.quantity_received,
        quantity_on_hand = public.inventory_batches.quantity_on_hand + EXCLUDED.quantity_on_hand,
        expiry_date = EXCLUDED.expiry_date,
        manufacturing_date = COALESCE(EXCLUDED.manufacturing_date, public.inventory_batches.manufacturing_date),
        status = CASE WHEN EXCLUDED.expiry_date <= CURRENT_DATE THEN 'expired' ELSE 'active' END;

    UPDATE public.purchase_order_items
    SET received_qty = ordered_qty,
        batch_number = v_batch_num
    WHERE id = v_item.id;

    SELECT * INTO v_bal FROM public.inventory_balances
    WHERE variant_id = v_item.variant_id AND location_id = v_loc_id FOR UPDATE;
    v_before := COALESCE(v_bal.quantity_on_hand, 0);

    PERFORM public.sync_variant_balance_from_batches(v_item.variant_id, v_loc_id);

    SELECT * INTO v_bal FROM public.inventory_balances
    WHERE variant_id = v_item.variant_id AND location_id = v_loc_id;

    IF FOUND THEN
      INSERT INTO public.inventory_movements (
        inventory_balance_id, variant_id, location_id, movement_type,
        quantity_delta, balance_before, balance_after, reason,
        reference_type, reference_id, actor_id
      ) VALUES (
        v_bal.id, v_item.variant_id, v_loc_id, 'restock',
        v_item.ordered_qty, v_before, v_bal.quantity_on_hand,
        format('Received PO %s (Batch %s)', v_po.po_number, v_batch_num),
        'purchase_order', v_po.id, auth.uid()
      );
    END IF;
  END LOOP;

  UPDATE public.purchase_orders
  SET status = 'received',
      received_at = timezone('utc', now())
  WHERE id = p_purchase_order_id
  RETURNING * INTO v_po;

  PERFORM public.log_admin_activity('purchase_order.received', 'purchase_order', v_po.id::text, jsonb_build_object('po_number', v_po.po_number));
  RETURN v_po;
END;
$$;

-- 9. FEFO Batch Allocation Function (Used by place_customer_order)
CREATE OR REPLACE FUNCTION public.allocate_fefo_batches_tx(
  p_order_id uuid,
  p_order_item_id uuid,
  p_variant_id uuid,
  p_qty integer,
  p_mode text DEFAULT 'reserve' -- 'reserve' | 'deduct'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_has_batches boolean;
  v_remaining integer := p_qty;
  v_batch record;
  v_avail integer;
  v_take integer;
BEGIN
  SELECT EXISTS(SELECT 1 FROM public.inventory_batches WHERE variant_id = p_variant_id) INTO v_has_batches;
  IF NOT v_has_batches THEN
    RETURN;
  END IF;

  -- Mark expired batches so they can never be allocated
  UPDATE public.inventory_batches
  SET status = 'expired'
  WHERE variant_id = p_variant_id
    AND status = 'active'
    AND expiry_date <= CURRENT_DATE;

  -- FEFO: First-Expired-First-Out strictly among non-expired active batches
  FOR v_batch IN
    SELECT *
    FROM public.inventory_batches
    WHERE variant_id = p_variant_id
      AND status = 'active'
      AND expiry_date > CURRENT_DATE
      AND (quantity_on_hand - reserved_quantity) > 0
    ORDER BY expiry_date ASC, created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_avail := v_batch.quantity_on_hand - v_batch.reserved_quantity;
    v_take := LEAST(v_remaining, v_avail);

    IF p_mode = 'reserve' THEN
      UPDATE public.inventory_batches
      SET reserved_quantity = reserved_quantity + v_take
      WHERE id = v_batch.id;
    ELSE
      UPDATE public.inventory_batches
      SET quantity_on_hand = quantity_on_hand - v_take,
          status = CASE WHEN (quantity_on_hand - v_take) <= 0 THEN 'depleted' ELSE status END
      WHERE id = v_batch.id;
    END IF;

    INSERT INTO public.order_batch_allocations (
      order_id, order_item_id, variant_id, batch_id, quantity, allocation_state
    ) VALUES (
      p_order_id, p_order_item_id, p_variant_id, v_batch.id, v_take,
      CASE WHEN p_mode = 'reserve' THEN 'reserved' ELSE 'deducted' END
    );

    v_remaining := v_remaining - v_take;
  END LOOP;

  IF v_remaining > 0 THEN
    RAISE EXCEPTION 'Insufficient non-expired batch stock for variant %.', p_variant_id;
  END IF;
END;
$$;

-- 10. Patch place_customer_order to enforce FEFO & block expired batches
DROP FUNCTION IF EXISTS public.place_customer_order(uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.place_customer_order(
  p_address_id uuid,
  p_coupon_code text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_payment_method text DEFAULT 'cod'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles;
  v_existing_order public.orders;
  v_address public.customer_addresses;
  v_cart public.carts;
  v_pricing jsonb;
  v_method text := lower(trim(COALESCE(p_payment_method, 'cod')));
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_order_number text;
  v_order public.orders;
  v_order_item_id uuid;
  v_coupon public.coupons;
  v_line jsonb;
  v_balance public.inventory_balances;
  v_qty integer;
  v_variant_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to place an order.';
  END IF;

  IF v_method NOT IN ('razorpay', 'cod') THEN
    RAISE EXCEPTION 'Unsupported payment method.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND OR NOT v_profile.is_active THEN
    RAISE EXCEPTION 'Your account is inactive or unavailable.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE customer_id = v_user_id AND idempotency_key = trim(p_idempotency_key)
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing_order;
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  IF v_method = 'razorpay' AND NOT COALESCE(v_settings.razorpay_enabled, true) THEN
    RAISE EXCEPTION 'Online Razorpay payment is currently disabled.';
  END IF;

  v_pricing := public.calculate_order_pricing_preview(p_address_id, p_coupon_code, v_method);

  IF v_method = 'cod' AND NOT COALESCE((v_pricing ->> 'cod_allowed')::boolean, false) THEN
    RAISE EXCEPTION 'Cash on Delivery is unavailable for this delivery pincode or currently disabled.';
  END IF;

  SELECT * INTO v_address FROM public.customer_addresses WHERE id = p_address_id AND user_id = v_user_id;
  SELECT * INTO v_cart FROM public.carts WHERE user_id = v_user_id;
  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;

  v_order_number := 'EVR-' || to_char(timezone('utc', now()), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.orders (
    order_number, customer_id, status, payment_status, payment_method, currency,
    subtotal_amount, discount_amount, tax_mode, taxable_amount,
    cgst_total, sgst_total, igst_total, tax_amount, shipping_amount, shipping_tax_amount, grand_total,
    business_state_snapshot, place_of_supply_state, stock_state, coupon_code_snapshot,
    shipping_address_snapshot, billing_address_snapshot, idempotency_key
  ) VALUES (
    v_order_number, v_user_id, 'pending', 'pending', v_method, 'INR',
    (v_pricing ->> 'subtotal_amount')::numeric, (v_pricing ->> 'discount_amount')::numeric,
    COALESCE(v_pricing ->> 'tax_mode', 'inclusive'), (v_pricing ->> 'taxable_amount')::numeric,
    (v_pricing ->> 'cgst_total')::numeric, (v_pricing ->> 'sgst_total')::numeric,
    (v_pricing ->> 'igst_total')::numeric, (v_pricing ->> 'tax_amount')::numeric,
    (v_pricing ->> 'shipping_amount')::numeric, (v_pricing ->> 'shipping_tax_amount')::numeric,
    (v_pricing ->> 'grand_total')::numeric, v_pricing ->> 'business_state',
    v_pricing ->> 'place_of_supply_state',
    CASE WHEN v_method = 'razorpay' THEN 'reserved' ELSE 'deducted' END,
    v_pricing ->> 'coupon_code',
    jsonb_build_object(
      'label', v_address.label, 'recipient_name', v_address.recipient_name, 'phone', v_address.phone,
      'address_line1', v_address.address_line1, 'address_line2', v_address.address_line2,
      'landmark', v_address.landmark, 'city', v_address.city, 'state', v_address.state, 'pincode', v_address.pincode
    ),
    jsonb_build_object(
      'recipient_name', v_address.recipient_name, 'city', v_address.city, 'state', v_address.state, 'pincode', v_address.pincode
    ),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING * INTO v_order;

  PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

  FOR v_line IN SELECT * FROM jsonb_array_elements(v_pricing -> 'items') LOOP
    v_qty := (v_line ->> 'quantity')::integer;
    v_variant_id := NULLIF(v_line ->> 'variant_id', '')::uuid;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, seller_id,
      product_title_snapshot, sku_snapshot, variant_description_snapshot, hsn_sac_snapshot,
      quantity, unit_mrp, unit_price, discount_amount,
      tax_mode_snapshot, taxable_value, tax_rate_snapshot,
      cgst_amount, sgst_amount, igst_amount, tax_amount, line_total
    ) VALUES (
      v_order.id, NULLIF(v_line ->> 'product_id', '')::uuid, v_variant_id,
      NULLIF(v_line ->> 'seller_id', '')::uuid, v_line ->> 'product_title', v_line ->> 'sku',
      NULLIF(v_line ->> 'variant_name', ''), NULLIF(v_line ->> 'hsn_sac', ''), v_qty,
      (v_line ->> 'unit_mrp')::numeric, (v_line ->> 'unit_price')::numeric,
      (v_line ->> 'discount_amount')::numeric, COALESCE(v_pricing ->> 'tax_mode', 'inclusive'),
      (v_line ->> 'taxable_value')::numeric, (v_line ->> 'gst_rate')::numeric,
      (v_line ->> 'cgst_amount')::numeric, (v_line ->> 'sgst_amount')::numeric,
      (v_line ->> 'igst_amount')::numeric, (v_line ->> 'tax_amount')::numeric,
      (v_line ->> 'line_total')::numeric
    )
    RETURNING id INTO v_order_item_id;

    IF v_variant_id IS NOT NULL AND v_default_loc_id IS NOT NULL THEN
      -- Sync & expire check first if batches exist
      PERFORM public.sync_variant_balance_from_batches(v_variant_id, v_default_loc_id);

      SELECT * INTO v_balance
      FROM public.inventory_balances
      WHERE variant_id = v_variant_id AND location_id = v_default_loc_id
      FOR UPDATE;

      IF FOUND THEN
        IF (v_balance.quantity_on_hand - v_balance.reserved_quantity) < v_qty THEN
          RAISE EXCEPTION 'Insufficient non-expired stock for "%".', v_line ->> 'product_title';
        END IF;

        PERFORM public.allocate_fefo_batches_tx(
          v_order.id,
          v_order_item_id,
          v_variant_id,
          v_qty,
          CASE WHEN v_method = 'razorpay' THEN 'reserve' ELSE 'deduct' END
        );

        IF v_method = 'razorpay' THEN
          UPDATE public.inventory_balances
          SET reserved_quantity = reserved_quantity + v_qty
          WHERE id = v_balance.id;
        ELSE
          UPDATE public.inventory_balances
          SET quantity_on_hand = quantity_on_hand - v_qty
          WHERE id = v_balance.id;

          INSERT INTO public.inventory_movements (
            inventory_balance_id, variant_id, location_id, movement_type,
            quantity_delta, balance_before, balance_after, reason,
            reference_type, reference_id, actor_id
          ) VALUES (
            v_balance.id, v_variant_id, v_default_loc_id, 'order_deduction',
            -v_qty, v_balance.quantity_on_hand, v_balance.quantity_on_hand - v_qty,
            format('COD order %s placed (FEFO)', v_order_number), 'order', v_order.id, v_user_id
          );
        END IF;
      END IF;
    END IF;
  END LOOP;

  IF v_method = 'cod' THEN
    INSERT INTO public.payments (
      order_id, customer_id, provider, amount, currency, payment_method, status, signature_verified
    ) VALUES (
      v_order.id, v_user_id, 'cod', v_order.grand_total, v_order.currency, 'cod', 'pending', false
    );
  END IF;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (
    v_order.id, NULL, 'pending', v_user_id,
    CASE WHEN v_method = 'razorpay'
      THEN 'Order created; awaiting Razorpay payment confirmation'
      ELSE 'COD order placed via customer checkout'
    END
  );

  IF v_pricing ->> 'coupon_code' IS NOT NULL THEN
    SELECT * INTO v_coupon FROM public.coupons WHERE code = v_pricing ->> 'coupon_code' FOR UPDATE;
    IF FOUND THEN
      INSERT INTO public.coupon_redemptions (coupon_id, user_id, order_id, discount_amount)
      VALUES (v_coupon.id, v_user_id, v_order.id, (v_pricing ->> 'discount_amount')::numeric);

      UPDATE public.coupons SET used_count = used_count + 1 WHERE id = v_coupon.id;
    END IF;
  END IF;

  DELETE FROM public.cart_items WHERE cart_id = v_cart.id;
  RETURN v_order;
END;
$$;

-- 11. Extend confirm_razorpay_payment_tx to also finalize FEFO batch allocations
DROP FUNCTION IF EXISTS public.confirm_razorpay_payment_tx(uuid, text, text, text, numeric, boolean, jsonb, text, text);
CREATE OR REPLACE FUNCTION public.confirm_razorpay_payment_tx(
  p_order_id uuid,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_payment_method text,
  p_amount numeric,
  p_signature_verified boolean,
  p_provider_metadata jsonb DEFAULT '{}'::jsonb,
  p_source text DEFAULT 'verify_api',
  p_razorpay_qr_id text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_payment public.payments;
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_item record;
  v_alloc record;
  v_balance public.inventory_balances;
  v_next_status public.order_status_enum;
  v_clean_rzp_order_id text := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  v_clean_qr_id text := NULLIF(trim(COALESCE(p_razorpay_qr_id, '')), '');
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  IF v_order.payment_status = 'paid' AND v_order.razorpay_payment_id = p_razorpay_payment_id THEN
    RETURN v_order;
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE order_id = p_order_id
    AND (
      (v_clean_rzp_order_id IS NOT NULL AND razorpay_order_id = v_clean_rzp_order_id)
      OR (v_clean_qr_id IS NOT NULL AND razorpay_qr_id = v_clean_qr_id)
      OR razorpay_payment_id = p_razorpay_payment_id
    )
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;

  IF FOUND THEN
    UPDATE public.payments
    SET razorpay_order_id = COALESCE(v_clean_rzp_order_id, razorpay_order_id),
        razorpay_qr_id = COALESCE(v_clean_qr_id, razorpay_qr_id),
        razorpay_payment_id = p_razorpay_payment_id,
        payment_method = COALESCE(NULLIF(trim(p_payment_method), ''), payment_method),
        status = 'paid',
        signature_verified = COALESCE(p_signature_verified, signature_verified),
        captured_at = COALESCE(captured_at, timezone('utc', now())),
        provider_metadata = COALESCE(p_provider_metadata, provider_metadata)
    WHERE id = v_payment.id RETURNING * INTO v_payment;
  ELSE
    INSERT INTO public.payments (
      order_id, customer_id, provider, razorpay_order_id, razorpay_qr_id, razorpay_payment_id,
      amount, currency, payment_method, status, signature_verified, captured_at, provider_metadata
    ) VALUES (
      p_order_id, v_order.customer_id, 'razorpay', v_clean_rzp_order_id, v_clean_qr_id, p_razorpay_payment_id,
      p_amount, v_order.currency, p_payment_method, 'paid', p_signature_verified,
      timezone('utc', now()), COALESCE(p_provider_metadata, '{}'::jsonb)
    ) RETURNING * INTO v_payment;
  END IF;

  UPDATE public.payment_attempts
  SET payment_id = v_payment.id, status = 'paid', completed_at = COALESCE(completed_at, timezone('utc', now()))
  WHERE order_id = p_order_id
    AND ((v_clean_rzp_order_id IS NOT NULL AND razorpay_order_id = v_clean_rzp_order_id)
      OR (v_clean_qr_id IS NOT NULL AND razorpay_qr_id = v_clean_qr_id));

  IF v_order.stock_state = 'reserved' AND v_default_loc_id IS NOT NULL THEN
    PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

    -- Finalize FEFO batch allocations
    FOR v_alloc IN
      SELECT * FROM public.order_batch_allocations
      WHERE order_id = v_order.id AND allocation_state = 'reserved' FOR UPDATE
    LOOP
      UPDATE public.inventory_batches
      SET reserved_quantity = GREATEST(0, reserved_quantity - v_alloc.quantity),
          quantity_on_hand = GREATEST(0, quantity_on_hand - v_alloc.quantity),
          status = CASE WHEN GREATEST(0, quantity_on_hand - v_alloc.quantity) <= 0 THEN 'depleted' ELSE status END
      WHERE id = v_alloc.batch_id;

      UPDATE public.order_batch_allocations
      SET allocation_state = 'deducted'
      WHERE id = v_alloc.id;
    END LOOP;

    FOR v_item IN SELECT variant_id, quantity FROM public.order_items WHERE order_id = v_order.id LOOP
      IF v_item.variant_id IS NOT NULL THEN
        SELECT * INTO v_balance FROM public.inventory_balances
        WHERE variant_id = v_item.variant_id AND location_id = v_default_loc_id FOR UPDATE;
        IF FOUND THEN
          UPDATE public.inventory_balances
          SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity),
              quantity_on_hand = GREATEST(0, quantity_on_hand - v_item.quantity)
          WHERE id = v_balance.id;

          INSERT INTO public.inventory_movements (
            inventory_balance_id, variant_id, location_id, movement_type,
            quantity_delta, balance_before, balance_after, reason,
            reference_type, reference_id, actor_id
          ) VALUES (
            v_balance.id, v_item.variant_id, v_default_loc_id, 'order_deduction',
            -v_item.quantity, v_balance.quantity_on_hand, GREATEST(0, v_balance.quantity_on_hand - v_item.quantity),
            format('Payment verified (%s) for order %s', p_razorpay_payment_id, v_order.order_number),
            'order', v_order.id, v_order.customer_id
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  v_next_status := CASE
    WHEN v_order.status = 'pending' AND COALESCE(v_settings.auto_confirm_paid_orders, true) THEN 'confirmed'
    ELSE v_order.status
  END;

  UPDATE public.orders
  SET payment_status = 'paid',
      payment_method = 'razorpay',
      razorpay_order_id = COALESCE(v_clean_rzp_order_id, razorpay_order_id),
      razorpay_payment_id = p_razorpay_payment_id,
      paid_at = COALESCE(paid_at, timezone('utc', now())),
      stock_state = CASE WHEN stock_state = 'reserved' THEN 'deducted' ELSE stock_state END,
      status = v_next_status
  WHERE id = v_order.id RETURNING * INTO v_order;

  IF v_next_status IS DISTINCT FROM 'pending' THEN
    INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
    VALUES (
      v_order.id, 'pending', v_next_status, v_order.customer_id,
      format('Payment verified (%s via %s)', p_razorpay_payment_id, p_source)
    );
  END IF;

  IF COALESCE(v_settings.invoice_generation_event, 'payment_confirmed') = 'payment_confirmed' THEN
    PERFORM public.generate_invoice_for_order(v_order.id, 'payment_confirmed');
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    v_order.customer_id, 'system', 'payment.verified', 'order', v_order.id::text,
    jsonb_build_object('order_number', v_order.order_number, 'razorpay_payment_id', p_razorpay_payment_id, 'amount', p_amount, 'source', p_source)
  );

  RETURN v_order;
END;
$$;

-- 12. Patch update_order_status_safe to also release/restore FEFO batch allocations on cancellation
DROP FUNCTION IF EXISTS public.update_order_status_safe(uuid, public.order_status_enum, text);
CREATE OR REPLACE FUNCTION public.update_order_status_safe(
  p_order_id uuid,
  p_new_status public.order_status_enum,
  p_note text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_old_status public.order_status_enum;
  v_allowed boolean := false;
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_item record;
  v_alloc record;
  v_balance public.inventory_balances;
BEGIN
  IF p_new_status = 'cancelled' THEN
    IF NOT (public.has_permission('orders.cancel') OR public.has_permission('orders.write')) THEN
      RAISE EXCEPTION 'Unauthorized: missing orders.cancel or orders.write permission.';
    END IF;
  ELSE
    IF NOT public.has_permission('orders.write') THEN
      RAISE EXCEPTION 'Unauthorized: missing orders.write permission.';
    END IF;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  v_old_status := v_order.status;
  IF v_old_status = p_new_status THEN
    RETURN v_order;
  END IF;

  v_allowed := CASE v_old_status
    WHEN 'pending' THEN p_new_status IN ('confirmed', 'processing', 'cancelled')
    WHEN 'confirmed' THEN p_new_status IN ('processing', 'shipped', 'cancelled')
    WHEN 'processing' THEN p_new_status IN ('shipped', 'cancelled')
    WHEN 'shipped' THEN p_new_status IN ('delivered', 'returned')
    WHEN 'delivered' THEN p_new_status IN ('returned')
    ELSE false
  END;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Invalid order status transition: % -> %.', v_old_status, p_new_status;
  END IF;

  IF p_new_status = 'cancelled' AND v_order.stock_state IN ('reserved', 'deducted') THEN
    SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
    IF v_default_loc_id IS NOT NULL THEN
      PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

      -- Restore FEFO batch allocations
      FOR v_alloc IN
        SELECT * FROM public.order_batch_allocations
        WHERE order_id = v_order.id AND allocation_state IN ('reserved', 'deducted') FOR UPDATE
      LOOP
        IF v_alloc.allocation_state = 'reserved' THEN
          UPDATE public.inventory_batches
          SET reserved_quantity = GREATEST(0, reserved_quantity - v_alloc.quantity)
          WHERE id = v_alloc.batch_id;
        ELSE
          UPDATE public.inventory_batches
          SET quantity_on_hand = quantity_on_hand + v_alloc.quantity,
              status = CASE WHEN expiry_date > CURRENT_DATE THEN 'active' ELSE 'expired' END
          WHERE id = v_alloc.batch_id;
        END IF;

        UPDATE public.order_batch_allocations
        SET allocation_state = 'released'
        WHERE id = v_alloc.id;
      END LOOP;

      FOR v_item IN SELECT variant_id, quantity FROM public.order_items WHERE order_id = v_order.id LOOP
        IF v_item.variant_id IS NOT NULL THEN
          SELECT * INTO v_balance FROM public.inventory_balances
          WHERE variant_id = v_item.variant_id AND location_id = v_default_loc_id FOR UPDATE;
          IF FOUND THEN
            IF v_order.stock_state = 'reserved' THEN
              UPDATE public.inventory_balances
              SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity)
              WHERE id = v_balance.id;
            ELSE
              UPDATE public.inventory_balances
              SET quantity_on_hand = quantity_on_hand + v_item.quantity
              WHERE id = v_balance.id;

              INSERT INTO public.inventory_movements (
                inventory_balance_id, variant_id, location_id, movement_type,
                quantity_delta, balance_before, balance_after, reason,
                reference_type, reference_id, actor_id
              ) VALUES (
                v_balance.id, v_item.variant_id, v_default_loc_id, 'return_restock',
                v_item.quantity, v_balance.quantity_on_hand, v_balance.quantity_on_hand + v_item.quantity,
                format('Order %s cancelled; stock restored', v_order.order_number),
                'order', v_order.id, auth.uid()
              );
            END IF;
          END IF;
        END IF;
      END LOOP;
    END IF;
  END IF;

  UPDATE public.orders
  SET status = p_new_status,
      stock_state = CASE WHEN p_new_status = 'cancelled' THEN 'released' ELSE stock_state END
  WHERE id = p_order_id RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (p_order_id, v_old_status, p_new_status, auth.uid(), p_note);

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  IF (p_new_status = 'shipped' AND v_settings.invoice_generation_event = 'order_dispatched')
     OR (p_new_status = 'delivered' AND v_settings.invoice_generation_event IN ('order_dispatched', 'order_delivered')) THEN
    PERFORM public.generate_invoice_for_order(v_order.id, v_settings.invoice_generation_event);
  END IF;

  PERFORM public.log_admin_activity(
    'order.status_updated', 'order', p_order_id::text,
    jsonb_build_object('order_number', v_order.order_number, 'from', v_old_status, 'to', p_new_status, 'note', p_note)
  );

  RETURN v_order;
END;
$$;


-- === SOURCE: database_everest_seed.sql ===
-- =============================================================================
-- EVEREST SPICES E-COMMERCE PLATFORM — AUTHENTIC CATALOGUE & CONFIG SEED
-- Run AFTER database_setup.sql and database_phase2..6 migrations.
-- Note: Where official packaging/ingredients/nutritional/batch details are not
-- publicly verified, fields remain NULL / configurable in the Admin Panel.
-- =============================================================================

-- 1. Clean out unrelated TRENDZO template categories if unreferenced
DELETE FROM public.categories
WHERE slug IN (
  'electronics', 'wearables', 'clothing-and-fashion',
  'home-appliances', 'sports-and-fitness', 'gaming', 'furniture'
)
AND NOT EXISTS (
  SELECT 1 FROM public.products p WHERE p.category_id = public.categories.id
);

-- 2. Seed exact 7 Everest-inspired Categories
INSERT INTO public.categories (parent_id, name, slug, description, image_url, display_order, is_active)
VALUES
  (NULL, 'Blended Spices', 'blended-spices', 'Signature Indian spice blends for curries, street food, and regional delicacies.', '/assets/spices/cat-blended.jpg', 1, true),
  (NULL, 'Pure Spices', 'pure-spices', 'Single-origin ground spices including Turmeric, Red Chilli, and Coriander.', '/assets/spices/cat-pure.jpg', 2, true),
  (NULL, 'Asafoetida', 'asafoetida', 'Aromatic compounded hing powders crafted for authentic Indian tempering (tadka).', '/assets/spices/cat-asafoetida.jpg', 3, true),
  (NULL, 'Exotic Range', 'exotic-range', 'Specialty festive spices including pure Saffron and royal seasoning blends.', '/assets/spices/cat-exotic.jpg', 4, true),
  (NULL, 'Paste', 'paste', 'Convenient ready-to-cook culinary pastes including Ginger Garlic Paste.', '/assets/spices/cat-paste.jpg', 5, true),
  (NULL, 'Tasteeto', 'tasteeto', 'Modern Italian and continental herb seasonings for pasta, pizza, and snacks.', '/assets/spices/cat-tasteeto.jpg', 6, true),
  (NULL, 'Eazy Chef', 'eazy-chef', 'Instant restaurant-style cooking mixes for quick everyday meals.', '/assets/spices/cat-eazychef.svg', 7, true)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    image_url = EXCLUDED.image_url,
    display_order = EXCLUDED.display_order,
    is_active = true,
    is_archived = false;

-- 3. Seed Brand (Demonstration Reference — Configurable in Admin)
INSERT INTO public.brands (name, slug, description, is_active)
VALUES (
  'Everest (Demo Reference)',
  'everest',
  'Demonstration spice catalog modeled after Everest Spices official range. Brand assets and details are configurable in Admin.',
  true
)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    is_active = true;

-- 4. Seed HSN / GST Categories for Spices & Culinary Mixes (Configurable in Admin)
INSERT INTO public.tax_categories (id, name, hsn_sac_code, description, is_active)
SELECT gen_random_uuid(), v.name, v.hsn, v.descr, true
FROM (
  VALUES
    ('Spices & Masalas (HSN 0910)', '0910', 'Standard spice powders and blended masalas — rate configurable in Admin'),
    ('Chillies & Pepper (HSN 0904)', '0904', 'Red chilli powders and peppercorns — rate configurable in Admin'),
    ('Culinary Pastes & Mixes (HSN 2103)', '2103', 'Ready-to-cook mixes, sauces, and pastes — rate configurable in Admin')
) AS v(name, hsn, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_categories tc WHERE tc.hsn_sac_code = v.hsn
);

INSERT INTO public.tax_rates (tax_category_id, label, gst_percentage, cgst_percentage, sgst_percentage, igst_percentage, effective_from, is_active, notes)
SELECT tc.id,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 'GST 12% (Pastes & Mixes)' ELSE 'GST 5% (Spices)' END,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 12 ELSE 5 END,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 6 ELSE 2.5 END,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 6 ELSE 2.5 END,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 12 ELSE 5 END,
  CURRENT_DATE - 30,
  true,
  'Default configurable GST rate; verify with tax advisor and update in Tax Settings.'
FROM public.tax_categories tc
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_rates tr WHERE tr.tax_category_id = tc.id
);

-- 5. Seed Attributes (Pack Weight)
INSERT INTO public.attributes (name, code, input_type, is_filterable, is_variant_axis, is_active)
VALUES ('Pack Weight', 'pack_weight', 'select', true, true, true)
ON CONFLICT (code) DO NOTHING;

-- 6. Seed Default Shipping Zone & Sample Serviceable Pincodes (Configurable in Admin)
INSERT INTO public.shipping_zones (name, description, states, is_active)
VALUES ('Pan-India Spice Delivery', 'Standard domestic spice shipping zone', ARRAY['Maharashtra', 'Karnataka', 'Gujarat', 'Delhi', 'Tamil Nadu'], true)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.shipping_rules (zone_id, name, rule_type, min_order_value, max_order_value, charge_amount, estimated_days_min, estimated_days_max, first_order_free_enabled, is_active)
SELECT z.id, 'Standard Spice Delivery (Under ₹499)', 'order_value_slab', 0, 498.99, 40, 2, 5, false, true
FROM public.shipping_zones z
WHERE z.name = 'Pan-India Spice Delivery'
  AND NOT EXISTS (SELECT 1 FROM public.shipping_rules sr WHERE sr.name = 'Standard Spice Delivery (Under ₹499)');

INSERT INTO public.shipping_rules (zone_id, name, rule_type, min_order_value, max_order_value, charge_amount, estimated_days_min, estimated_days_max, first_order_free_enabled, is_active)
SELECT z.id, 'Free Spice Delivery (₹499 & Above)', 'order_value_slab', 499, NULL, 0, 2, 5, false, true
FROM public.shipping_zones z
WHERE z.name = 'Pan-India Spice Delivery'
  AND NOT EXISTS (SELECT 1 FROM public.shipping_rules sr WHERE sr.name = 'Free Spice Delivery (₹499 & Above)');

INSERT INTO public.serviceable_pincodes (pincode, city, state, zone_id, is_serviceable, is_cod_available, estimated_days)
SELECT v.pin, v.city, v.state, z.id, true, true, v.days
FROM (
  VALUES
    ('400001', 'Mumbai', 'Maharashtra', 2),
    ('560001', 'Bengaluru', 'Karnataka', 3),
    ('110001', 'New Delhi', 'Delhi', 4),
    ('380001', 'Ahmedabad', 'Gujarat', 3),
    ('600001', 'Chennai', 'Tamil Nadu', 4)
) AS v(pin, city, state, days)
CROSS JOIN (SELECT id FROM public.shipping_zones WHERE name = 'Pan-India Spice Delivery' LIMIT 1) z
ON CONFLICT (pincode) DO NOTHING;

-- 7. Update Global Website Settings for Everest Demo Identity
UPDATE public.website_settings
SET site_name = 'Everest Spices (Demo)',
    tagline = 'Authentic Indian Spices & Masalas — Bring home the rich taste of Indian cooking.',
    default_theme = 'light',
    platform_legal_name = 'Everest Spices Reference Demo Store',
    platform_state = 'Maharashtra',
    platform_state_code = '27',
    gst_pricing_mode = 'inclusive',
    invoice_prefix = 'EVR',
    razorpay_enabled = true,
    razorpay_mode = 'test',
    cod_enabled = true,
    announcement_text = 'Freshly Packed Indian Spices | Free Delivery on Orders Above ₹499 | Razorpay Test Mode Active',
    announcement_active = true
WHERE setting_key = 'global';

-- 8. Seed Verified Product Catalogue + Weight Variants + Non-Expired FEFO Batches
DO $$
DECLARE
  v_brand_id uuid;
  v_loc_id uuid;
  v_tax_spice uuid;
  v_tax_paste uuid;
  v_cat_blended uuid;
  v_cat_pure uuid;
  v_cat_hing uuid;
  v_cat_exotic uuid;
  v_cat_paste uuid;
  v_cat_tasteeto uuid;
  v_cat_eazy uuid;
  v_sup_id uuid;
  v_prod_id uuid;
  v_var_id uuid;
  rec record;
BEGIN
  SELECT id INTO v_brand_id FROM public.brands WHERE slug = 'everest' LIMIT 1;
  SELECT id INTO v_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  SELECT id INTO v_tax_spice FROM public.tax_categories WHERE hsn_sac_code = '0910' LIMIT 1;
  SELECT id INTO v_tax_paste FROM public.tax_categories WHERE hsn_sac_code = '2103' LIMIT 1;

  SELECT id INTO v_cat_blended FROM public.categories WHERE slug = 'blended-spices' LIMIT 1;
  SELECT id INTO v_cat_pure FROM public.categories WHERE slug = 'pure-spices' LIMIT 1;
  SELECT id INTO v_cat_hing FROM public.categories WHERE slug = 'asafoetida' LIMIT 1;
  SELECT id INTO v_cat_exotic FROM public.categories WHERE slug = 'exotic-range' LIMIT 1;
  SELECT id INTO v_cat_paste FROM public.categories WHERE slug = 'paste' LIMIT 1;
  SELECT id INTO v_cat_tasteeto FROM public.categories WHERE slug = 'tasteeto' LIMIT 1;
  SELECT id INTO v_cat_eazy FROM public.categories WHERE slug = 'eazy-chef' LIMIT 1;

  INSERT INTO public.suppliers (business_name, contact_person, city, state, is_active)
  VALUES ('Spice Mill Supply Co. (Configurable)', 'Procurement Desk', 'Mumbai', 'Maharashtra', true)
  ON CONFLICT DO NOTHING;
  SELECT id INTO v_sup_id FROM public.suppliers LIMIT 1;

  FOR rec IN
    SELECT * FROM (
      VALUES
        ('Everest Chilli Powder', 'everest-chilli-powder', 'EVR-PURE-CHL', v_cat_pure, v_tax_spice, 50, 45, 100, '100 g', true, '/assets/spices/pack-chilli.jpg', 'Fine ground red chilli powder for vibrant colour and sharp heat. Full ingredients & nutritional details configurable in Admin.'),
        ('Everest Turmeric Powder', 'everest-turmeric-powder', 'EVR-PURE-TRM', v_cat_pure, v_tax_spice, 45, 40, 100, '100 g', true, '/assets/spices/pack-turmeric.jpg', 'Golden turmeric powder selected for high curcumin colour and earthy aroma. Full details configurable in Admin.'),
        ('Everest Garam Masala', 'everest-garam-masala', 'EVR-BLND-GRM', v_cat_blended, v_tax_spice, 74, 65, 100, '100 g', true, '/assets/spices/pack-garam.jpg', 'Aromatic finishing blend of warm whole spices. Full ingredients & nutritional details configurable in Admin.'),
        ('Everest Coriander Powder', 'everest-coriander-powder', 'EVR-PURE-COR', v_cat_pure, v_tax_spice, 42, 38, 100, '100 g', true, '/assets/spices/pack-coriander.jpg', 'Fragrant ground coriander seeds adding natural body to curries. Full details configurable in Admin.'),
        ('Everest Shahi Biryani Masala', 'everest-shahi-biryani-masala', 'EVR-BLND-BRY', v_cat_blended, v_tax_spice, 61, 52, 50, '50 g', true, '/assets/spices/pack-biryani.jpg', 'Royal spice blend tailored for layered biryanis and pulao. Full details configurable in Admin.'),
        ('Everest Kitchen King Masala', 'everest-kitchen-king-masala', 'EVR-BLND-KKM', v_cat_blended, v_tax_spice, 88, 78, 100, '100 g', true, '/assets/spices/pack-kitchenking.jpg', 'Versatile everyday vegetable curry masala blend. Full details configurable in Admin.'),
        ('Everest Pav Bhaji Masala', 'everest-pav-bhaji-masala', 'EVR-BLND-PBM', v_cat_blended, v_tax_spice, 85, 76, 100, '100 g', false, '/assets/spices/pack-pavbhaji.jpg', 'Classic Mumbai street-style spice blend for rich bhaji. Full details configurable in Admin.'),
        ('Everest Chhole Masala', 'everest-chhole-masala', 'EVR-BLND-CHL', v_cat_blended, v_tax_spice, 82, 74, 100, '100 g', false, '/assets/spices/pack-chhole.jpg', 'Tangy, robust blend crafted for Punjabi chickpea curry. Full details configurable in Admin.'),
        ('Everest Sambhar Masala', 'everest-sambhar-masala', 'EVR-BLND-SBM', v_cat_blended, v_tax_spice, 80, 72, 100, '100 g', false, '/assets/spices/pack-sambhar.jpg', 'Traditional South Indian lentil and vegetable stew masala. Full details configurable in Admin.'),
        ('Everest Kashmiri Lal Chilli', 'everest-kashmiri-lal', 'EVR-PURE-KSH', v_cat_pure, v_tax_spice, 110, 98, 100, '100 g', true, '/assets/spices/pack-chilli.jpg', 'Rich deep-red chilli powder with gentle heat. Full details configurable in Admin.'),
        ('Everest Yellow Hing Powder', 'everest-yellow-hing', 'EVR-HING-YLW', v_cat_hing, v_tax_spice, 95, 88, 50, '50 g', false, '/assets/spices/pack-hing.jpg', 'Compounded asafoetida for aromatic tempering in dals and curries. Full details configurable in Admin.'),
        ('Everest Saffron (Kesar)', 'everest-saffron-kesar', 'EVR-EXOT-SFR', v_cat_exotic, v_tax_spice, 350, 325, 1, '1 g', false, '/assets/spices/pack-exotic.jpg', 'Specialty saffron strands for royal desserts and biryanis. Price & specs configurable in Admin.'),
        ('Everest Ginger Garlic Paste', 'everest-ginger-garlic-paste', 'EVR-PAST-GGP', v_cat_paste, v_tax_paste, 65, 58, 200, '200 g', false, '/assets/spices/pack-paste.jpg', 'Ready-to-use culinary ginger garlic paste. Full details configurable in Admin.'),
        ('Everest Tasteeto Pasta Spice Mix', 'everest-tasteeto-pasta', 'EVR-TAST-PST', v_cat_tasteeto, v_tax_paste, 99, 89, 55, '55 g', true, '/assets/spices/pack-tasteeto.jpg', 'Herb-rich seasoning blend with oregano, basil, and garlic notes. Full details configurable in Admin.'),
        ('Everest Eazy Chef Paneer Tikka Mix', 'everest-eazy-chef-paneer-tikka', 'EVR-EAZY-PTM', v_cat_eazy, v_tax_paste, 60, 54, 60, '60 g', true, '/assets/spices/pack-eazychef.jpg', 'Instant restaurant-style Paneer Tikka Masala cooking mix. Full details configurable in Admin.')
    ) AS t(title, slug, sku, cat_id, tax_id, mrp, price, weight_g, weight_lbl, featured, img, summary)
  LOOP
    INSERT INTO public.products (
      title, slug, sku, summary, description, category_id, brand_id, is_platform_owned,
      tax_category_id, currency, mrp, selling_price, weight_grams, status, moderation_status, is_featured,
      storage_instructions, is_veg, hsn_code
    ) VALUES (
      rec.title, rec.slug, rec.sku, rec.summary,
      rec.summary || ' Manufactured date, expiry date, batch number, ingredients, and nutrition facts are tracked via Admin batch & product management.',
      rec.cat_id, v_brand_id, true, rec.tax_id, 'INR', rec.mrp, rec.price, rec.weight_g,
      'active', 'approved', rec.featured,
      'Store in a cool, dry place away from direct sunlight.', true,
      CASE WHEN rec.tax_id = v_tax_paste THEN '2103' ELSE '0910' END
    )
    ON CONFLICT (slug) DO UPDATE
    SET title = EXCLUDED.title,
        mrp = EXCLUDED.mrp,
        selling_price = EXCLUDED.selling_price,
        is_featured = EXCLUDED.is_featured,
        status = 'active',
        moderation_status = 'approved'
    RETURNING id INTO v_prod_id;

    INSERT INTO public.product_images (product_id, storage_path, public_url, alt_text, is_primary, sort_order)
    SELECT v_prod_id, rec.slug || '.svg', rec.img, rec.title, true, 0
    WHERE NOT EXISTS (
      SELECT 1 FROM public.product_images pi WHERE pi.product_id = v_prod_id AND pi.is_primary = true
    );

    INSERT INTO public.product_variants (
      product_id, sku, variant_name, mrp, selling_price, weight_grams, weight_label, is_default, is_active
    ) VALUES (
      v_prod_id, rec.sku || '-' || rec.weight_g || 'G', rec.weight_lbl, rec.mrp, rec.price, rec.weight_g, rec.weight_lbl, true, true
    )
    ON CONFLICT (sku) DO UPDATE
    SET mrp = EXCLUDED.mrp,
        selling_price = EXCLUDED.selling_price,
        weight_grams = EXCLUDED.weight_grams,
        weight_label = EXCLUDED.weight_label
    RETURNING id INTO v_var_id;

    IF v_loc_id IS NOT NULL AND v_var_id IS NOT NULL THEN
      INSERT INTO public.inventory_batches (
        variant_id, location_id, supplier_id, batch_number,
        manufacturing_date, expiry_date, quantity_received, quantity_on_hand, reserved_quantity, status
      ) VALUES (
        v_var_id, v_loc_id, v_sup_id, rec.sku || '-B001',
        CURRENT_DATE - 15, CURRENT_DATE + 350, 120, 120, 0, 'active'
      )
      ON CONFLICT (variant_id, batch_number) DO NOTHING;

      PERFORM public.sync_variant_balance_from_batches(v_var_id, v_loc_id);
    END IF;
  END LOOP;
END $$;

-- 9. Seed Sample Recipes (Editable in Admin / Recipes)
INSERT INTO public.recipes (title, slug, category_tag, prep_time_minutes, cook_time_minutes, servings, difficulty, image_url, summary, ingredients, steps, featured_product_slugs, is_published)
VALUES
  (
    'Classic Punjabi Chhole Masala',
    'classic-punjabi-chhole',
    'Blended Spices',
    15, 30, 4, 'Easy', '/assets/spices/cat-blended.jpg',
    'Rich, tangy chickpea curry finished with aromatic Chhole Masala and a sizzling hing-ginger tadka.',
    '["250g soaked chickpeas (chana)", "2 finely chopped onions & 2 pureed tomatoes", "2 tbsp Everest Chhole Masala", "1 tsp Everest Kashmiri Lal Chilli", "1/2 tsp Everest Turmeric Powder", "Pinch of Everest Yellow Hing"]'::jsonb,
    '["Pressure cook soaked chickpeas with tea-bag or whole spices until tender.", "Sauté onions in oil until golden, add ginger-garlic paste and tomato puree.", "Stir in Turmeric, Kashmiri Lal, and Chhole Masala until oil separates.", "Simmer cooked chickpeas for 12 minutes and finish with hot hing tadka."]'::jsonb,
    '["everest-chhole-masala", "everest-kashmiri-lal", "everest-yellow-hing"]'::jsonb,
    true
  ),
  (
    'Royal Hyderabadi Veg Shahi Biryani',
    'royal-shahi-biryani',
    'Exotic Range',
    25, 35, 4, 'Medium', '/assets/spices/pack-biryani.jpg',
    'Fragrant aged basmati rice layered with spiced vegetables, saffron milk, and Shahi Biryani Masala.',
    '["2 cups aged basmati rice", "2 tbsp Everest Shahi Biryani Masala", "1/2 tsp Everest Turmeric Powder", "Few strands Everest Saffron (Kesar) soaked in warm milk", "Mint, coriander, fried onions (birista)"]'::jsonb,
    '["Parboil basmati rice to 70% doneness with whole spices.", "Cook mixed vegetables with yogurt, Shahi Biryani Masala, and turmeric.", "Layer rice over vegetable base, drizzle saffron milk and birista.", "Seal pot (dum) on low heat for 18 minutes and serve with raita."]'::jsonb,
    '["everest-shahi-biryani-masala", "everest-saffron-kesar", "everest-turmeric-powder"]'::jsonb,
    true
  ),
  (
    'Mumbai Street-Style Pav Bhaji',
    'mumbai-pav-bhaji',
    'Blended Spices',
    15, 25, 4, 'Easy', '/assets/spices/pack-pavbhaji.jpg',
    'Buttery mashed vegetable medley bursting with authentic Pav Bhaji Masala and Kashmiri Lal colour.',
    '["4 boiled potatoes, cauliflower, peas, capsicum", "2.5 tbsp Everest Pav Bhaji Masala", "1 tbsp Everest Kashmiri Lal Chilli", "1 tbsp Everest Ginger Garlic Paste", "Butter & toasted pav buns"]'::jsonb,
    '["Boil and mash vegetables smoothly.", "Sauté onions, capsicum, and Ginger Garlic Paste in generous butter.", "Add tomatoes, Pav Bhaji Masala, and Kashmiri Lal; mash well on tawa.", "Simmer with mashed veggies, top with butter, and serve with toasted pav."]'::jsonb,
    '["everest-pav-bhaji-masala", "everest-kashmiri-lal", "everest-ginger-garlic-paste"]'::jsonb,
    true
  )
ON CONFLICT (slug) DO NOTHING;
