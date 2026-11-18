# Capzule Desktop 0.8.4

El mapa actual del repo, con ArtisanMusic, el separador y lo que todavía es esqueleto, está en [`ESTADO.md`](ESTADO.md). Este archivo sigue siendo el manual de la app de escritorio recuperada (audio, pedalera, partitura, línea de tiempo).

Aplicación local para macOS Apple Silicon, basada en el frontend público recuperado de Capzule Web 0.7.0. El motor continúa siendo Web Audio dentro de Electron 45.1.0. No es el código nativo del desktop antiguo ni una reescritura en Swift.

## Abrir

Aplicación instalada: `/Users/nachovinilo/Applications/Capzule Desktop.app`.

La sesión abre directamente, sin cuentas, servidor Netlify o conexión de red. La sesión y el audio se guardan en IndexedDB del perfil privado de esta app, separado de Firefox. No borres el perfil de la aplicación para conservar las tomas. El guardado es automático; ⌘S fuerza el guardado local. Actualmente no hay un archivo de proyecto portátil ni sincronización con el sitio.

Archivo → Abrir recientes muestra los últimos 10 audios, MIDI y videos abiertos desde el disco (Importar, ⌘I o arrastrados desde el Finder). Elegir uno lo vuelve a importar como el botón Importar: en la pista seleccionada y en el cursor. Si el archivo se movió o se borró, desaparece de la lista. «Borrar menú» la vacía. La lista se guarda en `recent-files.json` dentro del perfil de la app; los audios que genera la propia app (tomas grabadas, pistas separadas) no entran.

## Interfaz USB y escucha

1. Audio → Interfaz y entradas… permite elegir el dispositivo por su nombre real. La UM2 no depende de un nombre fijo.
2. Si faltan nombres, «Autorizar micrófono y actualizar» solicita acceso a macOS y enumera de nuevo. No activa E ni reproduce la entrada por sí solo.
3. Cada cabecera de pista y la pedalera tienen un selector de entrada mono. Entrada 1 y Entrada 2 se enrutan por separado, sin sumarlas a mono.
4. E activa escucha por software incluso con el transporte detenido. R/armar es independiente. Mute, solo, volumen y master siguen afectando a lo que escuchas.
5. Las entradas no pueden cambiar durante una toma. El flujo de grabación conserva su canal mientras cambias volumen, EQ o E.

El botón Direct Monitor de la UM2 sigue siendo físico y no lo controla la app. El motor Chromium administra frecuencia y búfer: no se ofrece un control ficticio de búfer ASIO/Core Audio. La latencia mostrada es la informada por las APIs y no una medición de loopback. No se han hecho pruebas físicas con una UM2.

## Pedalera

Dock inferior siempre accesible. Ver → Pedalera (⌘⇧P) la muestra u oculta. Selecciona pista desde su cabecera o desde el dock.

- Prisma EQ: dos shelves y cinco campanas, frecuencia/ganancia/Q, bypass por banda, salida EQ y curva calculada con BiquadFilter reales. Q no se ofrece en shelves porque el filtro de Web Audio la ignora.
- Drive: waveshaper y tono, sin promesa de emulación de amplificador real. Se conserva la exclusión de pistas identificadas como voz del código recuperado.
- Compresor: DynamicsCompressor de Web Audio, umbral y ratio; ataque 15 ms, release 150 ms. Sin compensación propia de latencia para rutas paralelas.
- Eco y Sala: envíos compartidos post canal. Al apagar un envío la cola decae; no se trata de cortar la reverberación a mitad.

Los cambios se reflejan en la misma cadena utilizada para exportar WAV 24 bits. Las rampas de parámetros usan AudioParam.

## Efectos (amplificador y pedales)

⌘E abre y cierra los efectos; también el botón «Efectos» de la pedalera o Ver → Efectos. Exportar la mezcla pasó a ⌥⌘E. Cadena por pista: 4 pedales → amplificador → gabinete → 2 racks, al principio del canal (antes del trim y el EQ), así que suena en vivo con E, al reproducir y en la exportación.

- Pedales: puerta de ruido (AudioWorklet), compresor, booster, overdrive verde, overdrive amarillo, distorsión, EQ gráfico de 7 bandas, chorus y eco. Racks: hall, plate y delay de estudio.
- Amplificadores: limpio americano, crunch británico, británico 100W, californiano lead, naranja británico, británico Custom 100 y moderno. Previo con saturación asimétrica, tone stack, etapa de potencia y presence.
- **Super-Sonic 22:** modelo en C++ compilado a WebAssembly, con canales Vintage y Burn, Normal/Fat y redes pasivas de tono calculadas con los valores del [esquema PR904](https://www.thetubestore.com/lib/thetubestore/schematics/Fender/Fender-Super-Sonic-22-Schematic.pdf). Las curvas de válvulas, la etapa de potencia y la calibración de niveles son aproximaciones; la reverb sigue siendo un impulso sintético y el gabinete se procesa aparte. No se ha comparado ni calibrado frente a un amplificador real. El sobremuestreo 2× añade 23 muestras de latencia (unos 0,48 ms a 48 kHz), sin compensación automática con pistas paralelas. Si el módulo no carga en vivo, se avisa y se conserva el modelo anterior; la exportación se cancela si no puede cargarlo.
- Gabinetes por filtros (resonancia, presencia, micrófono centro↔borde, distancia y sala) o IR propio (.wav, hasta 1,5 s, normalizado por energía y guardado con la sesión).
- Presets de voz, bajo, piano y batería; la guitarra parte de «Personalizado». También se guardan presets propios.
- Son modelos aproximados y no garantizan el sonido exacto de los equipos originales.

El módulo WebAssembly ya generado se incluye en la aplicación; no hace falta un compilador para usarla o empaquetarla. Para regenerarlo tras editar el C++, instala el [WASI SDK](https://github.com/WebAssembly/wasi-sdk) y ejecuta:

```bash
WASI_SDK_PATH=/ruta/al/wasi-sdk npm run build:supersonic
```

También se pueden indicar `CAPZULE_WASM_CXX` y `CAPZULE_WASM_LD` con las rutas de `clang++` y `wasm-ld`. El comando actualiza el módulo en `src/models` y `ui`; las pruebas comprueban que coincida con el código fuente.

`npm run test:supersonic` comprueba el sonido en vivo, la exportación y el manejo de errores dentro de Electron. Usa un perfil de prueba distinto del perfil de la aplicación y simula fallos de carga intencionalmente.


### Secciones por instrumento

Arriba del panel hay cinco pestañas: **Voz · Guitarra · Bajo · Piano · Batería**. Cada una tiene su color, su cadena, su catálogo y sus presets (la guitarra solo muestra los que guardes). Todas incluyen el **EQ de estudio**. Cambiar de pestaña rearma la cadena de la pista; ⌘Z vuelve a la anterior. Una pista sin efectos abre en la sección que sugiere su nombre (por ejemplo, «Guitarra» o «Bajo»); si el nombre no lo indica, abre en Voz.

- **Guitarra:** pedales → amplificador → gabinete → rack.
- **Bajo:** Vox Super Beatle Bass (Thomas Organ V1141, 1966) → gabinetes 8x10, 4x10 y 1x15. Modela el canal Bass con Volume, Bass, Treble, Reverb, trémolo y Master; los graves limpios se mezclan para que no pierda cuerpo.
- **Voz:** procesadores de estudio (puerta, EQ, compresor de válvulas con vúmetro, de-esser, cinta) → placa, hall, sala o delay.
- **Piano:** EQ, compresor, cinta y chorus (para honky-tonk) → reverbs.
- **Compresor de estudio** (en todas las secciones): umbral, ratio, ataque, release, codo, compensación y mezcla. Un gráfico muestra la «línea roja» del umbral y un punto con el sonido en vivo; una barra indica cuánto baja el volumen. Debajo, una frase explica los ajustes en palabras. Trae estilos rápidos (Suave, Voz, Firme, Golpe de batería, Limitador) y compensación automática del volumen.
- **Compresor FET** (en todas las secciones): frente de aluminio cepillado con perillas plateadas y centro azul de entrada y salida, ataque y release de 1 (lento) a 7 (rápido), botones de ratio 4 · 8 · 12 · 20 · Todos, vúmetro amarillo que muestra reducción, entrada o salida, y mezcla. Se comprime subiendo la entrada; el modo «Todos» suena más agresivo y saturado. Preset «Bajo con FET». Por dentro es un modelo propio por realimentación (el detector lee la salida), con ataque y release que dependen de lo que tocas, transformadores que saturan más los graves (armónicos pares e impares) y sobremuestreo 2x para que la saturación no genere aliasing (reflejos cerca de −120 dB). La parte seca se retrasa lo mismo que la comprimida (23 muestras, menos de medio milisegundo) para mezclar en paralelo sin desfase.
- **Nivelador óptico** (en todas las secciones): frente de rack con tres acabados (Azul estudio, Plata, Clásico), Ganancia y Reducción de picos de 0 a 100, interruptor Comp/Limit, Énfasis de agudos, VU con selector Reducción / Salida +10 / Salida +4 e interruptor de encendido. Imita una célula óptica: ataque de unos 10 ms y release en dos etapas (rápido al principio, lento después según cuánto venía comprimiendo). Preset «Voz con óptico».
- **Batería:** puerta, EQ, compresor de bus con vúmetro y mezcla paralela, cinta → sala de estudio.
## Partitura

⌘P o Ver → Partitura. Abre MusicXML (.xml, .musicxml, .mxl), Guitar Pro 7/8 (.gp) o tablatura pegada como texto, y la dibuja como tab con el ritmo debajo.

- «Practicar» la toca con el sintetizador de cuerda pulsada, con clic opcional, sin tocar la sesión. Velocidad de 25 % a 150 %: al ser notas sintetizadas, el tono no cambia.
- Clic en el número de un compás para repetirlo en loop; Mayús+clic amplía el rango. Clic en la tab mueve la posición.
- Con la sesión sonando, el cursor sigue al transporte (el tiempo 1 de la partitura es el tiempo 1 de la sesión).
- La tab en texto no trae ritmo: cada compás entre | dura 4 tiempos y la posición de cada número marca cuándo suena. Las letras de la izquierda ajustan afinaciones como Drop D.
- Guitar Pro 3–6 (.gp3/.gp4/.gp5/.gpx) no está soportado: exporta como .gp o MusicXML. No lee fotos ni capturas.
- Los lectores se probaron con archivos de muestra construidos a mano, no con exportaciones reales de Guitar Pro o MuseScore.

## Línea de tiempo

- La regla se adapta al zoom: numera cada 1, 2, 4, 8… compases (o cada 0,1 s a 2 h en modo tiempo) para que no se amontone, y la canción siempre llena la vista.
- Selector junto a «PISTAS»: Compases, Tiempo (m:ss o h:mm:ss) o Compases y tiempo (dos filas). Se recuerda entre sesiones.
- Pellizco del trackpad o ⌘ + rueda: zoom suave anclado al punto bajo el cursor.
- Mano al pasar sobre un clip y mano cerrada al arrastrarlo; los bordes recortan.
- En desarrollo, `npm start` renombra el Electron local a «Capzule» (barra de menús) y lo vuelve a firmar ad hoc.

## Panel de sonido y ecualizador

- Pestañas con icono y una luz verde cuando ese efecto está actuando en la pista.
- Ecualizador con pantalla grande: cada banda es un punto de color. Arrástralo (izquierda/derecha cambia la frecuencia, arriba/abajo la ganancia), usa la rueda para el ancho (Q) y haz doble clic para volver a 0 dB.
- Debajo, un fader vertical por banda y uno de salida; la luz de cada banda la enciende o la apaga.

## Edición

- **Compresor (⌘C):** abre los efectos de la pista directo en su compresor; si no tiene, agrega un Compresor de estudio en el primer espacio libre. Otro ⌘C lo cierra. Si estás escribiendo o tienes texto seleccionado, ⌘C sigue copiando.
- **Batería (⌘B):** abre y cierra la Batería Capzule.
- **Ecualizador (⌘⇧Q):** abre y cierra el ecualizador de la pista. **⌘Q cierra Capzule** con el guardado de cierre habitual.
- **Duplicar pista (⌘D):** copia la pista con sus efectos y tomas justo debajo, como «(copia)». También con clic derecho en la cabecera de la pista.
- **Corte inteligente (⇧⌘T):** corta cerca del cabezal, pero en el punto más silencioso a ±250 ms y en un cruce por cero, para que no haya clics.
- **Quitar silencios (⇧⌘X):** «corta los aires» de las tomas seleccionadas (o de toda la pista): deja solo las partes con sonido, con un margen para no cortar respiraciones ni colas. Considera silencio lo que esté 40 dB bajo el pico de la toma (o bajo −45 dBFS) durante más de 0,35 s.
- **Historial (⌥⌘Z):** panel flotante con todos los cambios de la sesión; un clic vuelve a cualquier punto y los pasos deshechos quedan en gris para rehacerlos. ⌘Z deshace y ⇧⌘Z rehace.
- **Paneles:** Sonido, Pedalera, Mezclador y Partitura se agrandan o achican arrastrando su borde superior; doble clic en el borde vuelve al tamaño original. Efectos e Historial se mueven arrastrando su encabezado.
- Sobre las pistas el cursor es una mano; sobre los clips, la mano para tomar y arrastrar.

## EQ Capzule (⌘⇧Q)

Ecualizador por pista en ventana flotante (se mueve desde la barra y se redimensiona desde la esquina). Va después de Efectos y antes del resto del canal.

- **Bandas ilimitadas** (hasta 24): doble clic en la curva crea una; arrastra los puntos (Mayús = fino), rueda = ancho (Mayús+rueda en un corte = pendiente), doble clic en un punto = 0 dB, Opción+clic o clic derecho = borrar, ⌫ borra la elegida.
- **Formas:** campana, shelf de graves y de agudos, corte de graves y de agudos (12–96 dB/oct, Butterworth), notch e inclinación.
- **Modelo por banda**, con los límites del equipo que imita: **Limpio** (todo libre), **Británico** (Q proporcional, ±15 dB), **Clásico** (frecuencias en pasos, ancho fijo, ±16 dB) y **Mastering** (curvas anchas, ±12 dB en pasos de 0,5).
- **Pantalla:** curva total dorada, curva de cada banda en su color, puntos numerados con ganancia, frecuencia y **nota musical**; analizador en vivo (después, antes + después o apagado); medidor de salida y perilla de salida.
- **Editor de banda:** encendido, ‹ número ›, forma, modelo, perillas Frecuencia (azul), Ganancia (roja), Q (naranja) y Pendiente (verde), **Solo** para escuchar solo esa banda y Borrar.
- **Presets:** Bombo y Caja arriba / abajo (de la serie «Mezcla en vivo»), Voz clara, Guitarra en la mezcla y Bajo con cuerpo.
- Fase mínima (sin latencia). Próxima etapa: fase lineal y analógica, Mid/Side y EQ dinámico con lookahead.
- El ecualizador sencillo del panel Sonido sigue disponible; tiene un botón para abrir el EQ Capzule.

## Batería Capzule (⌘B)

Ventana flotante con la batería vista desde arriba: cada pieza se ilumina al sonar y se puede tocar con un clic.

- **Grooves propios** (rock, half-time, balada 6/8, shuffle, funk con fantasmas, pop, metal, punk y un fill de toms) y **tus archivos MIDI** (Abrir MIDI…): lee MIDI estándar con el mapa General MIDI de batería y guarda tus grooves en «Mis MIDI».
- **Patrón por pieza** con la fuerza de cada golpe y el cabezal mientras suena; **Compases** para repetirlo (1 a 16).
- **Mezclador por canal** estilo consola de batería: Bombo, Caja, Hi-hat, Toms, Crash y Ride con fader, paneo, M y S; **Humanizar** (variación de fuerza y de tiempo); **Sala** compartida y **Master**.
- **＋ Agregar a la sesión:** graba el groove humanizado con esa mezcla como **pista de audio** nueva en el cabezal, al tempo de la sesión (⌘Z la quita).
- **Kit:** «Sintetizado» o **Naked Drums · grabado** (batería Yamaha Recording Custom real). El sampler elige la capa de fuerza (hasta 5) y la toma (round robin, la misma en todos los micrófonos para que no haya desfase), el hi-hat cerrado corta al abierto, y cada pieza suena por su micrófono directo (canal de la pieza) más los micrófonos de ambiente: **Overheads, Sala cercana, Sala lejana, Mid-Side y OH abiertos** (−60 dB = apagado y no se carga).
- Los kits grabados se instalan fuera del proyecto, en `~/Library/Application Support/Capzule Desktop/kits/`. Naked Drums:

```bash
git clone --depth 1 https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums.git ~/Library/Application\ Support/Capzule\ Desktop/kits/NakedDrums
```

- Capzule lee el formato SFZ (incluido el de ARIA: `#include`, `#define`, capas, round robin) con `src/sfz-core.js`.
- **Créditos:** Naked Drums © Wilkinson Audio 2016, licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); versión SFZ de kinwie ([sfzinstruments](https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums)). Las muestras no se incluyen en este repositorio.
- La caja de ritmos de 16 pasos sigue en Sonido › Batería.

## Grabación

R graba de inmediato, sin cuenta previa, y la pista armada muestra un clip rojo que crece con la onda de la entrada mientras tocas. Al detener, se reemplaza por la toma real con latencia compensada.

## Mezclador

⌘M o Ver → Mezclador. Una tira por pista (paneo, fader vertical, medidor, M y S) y el master. Comparte los valores con las cabeceras de pista y se deshace con ⌘Z. Doble clic vuelve un fader o paneo a 0. Minimizar sigue en el menú Ventana, sin atajo.

## CAPA · looper de 4 capas

Ver → CAPA (⌘L) o el botón «CAPA looper» en la pedalera. Cuatro capas independientes en la misma canción, controladas con dos gestos:

- Tocar: grabar, cerrar, mutear o recuperar. Mantener 1 s: borrar solo esa capa (azul durante 8 s, toca para recuperarla).
- TODO: tocar para parar o reanudar al compás; mantener 2 s para borrar todo. Teclado: 1–4 y espacio.
- La primera capa ajusta inicio y cierre al ataque real más cercano al pisotón (buffer circular de la entrada). El tempo sale de su duración, eligiendo 1/2/4/8/16 compases según el BPM más cercano al de la sesión. No se detecta el pulso dentro del audio.
- Las demás capas empiezan y cierran en límites de compás (con rescate retroactivo si pisas justo tarde) y duran ½×, 1×, 2× o 4× la primera.
- Mute y recuperación entran en el siguiente pulso. Las capas viven en memoria; «Llevar a pistas» las copia a la sesión (dos vueltas de la más larga) y entonces se guardan.
- CAPA no reproduce la entrada: escúchate con el Direct Monitor de la interfaz.

## Asistente

Análisis FFT en un Worker separado y propuestas conservadoras sobre el EQ real de una pista. Modos manual, propuesta y aplicación por botón explícito. No hay modelo generativo ni proveedor externo configurado. Reconoce un vocabulario local de brillo, calidez y suavidad; no ejecuta código ni interpreta instrucciones arbitrarias.

No diagnostica ruido, zumbido o distorsión a partir de una simple diferencia espectral. Cada propuesta muestra objetivo, parámetros y motivos. Si cambias la pista después del análisis, la propuesta se rechaza al aplicar. ⌘Z deshace su aplicación. No se ofrece A/B con loudness igualado.

## Compilar y verificar

```sh
cd desktop
npm ci
node scripts/adapt.cjs
npm test
npm run build
```

El bundle se genera en la carpeta temporal `CapzuleDesktopBuild/Capzule Desktop-darwin-arm64`, fuera de Documentos sincronizado. `CAPZULE_OUTPUT` permite cambiar el destino. La firma ad hoc local se realiza con `codesign --force --deep --sign - "ruta/Capzule Desktop.app"`; no está notarizada para distribución pública.

`--desktop-check` ejecuta una comprobación con perfil temporal y audio sintético: acceso local, contexto seguro, carga AudioWorklet, WAV offline, análisis Worker, propuesta caducada, aplicar/deshacer, guardado/reapertura, cinco pedales, alineación de filas y separación real de dos canales por splitter. No usa el micrófono.

`base/` permanece como copia de procedencia. `scripts/adapt.cjs` genera la variante local; `src/renderer-extra.js`, `src/features.js`, `src/main.cjs` y `ui/analysis-core.js` contienen los cambios principales.

## Limitaciones pendientes

No hay aún hosting de Audio Units, MIDI, automatización, buses arbitrarios, grabación continua a disco ni proyectos portátiles. El AudioWorklet heredado conserva las muestras de una toma en memoria hasta finalizar y luego persiste en IndexedDB. No se ha medido estabilidad en sesiones largas, round trip de la UM2 o rendimiento sostenido. No se considera recuperado el código de la versión desktop antigua.

## Transporte 0.8.2

Una fila fija de 68 puntos agrupa transporte, reloj, tempo, Audio y master. El botón «Más controles» (⋯) abre rejilla, cuenta previa, tap tempo, canal, batería, importación y exportación. Los menús nativos mantienen sus accesos. La identidad «Este Mac» se muestra en el pie de la ventana.

En 0.8.3 se eliminó el recuadro de sesión vacía del timeline. Las instrucciones siguen disponibles en Ayuda.

## Cabeceras de pistas 0.8.4

Nombre e índice en la primera fila; R/E y M/S junto al panorama en la segunda; entrada mono, volumen y dB en la tercera. Añadir pista queda visible y las herramientas de edición están en el menú de puntos del encabezado. Se conserva la altura de 84 puntos de clips y cabeceras. Se corrigió también el clic de controles al seleccionar una pista distinta, sin destruir el elemento antes del evento.

## Cabezal Capzule

Frente propio de amplificación: revestimiento celeste en vista frontal, logo crema y placa dorada con perillas negras, selector de modelo y encendido con indicador ámbar. Las seis perillas controlan el motor existente en vivo y al exportar. El cambio visual no incorpora código ni impulsos del repositorio de micbuffa.

**Amplificadores (⌘A):** abre directamente el cabezal de guitarra o bajo de la pista. En campos de texto conserva Seleccionar todo. Una pista sin cadena recibe una de guitarra con ampli y gabinete apagados; una cadena de voz, piano o batería se conserva.

## VOX para practicar

Modelos propios aproximados «VOX AC30 · Normal» y «VOX AC30 · Top Boost» y gabinete por filtros «VOX · 2x12 abierto». Incluyen Tone Cut después de la etapa de saturación, trémolo (Hz y profundidad) y un control Contorno adicional de Capzule. No son modelos de circuito ni presets históricos de los Beatles. No se incorporó código de vox-amp-librarian: ese proyecto controla amplificadores físicos por MIDI/USB y no contiene el motor de audio.

## Capturas aprendidas

La base experimental propia de filtros FIR y saturación aprendidos se entrena fuera de la app y carga un JSON en Efectos › Capturas › Captura Capzule. Ver [CAPTURAS.md](CAPTURAS.md). No incluye una captura de Orange ni los seis pedales de referencia: requiere audio limpio/procesado real para entrenar. Los frentes y nombres visibles usan Capzule; se mantienen los IDs internos para abrir sesiones anteriores.

## Capzule IA

Menú Capzule IA o ⌘⇧I: prepara una instrucción musical con idea, estilo, tempo, voces y letra. «Copiar instrucción» permite pegarla en Suno; «Abrir Suno» abre únicamente su página oficial en el navegador del sistema. «Importar audio generado» lleva los archivos descargados a pistas nuevas desde el cabezal. La generación ocurre en Suno con la cuenta del usuario: no se ha configurado OAuth/MCP ni API directa dentro de Capzule. No se envían automáticamente sesiones ni audio.

## Capzule Videolyrics

En Capzule IA › Videolyrics, o ⌘⇧V. Editor local para pegar tu letra, abrir un audio o renderizar la mezcla de la sesión, distribuir tiempos iniciales aproximados, marcar el comienzo de cada línea mientras escuchas y editar inicio/final en segundos. Importa y exporta subtítulos SRT. La distribución no detecta voz ni palabras.

Tres estilos tipográficos planos, imagen de fondo opcional y formatos horizontal 1920×1080, vertical 1080×1920 o cuadrado 1080×1080. La vista previa y los fotogramas exportados usan el mismo dibujo de canvas. La versión inicial produce escenas estáticas por línea: no incluye animación por palabra ni generación automática de imágenes con IA. Puedes importar fondos que hayas generado fuera de la app.

Exportación local MP4 H.264/AAC a 30 fps, con progreso y cancelación. Requiere `ffmpeg` y `ffprobe` en `/opt/homebrew/bin` o `/usr/local/bin` (disponibles en este Mac); no se incluyen dentro de la aplicación. Se valida la duración de nuevo con FFprobe y no se aceptan canciones de más de 330 segundos (5:30), sin truncarlas. Si usas la mezcla, el límite incluye las colas de efectos que añade el exportador.

Título, artista, letra, estilo y marcas se conservan como borrador local. Al reabrir hay que cargar de nuevo el audio y, si corresponde, la imagen de fondo; no están incorporados en el borrador. Se permiten hasta 160 líneas de 300 caracteres. Los subtítulos importados deben estar ordenados y sin superposiciones.

### Balance antes del EQ

El asistente permite elegir el instrumento y consultar «Guía de balance antes del EQ», también visible en las propuestas. Sigue el orden bombo, batería, voz principal, coros, bajo y guitarras, a partir del resumen del método compartido por el usuario. Los faders y el panorama se ajustan manualmente por escucha. Los niveles espectrales de −15/−10 dB del ejemplo no se convierten en objetivos RMS, pico o LUFS. La guía no añade buses, grupos, medición de enmascaramiento ni comparación A/B igualada.

### EQ correctiva y tonal

El asistente permite elegir la aplicación del EQ o deducirla del objetivo. Correctiva propone recortes conservadores solo ante excesos medidos en las bandas admitidas; no identifica por sí sola defectos de micrófono. Tonal sigue preferencias de brillo, cuerpo y suavidad. Las solicitudes de enmascaramiento no generan huecos automáticos con el análisis de una sola pista. La propuesta muestra el tipo de aplicación; se mantienen la revisión, el modo de aplicación explícita y deshacer.
