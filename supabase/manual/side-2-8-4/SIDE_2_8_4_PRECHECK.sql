-- SIDE 2.8.4 | PRECHECK de dependencias (solo lectura)
SELECT current_database() AS database_name, current_user AS sql_role;
SELECT item, available FROM (
  VALUES
    ('organizations', to_regclass('public.organizations') IS NOT NULL),
    ('app_users', to_regclass('public.app_users') IS NOT NULL),
    ('organization_memberships', to_regclass('public.organization_memberships') IS NOT NULL),
    ('side_28_projects', to_regclass('public.side_28_projects') IS NOT NULL),
    ('side_28_tasks', to_regclass('public.side_28_tasks') IS NOT NULL),
    ('side_28_notifications', to_regclass('public.side_28_notifications') IS NOT NULL),
    ('side_current_user_id()', to_regprocedure('public.side_current_user_id()') IS NOT NULL),
    ('side_is_org_member(uuid)', to_regprocedure('public.side_is_org_member(uuid)') IS NOT NULL),
    ('side_28_is_workspace_editor(uuid)', to_regprocedure('public.side_28_is_workspace_editor(uuid)') IS NOT NULL),
    ('side_28_is_workspace_manager(uuid)', to_regprocedure('public.side_28_is_workspace_manager(uuid)') IS NOT NULL)
) AS dependencies(item, available)
ORDER BY item;

SELECT CASE WHEN bool_and(available) THEN 'LISTO_PARA_MIGRACION_2_8_4'
            ELSE 'FALTAN_DEPENDENCIAS_2_8_3_O_CORE' END AS resultado
FROM (
  VALUES
    (to_regclass('public.organizations') IS NOT NULL),
    (to_regclass('public.app_users') IS NOT NULL),
    (to_regclass('public.organization_memberships') IS NOT NULL),
    (to_regclass('public.side_28_projects') IS NOT NULL),
    (to_regclass('public.side_28_tasks') IS NOT NULL),
    (to_regprocedure('public.side_current_user_id()') IS NOT NULL),
    (to_regprocedure('public.side_is_org_member(uuid)') IS NOT NULL),
    (to_regprocedure('public.side_28_is_workspace_editor(uuid)') IS NOT NULL),
    (to_regprocedure('public.side_28_is_workspace_manager(uuid)') IS NOT NULL)
) AS checks(available);
