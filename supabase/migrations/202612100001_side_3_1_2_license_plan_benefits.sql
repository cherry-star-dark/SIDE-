-- ============================================================================
-- SIDE 3.1.2 | Descripciones comerciales y beneficios de los cuatro tamaños
-- Actualiza exclusivamente texto y listas de beneficios. No modifica precios,
-- vigencias, solicitudes, tokens, suscripciones ni límites configurados.
-- Requiere haber aplicado SIDE 3.1.0 y SIDE 3.1.1.
-- ============================================================================
BEGIN;

DO $preflight$
DECLARE
  v_count integer;
BEGIN
  IF to_regclass('public.side_license_tiers') IS NULL THEN
    RAISE EXCEPTION 'No existe public.side_license_tiers. Aplica primero SIDE 3.1.0.';
  END IF;
  SELECT count(*) INTO v_count
  FROM public.side_license_tiers
  WHERE tier_code IN ('small','medium','large','multinational');
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'Se esperaban los cuatro tamaños empresariales y se encontraron %. No se aplicó ningún cambio.',v_count;
  END IF;
END;
$preflight$;

UPDATE public.side_license_tiers
SET description = 'Centraliza la operación diaria de un negocio pequeño: organiza a tu equipo, coordina tareas y calendario, administra documentos y da seguimiento a la información administrativa y financiera desde un solo espacio. Ideal para emprendimientos, comercios y equipos que trabajan con una estructura sencilla.',
    features = jsonb_build_array(
      'Acceso a los módulos base de SIDE conforme al rol y los permisos de cada usuario.',
      'Capacidad publicada para hasta 5 colaboradores.',
      'Organización de hasta 2 departamentos.',
      'Calendario compartido, tareas, notificaciones y seguimiento de actividades.',
      'Gestión documental y herramientas de control operativo.',
      'Acceso a paneles de negocio, presupuestos y herramientas financieras disponibles en SIDE.',
      'Centro de licencias para consultar solicitudes, comprobantes, vigencia y activación.'
    ),
    updated_at = now()
WHERE tier_code = 'small';

UPDATE public.side_license_tiers
SET description = 'Acompaña el crecimiento de empresas que ya coordinan diferentes departamentos y necesitan mayor visibilidad sobre su operación. Amplía la capacidad de colaboración y facilita la planeación, el seguimiento por áreas y la consulta de indicadores. Ideal para negocios en expansión con varios equipos de trabajo.',
    features = jsonb_build_array(
      'Incluye las herramientas base de SIDE, sujetas a los roles y permisos de la organización.',
      'Capacidad publicada para hasta 20 colaboradores.',
      'Organización de hasta 5 departamentos y capacidad publicada para 25 proyectos activos.',
      'Herramientas de planeación empresarial y seguimiento de actividades entre áreas.',
      'Panel de negocio, indicadores y reportes para revisar el desempeño operativo.',
      'Herramientas de presupuestos y gestión financiera.',
      'Calendario, documentos, tareas, colaboración y aprobaciones según los permisos asignados.'
    ),
    updated_at = now()
WHERE tier_code = 'medium';

UPDATE public.side_license_tiers
SET description = 'Diseñado para organizaciones con equipos numerosos, múltiples áreas y procesos administrativos más complejos. Ofrece una capacidad de colaboración mayor y herramientas de SIDE para fortalecer la supervisión, el análisis, la planeación estratégica y el control operativo. Ideal para cadenas, compañías regionales y empresas con varias unidades de trabajo.',
    features = jsonb_build_array(
      'Incluye las herramientas base de SIDE, sujetas a los roles y permisos de la organización.',
      'Capacidad publicada para hasta 75 colaboradores.',
      'Organización de hasta 15 departamentos y capacidad publicada para 100 proyectos activos.',
      'Herramientas de planeación estratégica, objetivos y seguimiento de iniciativas.',
      'Paneles de negocio, análisis e indicadores para apoyar la supervisión ejecutiva.',
      'Gestión documental, seguimiento operativo y flujos de aprobación.',
      'Herramientas de presupuestos, finanzas y análisis administrativo.'
    ),
    updated_at = now()
WHERE tier_code = 'large';

UPDATE public.side_license_tiers
SET description = 'Para grupos empresariales con estructuras amplias, equipos distribuidos y necesidades de operación que requieren una configuración acordada. Parte de una capacidad de hasta 250 colaboradores y permite definir por contrato el alcance de departamentos, proyectos, sucursales, acompañamiento e integraciones adicionales. Ideal para corporaciones y grupos con operaciones en más de una región o país; los servicios especiales se cotizan y acuerdan por separado.',
    features = jsonb_build_array(
      'Incluye las herramientas base de SIDE, sujetas a los roles y permisos de la organización.',
      'Capacidad publicada inicial para hasta 250 colaboradores.',
      'Capacidad de departamentos, proyectos y sucursales definida de forma personalizada en el contrato.',
      'Sesión de levantamiento para documentar estructura, necesidades y alcance de implementación.',
      'Revisión y cotización independiente de reportes o integraciones corporativas adicionales; no se presumen incluidas por defecto.',
      'Acompañamiento, soporte y niveles de servicio sujetos al contrato comercial.',
      'Plan de adopción y capacitación sujeto al alcance acordado.'
    ),
    updated_at = now()
WHERE tier_code = 'multinational';

COMMIT;
