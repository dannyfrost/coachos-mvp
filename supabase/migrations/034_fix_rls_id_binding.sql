-- Fix unqualified `id` inside RLS subqueries. In a subquery, an unqualified `id` binds to the
-- INNER table (clients.id / staff_assignments.id / plan_assignments.id), not the policy table.
-- Effects before this fix:
--   * platform_users_coach_select_workspace: `cl.id = id` is always true, so any coach with at
--     least one client could SELECT every platform_users row across tenants (cross-tenant leak).
--   * plans_assistant_select_assigned / plans_client_select_assigned: `pa.plan_id = id` is always
--     false, so those roles could not read assigned plans through RLS.
-- Fix: qualify with the policy table name.

DROP POLICY IF EXISTS platform_users_coach_select_workspace ON public.platform_users;
CREATE POLICY platform_users_coach_select_workspace ON public.platform_users
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (
    private.get_my_role() = 'coach'
    AND (
      EXISTS (
        SELECT 1
          FROM public.clients cl
         WHERE cl.id = platform_users.id
           AND cl.coach_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1
          FROM public.staff_assignments sa
         WHERE sa.user_id = platform_users.id
           AND sa.coach_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS plans_assistant_select_assigned ON public.plans;
CREATE POLICY plans_assistant_select_assigned ON public.plans
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (
    private.get_my_role() = 'assistant'
    AND EXISTS (
      SELECT 1
        FROM public.plan_assignments pa
       WHERE pa.plan_id = plans.id
         AND private.is_my_assigned_client(pa.client_id)
    )
  );

DROP POLICY IF EXISTS plans_client_select_assigned ON public.plans;
CREATE POLICY plans_client_select_assigned ON public.plans
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (
    private.get_my_role() = 'client'
    AND EXISTS (
      SELECT 1
        FROM public.plan_assignments pa
       WHERE pa.plan_id = plans.id
         AND pa.client_id = auth.uid()
         AND pa.status = 'active'
    )
  );
