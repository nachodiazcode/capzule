# Capzule recuperado

Se recuperaron sin modificar los archivos que el sitio público https://capzule-daw.netlify.app/ sirve como Capzule Web 0.7.0 — Guitar DAW.

## Archivos originales de la recuperación

- `desktop/base/index.html`: interfaz completa.
- `desktop/base/app.js`: código JavaScript legible del estudio, Web Audio, edición, canales, EQ, drive, envíos, grabación y exportación.
- `desktop/base/recorder-worklet.js`: módulo AudioWorklet de grabación PCM.
- `desktop/base/styles.css` y `desktop.css`: estilos.
- `desktop/base/assets/icon.png`: icono.

El manifiesto `recovery-manifest.json` registra tamaño, origen y SHA-256 de cada archivo original.

## Qué falta

El frontend llama a tres funciones de Netlify: `login`, `logout` y `session`. Su implementación se ejecuta en el servidor y no se incluye en los archivos públicos. No se eliminó ni alteró el acceso del estudio. Al servir la copia local, el formulario de acceso no funcionará hasta recuperar o reconstruir explícitamente esas funciones. No se introdujeron credenciales.

Tampoco se recuperaron historial Git, archivos de desarrollo no publicados, variables de entorno ni grabaciones guardadas en el navegador. El propio código indica persistencia en IndexedDB: esas tomas no forman parte del despliegue.

La carpeta `/Users/nachovinilo/Documents/ChatGPT/guitar-daw` existe pero contiene únicamente un repositorio Git sin commits y no aportó código recuperable.

## Verificación

Se descargaron satisfactoriamente los seis archivos referenciados necesarios para el cliente. `node --check` pasó para `app.js` y `recorder-worklet.js`. Se comprobó el sitio público en el navegador, que muestra Capzule Web 0.7.0 y su formulario de acceso. No se accedió a funciones autenticadas ni se activó el micrófono.

Esta recuperación conserva la versión pública actual; no acredita que corresponda exactamente al despliegue histórico `6ad05f993f2961930e3c5526`.
