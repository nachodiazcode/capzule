# Estado de Capzule

Mapa para quien retoma el código, sea una persona o una IA. Capzule es el estudio privado de Nacho en su Mac. No es un producto público y no hay que publicarlo, empaquetarlo para terceros ni inventar una cuenta de usuario.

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

El separador (⌘⇧S, o ArtisanMusic → Separar canción en pistas) parte un archivo en seis pistas más la mezcla original. La mezcla entra muteada. Guitarras juntas. Saxo y violín se quedan en Resto. El piano de `htdemucs_6s` es la pista débil: no prometer que va a quedar fino. Canciones de más de 15 minutos se rechazan, por la memoria.

El botón **G** de cada pista guarda solo esa pista para volver a usarla desde ArtisanMusic. Ver más abajo.

## ArtisanMusic

Modelos y motor viven fuera del repo, en `~/Library/Application Support/Capzule Desktop/artisan/`. El instalador es `scripts/artisan-engine.sh`. Binarios: `ace-lm` y `ace-synth`, dispositivo `MTL0`. El sintetizador corre con `--vae-chunk 1024 --vae-overlap 32`. Los nombres de modelo tienen que incluir `.gguf`. Turbo: 8 pasos, shift 3, CFG 1, solver euler, WAV 24 bits. No bajar de 8 pasos. No precargar `ace-server`.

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

La exportación de la mezcla (`exportMix`, ⌥⌘E) renderiza a 48 kHz y escribe WAV 24 bits. No hay limitador de master. Los tres volúmenes pedidos —tal cual, estándar cerca de −14 LUFS y comercial cerca de −9 LUFS, ambos a unos −1 dBTP— no están implementados. «Comprimir» ahí significa sonoridad, no gzip. Mientras no exista el menú, `exportMix()` sin argumentos sigue siendo «tal cual».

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

`npx electron . --desktop-check` falla tarde por un problema anterior («⌘C no abrió el compresor», foco del panel de efectos). No sirve de compuerta y no lo causa el separador.

## Fuera del repo

`~/Library/Application Support/Capzule Desktop/`

- `artisan/models`, `artisan/acestep.cpp`, `artisan/songs`
- `stems/runtime/stems-split`, `stems/models`
- `kits/` para Naked Drums

Nada de eso se borra para «limpiar». La sesión de trabajo tampoco.
