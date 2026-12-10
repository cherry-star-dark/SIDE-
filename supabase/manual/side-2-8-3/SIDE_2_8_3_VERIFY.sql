-- SIDE 2.8.3 | Verificación posterior de objetos y capacidad de colaboradores
-- Solo lectura. No comprueba auth.uid() porque SQL Editor normalmente no usa el JWT de SIDE.

WITH objects AS (
  SELECT 'side_28_projects' AS objeto, to_regclass('public.side_28_projects') IS NOT NULL AS disponible
  UNION ALL SELECT 'side_28_project_members', to_regclass('public.side_28_project_members') IS NOT NULL
  UNION ALL SELECT 'side_28_workspace_member_roles', to_regclass('public.side_28_workspace_member_roles') IS NOT NULL
  UNION ALL SELECT 'side_28_tasks', to_regclass('public.side_28_tasks') IS NOT NULL
  UNION ALL SELECT 'side_28_workspace_invites', to_regclass('public.side_28_workspace_invites') IS NOT NULL
  UNION ALL SELECT 'side_28_calendar_events', to_regclass('public.side_28_calendar_events') IS NOT NULL
  UNION ALL SELECT 'side_28_notifications', to_regclass('public.side_28_notifications') IS NOT NULL
  UNION ALL SELECT 'side_28_is_workspace_editor(uuid)', to_regprocedure('public.side_28_is_workspace_editor(uuid)') IS NOT NULL
  UNION ALL SELECT 'side_28_create_workspace_invite(uuid,text,text)', to_regprocedure('public.side_28_create_workspace_invite(uuid,text,text)') IS NOT NULL
  UNION ALL SELECT 'side_28_redeem_workspace_invite(text)', to_regprocedure('public.side_28_redeem_workspace_invite(text)') IS NOT NULL
  UNION ALL SELECT 'side_28_update_license_plan(text,text,text,numeric,text,boolean,integer)', to_regprocedure('public.side_28_update_license_plan(text,text,text,numeric,text,boolean,integer)') IS NOT NULL
)
SELECT objeto, CASE WHEN disponible THEN 'INSTALADO' ELSE 'FALTA' END AS estado
FROM objects
ORDER BY objeto;

-- Confirma que los precios actuales se conservaron y muestra los límites configurados.
SELECT plan_code, plan_name, duration_months, price_amount, currency, is_active,
       collaborator_seat_limit,
       CASE WHEN collaborator_seat_limit IS NULL THEN 'PENDIENTE DE CONFIGURAR'
            ELSE collaborator_seat_limit::text || ' integrantes' END AS capacidad_colaborativa
FROM public.side_license_plans
ORDER BY duration_months, plan_code;
