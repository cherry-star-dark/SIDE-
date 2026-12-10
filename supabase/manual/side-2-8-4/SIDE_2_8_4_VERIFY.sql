-- SIDE 2.8.4 | Verificación posterior a la migración (solo lectura)
SELECT table_name
FROM information_schema.tables
WHERE table_schema='public'
  AND table_name IN (
    'side_284_documents','side_284_task_subtasks','side_284_task_comments',
    'side_284_approval_requests','side_284_approval_events'
  )
ORDER BY table_name;

SELECT routine_name
FROM information_schema.routines
WHERE routine_schema='public'
  AND routine_name IN (
    'side_284_dashboard_summary','side_284_review_approval',
    'side_284_storage_org_allowed','side_284_storage_delete_allowed'
  )
ORDER BY routine_name;

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema='public' AND table_name='side_28_tasks'
  AND column_name IN ('start_at','estimated_hours','actual_hours','category','completion_notes','sort_order')
ORDER BY column_name;

SELECT id,name,public,file_size_limit
FROM storage.buckets WHERE id='side-company-documents';

SELECT tablename, policyname, cmd
FROM pg_policies
WHERE schemaname='public'
  AND tablename IN ('side_284_documents','side_284_approval_requests','side_284_task_subtasks','side_284_task_comments')
ORDER BY tablename,policyname;
