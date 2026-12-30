-- =============================================================================
-- PHASE 7: UNIFY ADMIN & SUPER ADMIN CAPABILITIES
-- Makes the standard 'admin' role directly carry full Super Admin permissions
-- and RLS privileges so only a single Admin tier is needed operationally.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.current_user_role_code() IN ('super_admin', 'admin'), false);
$$;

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

  IF NOT public.is_admin_or_super() THEN
    IF NOT public.has_permission('staff_admin.write') THEN
      RAISE EXCEPTION 'Unauthorized: missing role management permission.';
    END IF;
    IF v_target_role.is_admin_tier OR COALESCE(v_existing_role.is_admin_tier, false) THEN
      RAISE EXCEPTION 'Unauthorized: only Administrators can create or modify Admin roles.';
    END IF;
  END IF;

  IF p_target_user_id = auth.uid() AND (p_role_code NOT IN ('super_admin', 'admin') OR p_is_active = false) THEN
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

UPDATE public.roles
SET description = 'Full administrative authority across catalog, inventory, orders, payments, staff, roles, and settings'
WHERE code = 'admin';
