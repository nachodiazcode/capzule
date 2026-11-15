# Estado de Capsule Mastering (v2.1.4)

Mapa para quien retoma el código, sea una persona o una IA. Capzule (**Capsule Mastering 2.1.4**) es el estudio privado de Nacho en su Mac. No es un producto público y no hay que publicarlo, empaquetarlo para terceros ni inventar una cuenta de usuario.

La máquina de trabajo es un Apple M1 con 8 GB de memoria unificada, sin NVIDIA. Un solo trabajo pesado a la vez: o ArtisanMusic genera, o el separador parte una canción. Los dos juntos dejan el Mac sin aire.

## Cómo está armado el repo

Electron 45 carga `src/controllers/main.cjs`. La ventana no abre archivos del disco: pide `capzule://studio/…` y el proceso principal solo entrega lo que está en el `Set` `allowed` de `main.cjs`, más los PNG de `ui/assets/amps/` y `ui/assets/pedals/`. Un `.js` nuevo que no esté en esa lista responde 404 aunque exista en `ui/`.

Hay tres capas y se pisan si se edita la que no corresponde:

| Capa | Rol |
| --- | --- |
| `base/` | Motor original del DAW (`app.js`, HTML, CSS). El guardado de la sesión, la mezcla y el transporte viven aquí. |
| `src/` | Lo que se escribió para el escritorio: proceso principal, paneles, DSP. Es la fuente. |
| `ui/` | Lo que Electron sirve. Sale de `node scripts/adapt.cjs`. No se edita a mano: el próximo `adapt` lo reescribe. |

`npm start` no corre `adapt`. Después de tocar `base/` o un archivo de `src/` que la ventana carga, hay que correr `node scripts/adapt.cjs` y reabrir Capzule. Los `.cjs` del proceso principal (`main.cjs`, `artisan-main.cjs`, `stems-main.cjs`, `videolyrics-preload.cjs`) no pasan por `adapt`: se leen de `src/` al abrir la app, así que también piden reabrirla.

`scripts/adapt.cjs` parchea `base/app.js` con textos exactos. Si alguien reformatea esas cadenas, el parche deja de coincidir y `adapt` tira. Dos que no se pueden perder, en `saveNow`:

- después del `put` del proyecto en IndexedDB, el parche agrega `return true;`
- el aviso de error cambia «navegador» por «este Mac» y agrega `return false;`

`encodeWav24` tiene que seguir siendo una función síncrona que devuelve un `Blob`. La usan el chequeo de escritorio y Videolyrics. `exportMix()` sin argumentos tiene que seguir exportando la mezcla tal cual.

## Qué ya hace la app

El DAW de pistas está en uso: grabar, importar, mute, solo, fader, panorama, efectos, mezclador, pedalera, partitura, batería Naked Drums y Live Session. El manual de esa parte es `docs/DESKTOP.md`.

ArtisanMusic (⌘⇧I) crea una canción en este Mac con ACE-Step 1.5. El panel está en `src/controllers/capzule-ia.js`. El proceso principal, en `src/controllers/artisan-main.cjs`. El pedido al modelo, en `src/models/artisan-core.js`. Siempre manda `task_type: 'text2music'`. No acepta audio como consigna: no hay que inventar un camino de cover ni de audio-prompt. «Instrumental» omite la voz. «Con voces» es el camino cantado. La canción que se escuchó y gustó fue un instrumental (`primera-ia-creada-rock-indie-prueba.wav`).

El separador (⌘⇧S, ArtisanMusic → Separar canción en pistas, o soltar el archivo sobre la zona «Separar en pistas» del soltador) parte un archivo en seis pistas más la mezcla original. Es opcional: arrastrar un archivo a la ventana ya no separa. La mezcla entra muteada. Guitarras juntas. Saxo y violín se quedan en Resto. El piano de `htdemucs_6s` es la pista débil: no prometer que va a quedar fino. Canciones de más de 15 minutos se rechazan, por la memoria.

## Arrastrar audio y video

Arrastrar archivos muestra el soltador (`#stemDrop`, en `src/controllers/stems.js`) abajo, sin tapar el arreglo. Al soltar un `.wav` o `.mp3` directamente sobre la ventana o una pista (`handleDroppedFiles`), se abre `#audioDropChoiceDialog` preguntando **«¿Quieres dividir la pista o quieres colocarla solo para escucharla?»** (`listen` vs separación por IA). Las zonas inferiores «Separar en pistas» y «Solo la batería» van directo a la separación.

Todos los caminos de importación pasan por `importFiles`, que `src/controllers/media.js` envuelve: los audios siguen al `importFiles` de `base/`; los videos (`.mp4`, `.m4v`, `.mov`, `.mkv`, `.webm` con imagen) van a `importVideos`. Un video entra como un clip de audio común —se corta, se mueve, se recorta, lleva ganancia, fader y pedalera— con dos campos más: `videoId` y `videoName`. Dividir o duplicar el clip conserva el `videoId`.

- El audio sale de `decodeAudioData`. Si la ventana no lo puede leer, o el archivo pasa de 400 MB, lo saca FFmpeg de Homebrew por IPC `capzule-media-audio` (en `main.cjs`, WAV de 16 bits). Si el contenedor de video no es compatible con Chromium (p. ej. `.mkv` o HEVC particular), `capzule-media-transcode` genera una copia ligera H.264 para la vista previa. Un video sin sonido entra con un clip mudo del mismo largo.
- El archivo de video no va al JSON ni a `buffers`: queda como `Blob` en IndexedDB `capzule-video`, almacén `videos`, para no inflar `saveNow`. Después de cada `saveNow` se borran los videos que ya no usa ningún clip ni el deshacer.
- La vista previa (`#mediaPreview`) sigue al cabezal: muestra el clip con video de la primera pista que suena (respeta mute y solo), en el segundo `offset + (cabezal − inicio) · spb`, y descuenta la latencia de salida. El video siempre está mudo; lo que suena es el clip. Se mueve arrastrando la cabecera, cambia de tamaño, va a pantalla completa y se oculta con ⌥⌘V (Ver ▸ Vista previa del video). Doble clic en un clip de video la vuelve a abrir.
- **Exportación de covers en video (`exportCoverVideo`)**: desde el botón `MP4` de `#mediaPreview`, `Archivo → Exportar video cover MP4…` o desde la consola `MASTERIZAR`, `CapzuleMedia.videoSegments` e IPC `capzule-cover-video-export` unen los cortes de video de la línea de tiempo con la mezcla o el master final en `.mp4` (H.264 + AAC 320 kbps) vía FFmpeg.
- La lógica pura está en `src/models/media-core.js` y se prueba en `test/media.test.cjs`.

El botón **G** de cada pista guarda solo esa pista para volver a usarla desde ArtisanMusic. Ver más abajo.

## ArtisanMusic

Modelos y motor viven fuera del repo, en `~/Library/Application Support/Capzule Desktop/artisan/`. El instalador es `scripts/artisan-engine.sh`. Binarios: `ace-lm` y `ace-synth`, dispositivo `MTL0`. El sintetizador corre con `--vae-chunk 256 --vae-overlap 32` (256 evita el error de memoria en GPU de Metal en el M1). Los nombres de modelo tienen que incluir `.gguf`. Turbo: 8 pasos, shift 3, CFG 1, solver euler, WAV 24 bits. No bajar de 8 pasos. No precargar `ace-server`.

La biblioteca de canciones es `localStorage` `capzule.ia.creations` (máximo 24 fichas; el audio no se guarda en `localStorage`). El WAV está en `artisan/songs/<uuid>.wav`. Cada ficha puede reproducirse, descargarse y volver a una pista con «Llevar a pistas». La reproducción de la ficha usa el `AudioContext` de la sesión (`decodeAudioData`). Un `Audio()` de HTML se queda mudo con estos WAV de 24 bits.

IPC expuesto en el preload `videolyrics-preload.cjs`, objeto `window.capzuleArtisan`: `status`, `generate`, `read`, `remove`, `cancel`, `keep`, `onProgress`.

## El botón G

En la cabecera de la pista, junto a R y E. No selecciona la pista por sí solo y no debe caer en el `else` de los botones: un `data-act` desconocido hace `track[act] = !track[act]` y lo anota como un solo. `scripts/sidebar.cjs` mete el `return` antes de eso:

```js
if (act === "keep") { saveTrackForArtisan(track); return; }
```

`saveTrackForArtisan` está al final de `src/controllers/sidebar.js`. Arma el audio seco de esa pista: las tomas de audio, su ganancia (`clip.gainDb`), el offset y los huecos entre tomas. Empieza en la primera toma. Ignora mute, fader, panorama y efectos, también si la pista está muteada. Si todas las tomas comparten frecuencia, la conserva; si no, remuestrea a 48 kHz en lineal. Sale estéreo (un mono se copia a los dos canales). Tope 20 minutos. WAV 24 bits con `encodeWav24`, sin `OfflineAudioContext` y sin `renderTrackDry` (esa función es mono, 48 kHz y como máximo 90 s, y existe para los medidores).

El WAV viaja por `capzule-artisan-keep` y queda en `artisan/songs/<uuid>.wav`. `CapzuleIA.remember` lo anota en la biblioteca y abre ArtisanMusic en Mis Canciones. Desde ahí se escucha, se baja el WAV o se lleva de nuevo a una pista. ArtisanMusic sigue creando desde texto.

Hace falta reabrir Capzule para que el proceso principal publique `keep` y la ventana cargue el `ui/` nuevo.

## Separador de pistas

Código: `src/models/stem-core.js`, `src/models/stem-refine.js`, `src/controllers/stems-main.cjs`, `src/controllers/stems.js`, `scripts/stems-engine.sh`. El motor no está en el repo. Queda en `~/Library/Application Support/Capzule Desktop/stems/`.

Orden real de una separación:

1. Voz con Kim Mel-Band RoFormer (`mel_band_roformer_kim-0.2B-v1.0-F16.gguf`, 456987072 bytes). Una pasada, float32, GPU, sin `--shifts`. Si falla, CPU. Si vuelve a fallar, se sigue sin esa voz fina.
2. `htdemucs_6s` con `--shifts 2 --overlap 0.5 --seed 1 --float32`. `shifts` 1 no promedia. Con 2 y solape 0.5 el coste es cerca del triple de una pasada sola. Si la GPU falla, CPU. La primera vez en GPU compila shaders de Metal y parece detenida.
3. Si la voz fina existe, reemplaza a `vocals.wav` del modelo de seis pistas.
4. `stem-refine.js` reparte la mezcla original con una máscara de Wiener en un worker (FFT 4096, hop 1024). Si eso falla y no fue una cancelación, se dejan las pistas del modelo.
5. Entran a la sesión Voz, Guitarra, Piano, Bajo, Batería, Resto y Mezcla. Mezcla empieza muteada.

`stem-refine.js` es solo del proceso principal. No va en la lista `allowed`.

Los modelos grandes no se commitean. El instalador baja el zip firmado de stems.cpp 0.1.6 y los dos GGUF. No borrar un `.part` a medias ni lanzar una segunda descarga encima.

## Sesión y exportación

No existe un archivo `.capzule`. La sesión es IndexedDB `capzule-web`: el JSON del proyecto y, en `buffers`, una copia `Float32` de cada toma. ⌘S y el botón Guardar llaman a `saveNow()`. La primera vez después de separar varias canciones clona cientos de MB en el hilo de la ventana y el Mac de 8 GB se queda pegado. Los guardados siguientes son baratos si ese id ya está en `savedBuffers`. Esto está diagnosticado y no está arreglado. No hay que desinflar el audio de la sesión ni migrar solo el IndexedDB a un archivo sin un lector que lo vuelva a abrir: la sesión actual vive ahí.

La exportación rápida de la mezcla (`exportMix`, ⌥⌘E) sigue renderizando a 48 kHz «tal cual» en WAV de 24 bits. Además, **Capsule Mastering 2.1.4** suma:

- **Optimización de RAM y grabación multipista fluida** (`base/recorder-worklet.js`, `src/controllers/audio-input.js`, `src/controllers/clips.js`, `src/controllers/timeline.js`, `src/controllers/capa.js`, `Edición → Optimizar memoria RAM`): bloques preasignados de 65536 muestras en el AudioWorklet (cero presión de GC al grabar 2+ pistas simultáneas), medidores `AnalyserNode` bajo demanda, tope físico de 8192 px en canvas, liberación inmediata de cachés/anillos inactivos y bucle principal reposado cuando no reproduce ni graba.
- **Mezcla Inteligente** (`Edición → Mezcla Inteligente`, `⇧⌘M`, `src/models/smart-mix-core.js`, `src/controllers/smart-mix.js`): analiza las pistas activas, detecta el estilo musical y el rol de cada pista, y aplica gain staging, HPF, EQ Prisma de 7 bandas con desenmascarado vocal, compresión por rol (cero distorsión en voces), paneo simétrico y ambiente en un único paso deshacible con `⌘Z`.
- **Consola de Masterización** (botón `MASTERIZAR` en el transporte o `⌥⇧⌘M`, `src/models/mastering-core.js`, `src/controllers/mastering.js`): escucha A/B en tiempo real y exporta WAV (y cover MP4 masterizado) para **Apple Music** (`-16 LUFS`, `-1.0 dBTP`, 48 kHz / 24-bit), **Álbum Vinilo Analógico** (`-13 LUFS`, `-1.5 dBTP`, filtro elíptico mono < 150 Hz, armónicos de cinta, 48 kHz / 24-bit) y **CD Red Book** (`-10 LUFS`, `-0.3 dBTP`, remuestreo sinc 44.1 kHz / 16-bit con dithering TPDF).

## Efectos que sí están en el código

La cadena de voz que se quiere, con el equipo que ya existe, sin plugins nuevos:

- CLA-76 → Compresor FET. Ratio 4, ataque 3, release 5, entrada hasta unos 3–6 dB de reducción, salida 5.
- CLA-2A → Nivelador óptico C-2A. Comp, ganancia 40, reducción de picos 40, énfasis 0, unos 5–7 dB de reducción.
- RVox → Compresor de estudio, preset «Voz». Ratio 3, ataque 5 ms, release 120 ms, codo 6, umbral hasta unos 6 dB de reducción, compensación en 0 o por debajo.

Esos valores son el gusto de mezcla. No están cableados como un preset único que se aplique solo.

DSP compilado a WebAssembly, ya en el repo: Super-Sonic (`src/models/supersonic-dsp.cpp`) y un DS-1 de referencia (`src/models/ds1-dsp.cpp`, sobremuestreo 8x, aproximación, no un solver del circuito). `examples/ds1/` es un esqueleto JUCE del mismo pedal para leer la topología. No es el binario que suena en la app. `scratch/` son pruebas locales de arte y no entra en git.

Instrumentos reales, para más adelante y solo si se piden: SFZ, no el piano del usuario. Salamander Grand Piano (dominio público), Shiny Guitar (CC0), Black and Blue Basses (CC0). Naked Drums ya suena.

## Qué no construir salvo que se pida

- Un extractor de caja a partir de la batería.
- Un plugin de cortar respiros. El comando «Separar respiros» que ya está en el menú es otra cosa: no ampliarlo por iniciativa.
- Instalar las librerías SFZ.
- Un formato `.capzule` que escriba sin saber leer.
- Correr generación y separación a la vez.
- Tocar la sesión que ya está en IndexedDB (tiene las tomas separadas de las canciones de trabajo).

## Comprobaciones

```bash
npm test
node scripts/adapt.cjs
```

`npm test` corre `test/*.test.cjs` en Node. No abre la ventana. `test/track-bounce.test.cjs` cubre el audio seco del botón G. `test/stem.test.cjs` y `test/stem-refine.test.cjs` cubren los argumentos del separador y la máscara. `test/artisan.test.cjs` cubre el pedido de texto a música.

`npx electron . --desktop-check` y `npm run test:supersonic` verifican la ventana real, el motor de audio, CAPA, efectos, Mezcla Inteligente, la consola de Masterización y el layout del transporte desde 1000 px.

## Fuera del repo

`~/Library/Application Support/Capzule Desktop/`

- `artisan/models`, `artisan/acestep.cpp`, `artisan/songs`
- `stems/runtime/stems-split`, `stems/models`
- `kits/` para Naked Drums

Nada de eso se borra para «limpiar». La sesión de trabajo tampoco.
