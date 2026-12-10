# CHANGELOG — SIDE 2.9.1

## Navegación y homogeneización visual
- Menú de escritorio con tres estados: expandido, compacto con iconos y oculto.
- El estado del menú se conserva localmente en el dispositivo.
- El menú expandido permanece acoplado a la izquierda y desplaza el área de trabajo, sin overlay.
- El menú compacto conserva iconos; el atributo `title` muestra el nombre del apartado al pasar el puntero.
- El menú oculto libera el ancho completo del área de trabajo y deja un control flotante para volver a mostrarlo.
- En pantallas pequeñas se conserva el drawer móvil existente.
- Se incorpora una ruta de navegación `SIDE / apartado actual`.
- Se aplica una capa visual común para superficies, bordes, campos y encabezados de los módulos.
- El distintivo del menú usa un símbolo de IA propio de SIDE. No se incluye el logotipo oficial de OpenAI para evitar sugerir una alianza o afiliación no confirmada.

## Compatibilidad
- No modifica tablas, migraciones, precios, licencias, solicitudes ni tokens.
- No cambia el grafo de dependencias; solo se incrementa la versión del paquete a 2.9.1.
