-- SIDE 2.7.2 | Cargar los Términos y Condiciones como BORRADOR en el Centro de Políticas.
-- Ejecutar una sola vez en Supabase SQL Editor después de SIDE 2.6 y 2.7.2.
-- Es seguro repetirlo: actualiza solo el borrador placeholder inicial; conserva borradores personalizados.
BEGIN;
DO $side_terms_patch$
DECLARE
  v_id uuid;
  v_current text;
  v_version integer;
  v_terms text := $side_terms_v1$
# Términos y condiciones de uso de SIDE

**Documento de trabajo — versión 1.0 — 2 de diciembre de 2026**  
**Estado:** BORRADOR. No publicar ni presentar como contrato definitivo hasta completar los campos entre corchetes y obtener revisión jurídica y de privacidad.

> Este texto es una base operativa para revisión. No sustituye asesoría jurídica. El responsable de SIDE debe completar sus datos reales, confirmar su modelo comercial y revisar la versión final conforme a la legislación aplicable antes de publicarla.

## 1. Identificación del operador

SIDE (en adelante, la “Plataforma”) es un software de gestión empresarial y administrativa operado por **[NOMBRE LEGAL O NOMBRE COMERCIAL DEL OPERADOR]**, con domicilio en **[DOMICILIO COMPLETO]**, correo de contacto **[CORREO OFICIAL]** y canal de soporte **[CANAL Y HORARIO DE SOPORTE]** (en adelante, el “Operador”).

Antes de publicar este documento, el Operador debe completar y verificar todos los campos entre corchetes, así como informar la identidad de la persona física o moral que presta el servicio.

## 2. Aceptación y alcance

Estos términos regulan el acceso y uso de SIDE por las personas que crean una cuenta, se incorporan a una organización o utilizan sus módulos (los “Usuarios”). Al marcar la casilla de aceptación o utilizar un flujo que solicite expresamente dicha aceptación, el Usuario confirma que tuvo oportunidad de consultar el texto y acepta la versión identificada en la Plataforma.

Cuando el Usuario actúe por una empresa u organización, declara que cuenta con facultades suficientes para hacerlo y que comunicará estos términos a las personas a las que invite. La aceptación individual de cada Usuario se registra por separado cuando la Plataforma lo solicite.

Si el Usuario no está de acuerdo, debe abstenerse de aceptar y dejar de utilizar las funciones sujetas a estos términos. La organización deberá designar a una persona autorizada para administrar sus cuentas y licencias.

## 3. Descripción del servicio

SIDE proporciona herramientas de apoyo a la administración y operación empresarial. Según el plan contratado y la configuración habilitada, puede incluir gestión de organizaciones, departamentos, usuarios, presupuestos, información financiera, inventarios, compras, planeación, reportes, colaboración, indicadores, automatizaciones y funciones asistidas por inteligencia artificial.

Las funciones disponibles pueden variar según la versión, plan, permisos, configuración y disponibilidad de servicios conectados. El Operador describirá los módulos incluidos en cada plan antes de su contratación.

## 4. Cuentas, credenciales y seguridad

El Usuario debe proporcionar información veraz, mantener actualizado su correo y proteger sus credenciales. No debe compartir contraseñas, códigos de autenticación ni tokens de licencia. Debe notificar al Operador a través de **[CANAL DE SEGURIDAD/SOPORTE]** cuando sospeche acceso no autorizado, pérdida de credenciales o exposición de información.

El Usuario es responsable de las acciones realizadas desde su cuenta, salvo que se demuestre que hubo un acceso no autorizado que no le sea imputable. El Operador podrá solicitar verificaciones razonables para proteger cuentas y organizaciones.

## 5. Organizaciones, roles y permisos

La persona que crea o administra una organización debe invitar únicamente a personas autorizadas, asignar roles adecuados y retirar los accesos cuando dejen de ser necesarios. Los propietarios y administradores son responsables de revisar los permisos de sus miembros y de verificar la información que incorporen a la Plataforma.

Los datos de una organización no deben consultarse, copiarse ni divulgarse a otras organizaciones sin autorización. Las restricciones técnicas de acceso no sustituyen las obligaciones de confidencialidad que correspondan entre el Usuario y su organización.

## 6. Licencias, planes y tokens de activación

El uso de módulos sujetos a licencia requiere un plan vigente o una autorización expresa del Operador. El precio, moneda, duración, características y condiciones particulares de cada plan se mostrarán en SIDE o en la propuesta comercial correspondiente antes de contratarlo.

Los tokens de activación son códigos únicos, de un solo uso y vinculados a la cuenta y organización destinatarias indicadas al emitirlos. Salvo que el Operador autorice expresamente otra cosa por escrito, no son transferibles ni pueden canjearse desde otra cuenta. El token debe canjearse dentro del plazo que muestre SIDE. En el flujo actual, el plazo de canje es de siete días a partir de que el Super Admin registra la entrega manual del código; la vigencia de la suscripción se calcula según el plan y la fecha de activación registrada por SIDE.

La confirmación de entrega manual en el panel es un registro administrativo que indica que el Operador declara haber compartido el código con la cuenta destinataria. No constituye por sí sola prueba de pago ni activa la suscripción. La suscripción se activa cuando el canje es validado y SIDE registra la licencia correspondiente.

Los Usuarios no deben publicar ni compartir tokens en espacios públicos. Si un token se pierde, se divulga o se entrega a una persona incorrecta, deben contactar al Operador para solicitar revisión. La emisión de sustituciones estará sujeta a las verificaciones y controles antifraude de SIDE.

## 7. Pagos, renovaciones y cancelación

El precio, los medios de pago, los datos de cobro, las fechas y cualquier impuesto aplicable deberán mostrarse antes de confirmar una compra o renovación. El Usuario debe conservar los comprobantes y utilizar únicamente los canales de pago identificados por el Operador.

**[COMPLETAR: política de facturación, renovaciones automáticas o manuales, cancelaciones, reembolsos, impuestos y tratamiento de pagos fallidos].** No se entenderá que existe una renovación automática si esa modalidad no fue informada y aceptada de forma expresa.

Las solicitudes de cancelación o aclaración se enviarán a **[CORREO/CANAL DE SOPORTE]**. Los derechos irrenunciables que reconozca la legislación aplicable permanecerán vigentes.

## 8. Información y contenido del Usuario

El Usuario u organización conserva los derechos que tenga sobre la información que cargue o genere en SIDE. Otorga al Operador únicamente los permisos técnicos necesarios para alojar, procesar, respaldar, mostrar y transmitir esa información con el fin de prestar y proteger el servicio, conforme al Aviso de Privacidad y a las instrucciones legítimas de la organización.

El Usuario declara que tiene derecho a cargar la información y que su uso no infringe derechos de terceros ni leyes aplicables. No debe subir información que no esté autorizado a tratar ni datos personales innecesarios.

Cada organización debe definir quién puede consultar, modificar, exportar o eliminar sus registros. Antes de terminar el servicio, debe descargar la información que necesite conservar, mediante las funciones disponibles.

## 9. Resultados, reportes e inteligencia artificial

Los cálculos, indicadores, proyecciones, alertas, recomendaciones y resultados generados por automatizaciones o inteligencia artificial son herramientas de apoyo y dependen de la calidad, actualidad y alcance de los datos suministrados. No sustituyen la revisión de una persona competente ni constituyen por sí solos asesoría jurídica, contable, fiscal, financiera, laboral o profesional.

El Usuario debe verificar los resultados importantes, revisar supuestos y fuentes, y tomar sus propias decisiones. El Operador no garantiza que una proyección se cumpla ni que una recomendación produzca un resultado comercial específico.

## 10. Disponibilidad, mantenimiento y respaldos

El Operador realizará esfuerzos razonables para mantener el servicio disponible y protegido. Puede haber interrupciones por mantenimiento, actualizaciones, fallas de conectividad, proveedores externos, incidentes de seguridad o causas fuera de su control. Cuando sea posible, se informará sobre mantenimientos programados.

La disponibilidad de exportaciones o respaldos dependerá de las funciones contratadas y publicadas. Salvo que exista un acuerdo escrito de respaldo administrado, cada organización debe conservar sus propias copias de la información crítica y comprobar que puede recuperarlas.

## 11. Uso permitido y actividades prohibidas

El Usuario se compromete a usar SIDE de forma lícita y de acuerdo con su documentación. Queda prohibido: (a) acceder a cuentas, organizaciones o datos sin autorización; (b) intentar evadir roles, licencias o controles de seguridad; (c) distribuir malware o realizar pruebas intrusivas sin autorización escrita; (d) suplantar identidades, cometer fraude o interferir con el servicio; (e) usar la Plataforma para vulnerar derechos de terceros; (f) extraer o divulgar datos ajenos; o (g) alterar, descompilar o redistribuir componentes de SIDE fuera de lo permitido por la ley o una licencia escrita.

Las pruebas de seguridad deberán realizarse únicamente dentro de un alcance autorizado por el Operador y sin afectar a otros Usuarios.

## 12. Propiedad intelectual

SIDE, su código, interfaz, marcas, documentación y componentes propios pertenecen al Operador o a sus licenciantes. El Usuario recibe una autorización limitada, no exclusiva, no transferible y revocable para utilizar las funciones contratadas durante la vigencia de la licencia.

Estos términos no transfieren al Operador la titularidad de los datos propios del Usuario. Los componentes de terceros se rigen además por sus respectivas licencias y condiciones.

## 13. Proveedores y servicios de terceros

SIDE puede depender de servicios externos de alojamiento, autenticación, almacenamiento, comunicaciones, actualización o distribución de software. **[COMPLETAR: proveedores activos, funciones que prestan, ubicaciones relevantes y enlaces a sus términos y avisos].** El uso de esos servicios puede estar sujeto a disponibilidad y condiciones de sus respectivos proveedores.

## 14. Suspensión y terminación

El Operador podrá limitar o suspender temporalmente una cuenta cuando sea razonablemente necesario para proteger la Plataforma, atender una orden válida, investigar un posible uso indebido o prevenir daños. Siempre que sea legal y operativamente posible, informará el motivo y el procedimiento para solicitar revisión.

La terminación de una licencia no transfiere al Operador la propiedad de los datos de la organización. La disponibilidad de acceso de solo lectura, exportación y eliminación deberá ajustarse al plan, al Aviso de Privacidad y a los plazos legales aplicables.

## 15. Soporte e incidentes

El soporte se atenderá a través de **[CANAL DE SOPORTE]**, en **[HORARIO Y ZONA HORARIA]**. Para reportar incidentes de seguridad, el Usuario debe indicar la cuenta u organización afectada, la fecha aproximada y una descripción suficiente, sin enviar contraseñas ni tokens completos.

## 16. Garantías y responsabilidad

SIDE se proporciona con las funciones y limitaciones descritas en su documentación y plan. En la medida permitida por la ley, el Operador no garantiza resultados comerciales, ausencia absoluta de interrupciones o que la Plataforma esté libre de todo error. Esto no limita las garantías o responsabilidades que legalmente no puedan excluirse.

En la medida permitida por la legislación aplicable, el Operador no será responsable de decisiones tomadas exclusivamente con base en reportes o proyecciones que no hayan sido revisados por el Usuario, de datos introducidos incorrectamente por éste, ni de fallas de servicios de terceros fuera de su control razonable. La responsabilidad que corresponda se determinará conforme a la ley y a los acuerdos comerciales aplicables.

## 17. Privacidad y protección de datos

El tratamiento de datos personales se explica en el Aviso de Privacidad de SIDE, que debe publicarse como documento separado, completo y coherente con los proveedores y procesos realmente utilizados. En caso de conflicto, las obligaciones legales de protección de datos prevalecerán sobre cualquier disposición de estos términos.

## 18. Cambios a los términos

El Operador podrá actualizar estos términos para reflejar cambios legales, técnicos o comerciales. La Plataforma mostrará el número de versión y fecha de publicación. Cuando una actualización requiera aceptación, SIDE solicitará y registrará la aceptación de la nueva versión. Las versiones anteriores se conservarán de acuerdo con la política de registros y plazos legales aplicables.

## 19. Legislación y solución de controversias

Estos términos se regirán por las leyes de **[PAÍS Y ENTIDAD FEDERATIVA APLICABLES]**, sin afectar los derechos de consumidores u otros derechos que no puedan renunciarse. Las partes procurarán resolver cualquier diferencia mediante comunicación al canal de soporte. Si no se alcanza una solución, podrán acudir a las autoridades o tribunales competentes conforme a la legislación aplicable.

**[COMPLETAR: domicilio y jurisdicción competente del Operador, previa revisión jurídica].**

## 20. Contacto y vigencia

Operador: **[NOMBRE LEGAL O COMERCIAL]**  
Domicilio: **[DOMICILIO COMPLETO]**  
Correo: **[CORREO OFICIAL]**  
Soporte: **[CANAL, HORARIO Y ZONA HORARIA]**  
Versión: **1.0**  
Fecha prevista de entrada en vigor: **[FECHA QUE SE DEFINIRÁ AL PUBLICAR]**

---

**Lista obligatoria antes de publicar:** completar todos los campos entre corchetes; verificar precios y planes; confirmar la política de pagos, cancelaciones y reembolsos; identificar proveedores reales; armonizar el Aviso de Privacidad; revisar con asesoría jurídica; aprobar y publicar desde Super Admin. Hasta entonces, conservar como borrador.
$side_terms_v1$;
BEGIN
  IF to_regclass('public.side_26_policy_documents') IS NULL THEN
    RAISE EXCEPTION 'Falta side_26_policy_documents. Instala primero la migración SIDE 2.6.';
  END IF;

  SELECT id, content_markdown
    INTO v_id, v_current
  FROM public.side_26_policy_documents
  WHERE policy_key='terms' AND status='draft'
  ORDER BY version_number DESC
  LIMIT 1
  FOR UPDATE;

  IF v_id IS NOT NULL THEN
    IF v_current ILIKE 'BORRADOR PARA REVISIÓN JURÍDICA.%'
       OR v_current ILIKE 'BORRADOR LEGAL.%'
       OR v_current ILIKE 'DOCUMENTO DE TRABAJO — VERSIÓN%' THEN
      UPDATE public.side_26_policy_documents
      SET title='Términos y condiciones de uso de SIDE',
          content_markdown=v_terms,
          requires_acceptance=true,
          updated_at=now()
      WHERE id=v_id;
      RAISE NOTICE 'Se actualizó el borrador placeholder de Términos y Condiciones. Sigue sin publicarse.';
    ELSE
      RAISE NOTICE 'Se conservó el borrador de Términos y Condiciones existente. El documento nuevo está en TERMINOS_Y_CONDICIONES_SIDE_BORRADOR.md; revísalo y decide si deseas incorporarlo manualmente.';
    END IF;
  ELSE
    SELECT coalesce(max(version_number),0)+1 INTO v_version
    FROM public.side_26_policy_documents WHERE policy_key='terms';
    INSERT INTO public.side_26_policy_documents(
      policy_key,title,version_number,content_markdown,status,requires_acceptance
    ) VALUES (
      'terms','Términos y condiciones de uso de SIDE',v_version,v_terms,'draft',true
    );
    RAISE NOTICE 'Se creó el borrador de Términos y Condiciones. Sigue sin publicarse.';
  END IF;
END;
$side_terms_patch$;
COMMIT;
