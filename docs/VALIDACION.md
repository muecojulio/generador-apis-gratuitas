# Validación del taller — qué se probó, qué fallaba y qué se corrigió

Validación hecha el **2026-12-31** sobre la rama de trabajo, sin agregar
funciones nuevas: solo corregir errores, mejorar rendimiento y ordenar lo que
ya existía. Este documento resume el resultado para quien mantenga el proyecto.

## Cómo se validó

| Comprobación | Comando / método | Resultado |
| --- | --- | --- |
| Suite existente | `npm test` | ✅ Pasa |
| Sintaxis de todo el JS | `node --check` en `api/`, `lib/`, `scripts/`, `docs.js` | ✅ |
| Servidor real + sondas HTTP | `npm run local` y peticiones a cada ruta | ✅ (ver tabla) |
| Interfaz en un DOM real | jsdom + el servidor local: clics en pestañas, tema, escenarios, consola, formulario y `/docs` | ✅ tras corregir (antes: 2 fallos) |
| CSS sincronizado | `npm run css` + `git diff` | ✅ sin diferencias |
| App nativa empaquetada | `npm run app:preparar` | ✅ genera `app-web/` con `nativo: true` |
| Índices | `npm run medir` | ✅ búsqueda por id hasta ~900× más rápida con índice |
| Dependencias de producción | `npm audit --omit=dev` | ✅ 0 vulnerabilidades |

Sobre el DOM real: la suite de Node prueba el motor y las rutas, pero **no**
ejecuta `script.js` ni `docs.js`. Al correrlos en jsdom aparecieron fallos que
ninguna prueba veía (abajo). Para que no vuelvan a colarse, `scripts/probar.mjs`
ahora comprueba también, sin dependencias nuevas, que todo `id` que el
JavaScript busca exista en su HTML, que todo recurso local enlazado exista y
que todo icono `<use href="#i-…">` tenga su símbolo en el sprite.

## Función por función

| Función | Estado | Nota |
| --- | --- | --- |
| Resumen (telemetría `/api/salud` + `/api/proveedores`) | ✅ | Corregido el campo de normalización (ver errores). |
| Diseñar API: plano en vivo, escenarios, bloques, límites y token | ✅ | Todo se dibuja sin errores al teclear y al elegir escenario. |
| Enviar (crear/actualizar una API) | ✅ | Valida nombre y descripción; sin `GITHUB_PAT` responde **503 con el mensaje claro** en vez de fallar en silencio. Con la clave, dispara el flujo de Actions como siempre. |
| Espera de publicación (`/api/estado`) | ✅ | Sondeo correcto; detecta corrida fallida y enlaza a Actions. |
| Consola de pruebas (latencia, ETag, cURL/JS/Python/HTTPie) | ✅ | Ejecuta GET reales; los fragmentos generados son válidos. |
| Mis APIs (`/api/listar`) | ✅ | Lista las 3 APIs con rutas, límites y enlaces a OpenAPI. |
| APIs públicas (`/api/fuentes`) | ✅ | Curadas + descubiertas de public-apis (copia local de 958 sin red). |
| APIs generadas: manifiesto, lista, detalle, filtros, búsqueda, paginación | ✅ | Todo responde; índices O(1) y ETag/304 verificados en vivo. |
| APIs generadas: `POST`/`PUT`/`DELETE` | ✅* | Sin `GITHUB_PAT` devuelven 503 honesto («la consulta funciona; guardar, todavía no»). Con clave funcionan contra GitHub (cubierto por `npm test` con almacén simulado). |
| Token opcional, solo lectura, límites y retención | ✅ | Cubiertos por la suite y coherentes con el OpenAPI. |
| Documentación (`/docs`, `/docs?api=…`, `openapi.json`) | ✅ | Índice, esquemas, panel de token y «Ejecutar GET» funcionan en DOM real. |
| Tema claro/oscuro y acentos | ✅ | Se aplican y persisten; sin destello (se aplica antes del primer pintado). |
| App nativa (Capacitor) | ✅* | `app:preparar` empaqueta bien. El APK/IPA finales los compila CI (`app-android.yml`); aquí no hay SDK de Android ni Xcode. |
| Seguridad (CSP, CORS, cupos, anti-CSRF) | ✅ | Sondas con origen ajeno: `generar` rechaza (403), CORS cerrado donde toca. |

\* En este entorno no hay `GITHUB_PAT` ni claves de IA: es justo el caso
«recién desplegado, aún sin pegar la clave», y ese camino quedó verificado.
La creación real con IA (`?probar=1` en proveedores, medir fuentes en vivo)
necesita red y claves: el código de respaldo (lector incluido) está probado.

## Errores corregidos

1. **Telemetría siempre decía «Normalización lista».** La portada leía
   `salud.normalizacion.activa`, pero `/api/salud` envía `activo`
   (`lib/publicas.estado()`). Ahora acepta ambas claves. (`script.js`)
2. **El snippet de Python de `/docs` no servía al copiarlo.** Pegaba el JSON
   tal cual (`json={"hecha": false}`): Python lo acepta como sintaxis pero
   explota al correrlo (`NameError: false`). Ahora convierte a literal Python
   (`False`, `None`, `True`) con `literalPython()`. De paso, el snippet cURL
   escapa las comillas simples dentro del JSON. (`docs.js`)
3. **Botones que perdían su icono para siempre.** «Medir latencia», «Compartir»
   y el CTA de la app nativa sustituían el contenido con `textContent` y al
   restaurar solo volvía el texto: el SVG desaparecía. Ahora guardan y
   restauran el `innerHTML` completo. (`script.js`)
4. **Arranque con trabajo duplicado e innecesario** (ver rendimiento).
5. **Puntos frágiles de arranque**: varios `querySelector(...).addEventListener`
   sin guarda habrían tumbado todo el módulo si un id desaparecía del HTML.
   Ahora son opcionales y la suite comprueba que los ids existen. (`script.js`)

## Mejoras de rendimiento (sin cambiar funciones)

- **Arranque: de 7 peticiones a 3.** Antes se pedía la telemetría **dos veces**
  (llamada directa + chequeo de red) y se consultaban la consola y las fuentes
  aunque sus pestañas ni se hubieran abierto. Ahora la telemetría se pide una
  vez y la consola/fuentes cargan **solo la primera vez que se abre su
  pestaña** (mismo contenido, en el momento en que se ve).
- **Caché HTTP aprovechada.** Salud, proveedores, listar y fuentes ya traían
  `Cache-Control` corto + ETag, pero la interfaz pedía todo con
  `cache: "no-store"` y los anulaba. Ahora se respeta esa caché y solo se
  fuerza lectura fresca donde el dato es el tiempo de respuesta (consola,
  medir fuentes) o donde la persona pulsa «Recargar»/«Reintentar» o acaba de
  publicar una API.
- **Plano en vivo sin tirones.** Al teclear se redibuja tras 150 ms de pausa
  en vez de analizar y reconstruir todo el DOM en cada tecla; el contador y la
  ruta se siguen actualizando al instante.
- **Servidor local con ETag.** Los estáticos respondían 200 con el cuerpo
  completo en cada visita; ahora revalidan con 304 sin cuerpo (y `HEAD` ya no
  envía cuerpo). `Cache-Control: no-cache` se mantiene: en local, si editas un
  archivo, se ve el cambio.
- **`vercel.json`**: `script.js`, `docs.js` y `configuracion.js` ganan la
  misma caché corta (300 s, `must-revalidate`) que ya tenía el CSS.
- **`/api/salud`** cuenta las funciones una sola vez por instancia en vez de
  leer el directorio en cada petición.

## Estructura

Lo que ya había estaba bien organizado (un solo motor para todas las APIs,
`lib/` por temas, registro generado). Se ordenó sin reescribir:

- La **carga diferida por pestaña** vive en un solo sitio (`navegar()` con un
  conjunto `panelesCargados`): es el patrón a seguir si una pestaña nueva
  necesitara datos remotos.
- `app-web/` (salida de `npm run app:preparar`) entró en `.gitignore`: es
  generado, no se versiona.
- La suite creció con la sección «Interfaz» descrita arriba: cada página
  (`index`, `docs`, `privacidad`) se comprueba contra su JavaScript.

## Qué más se podría mejorar (no implementado)

Por orden de relación beneficio/esfuerzo, y solo cuando se toque esa zona:

1. **Minificar el JS en el despliegue.** `script.js` (67 KB) y `docs.js`
   (34 KB) se sirven tal cual. Ya hay `esbuild` en `devDependencies` (lo usa
   la app nativa): un `buildCommand` en Vercel que genere versiones
   minificadas recortaría ~60 % de ese peso. Requiere cuidar la paridad con
   el servidor local y revalidar la suite.
2. **E2E con navegador real en CI (Playwright).** jsdom encontró los fallos de
   esta validación; un navegador de verdad cubriría además layout, scroll y
   APIs de navegador. Coste: minutos de Actions.
3. **Dividir `script.js` (1.883 líneas) en módulos ES por pestaña** cuando se
   haga un refactor con la red de pruebas DOM ya puesta. Hoy es un solo
   archivo a propósito de simplicidad; partirlo sin tests de interfaz sería
   riesgo sin beneficio.
4. **Unificar el catálogo.** `scripts/registrar.mjs` reescribe
   `lib/registro.js` pero no `catalogo.json` (las fechas `publicado` salen de
   ahí); un `registrar` a mano deja esos campos vacíos. Que un solo comando
   actualice ambos evitaría el descuido.
5. **Subir Capacitor a la 8.x** en su momento para limpiar los avisos de
   `tar` en dependencias de desarrollo. Las de producción están limpias.
6. **Alinear el nombre `activa`/`activo`** entre el manifiesto/OpenAPI
   (`activa`) y `/api/salud` (`activo`) en una próxima versión de la API: hoy
   la interfaz acepta ambos, pero un consumidor nuevo puede dudar.
