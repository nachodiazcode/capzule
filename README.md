# Capzule 🎸

> Digital Audio Workstation (DAW) profesional para guitarristas y productores musicales. Construido con JavaScript, C++, WebAssembly, HTML5, CSS3, Web Audio API y Electron.

Es un estudio privado, de una sola persona. No es un producto público.

**Si retomas este repo, lee primero [`docs/ESTADO.md`](docs/ESTADO.md).** Ahí está el mapa actual: qué ya suena, qué es esqueleto, dónde vive cada archivo y cómo no romper el build. `docs/DESKTOP.md` es el manual anterior de la app de escritorio; el estado de ArtisanMusic y del separador está en `ESTADO.md`.

---

## 🏛️ Arquitectura del Proyecto (Patrón MVC)

El proyecto sigue una estricta separación de responsabilidades mediante la arquitectura **Modelo-Vista-Controlador (MVC)**:

```text
capzule/
├── assets/                # Recursos visuales e iconografía (.icns, .png)
├── base/                  # Plantillas base del motor de audio e interfaz original
├── docs/                  # Documentación técnica, guías e historial de procedencia
│   ├── recovery/          # Manifiesto de integridad y registro de procedencia
│   ├── CAPTURAS.md        # Documentación de modelos y capturas neuronales
│   ├── DESKTOP.md         # Manual técnico de la app de escritorio recuperada
│   ├── ESTADO.md          # Mapa actual: qué funciona, qué es esqueleto, dónde está cada pieza
│   ├── IDEAS.md           # Hoja de ruta y exploración técnica
│   └── VERIFICACION.md    # Registros de verificación y benchmarks
│
├── scripts/               # Herramientas de adaptación, compilación y empaquetado
│
├── src/                   # CÓDIGO FUENTE (ARQUITECTURA MVC)
│   ├── models/            # MODELOS (Lógica de dominio, DSP y algoritmos)
│   │   ├── capa-core.js           # Motor y lógica de bucle por capas (Looper)
│   │   ├── capa-worklet.js        # Procesador AudioWorklet en tiempo real
│   │   ├── capture-core.js        # Inferencia de capturas y filtros FIR causales
│   │   ├── capture-worklet.js     # AudioWorklet para simulación de amplificadores
│   │   ├── groove-core.js         # Mapeo General MIDI y humanizador rítmico
│   │   ├── peq-core.js            # Filtros biquad y modelos hardware de EQ
│   │   ├── rig-core.js            # Normalización y topología de pedales/amplificadores
│   │   ├── rig-worklet.js         # AudioWorklet para procesamiento del Rig
│   │   ├── supersonic-dsp.cpp     # Modelo DSP del Super-Sonic 22 en C++
│   │   ├── supersonic-worklet.js  # Integración WebAssembly con AudioWorklet
│   │   ├── score-core.js          # Parser de MusicXML y tablaturas Guitar Pro
│   │   ├── sfz-core.js            # Intérprete de formato SFZ y multimuestreo
│   │   └── videolyrics-core.js    # Sincronización y distribución de letras
│   │
│   ├── views/             # VISTAS (Presentación visual, estilos e interfaces)
│   │   ├── looper-ui.js           # Elementos visuales del looper
│   │   ├── rig-ui.js              # Renderizador interactivo de racks y pedales
│   │   └── *.css                  # Estilos visuales de cada módulo (pedalboard,
│   │                              # mixer, peq, score, rig, drumkit, etc.)
│   │
│   └── controllers/       # CONTROLADORES (Orquestación, eventos e IPC)
│       ├── main.cjs               # Proceso principal de Electron y ventanas
│       ├── capa.js                # Controlador del looper y atajos de teclado
│       ├── capzule-ia.js          # Controlador del asistente y panel IA
│       ├── channel.js             # Controlador de canales e inserciones
│       ├── clips.js               # Controlador de línea de tiempo y pistas
│       ├── drumkit.js             # Controlador de caja de ritmos y mezclador
│       ├── editing.js             # Operaciones de edición (corte, silenciar, deshacer)
│       ├── features.js            # Gestión de funcionalidades globales
│       ├── mixer.js               # Controlador de consola de mezclas
│       ├── peq.js                 # Controlador del ecualizador paramétrico
│       ├── renderer-extra.js      # Ciclo de vida y persistencia en sesión
│       ├── rig.js                 # Controlador de la cadena de efectos
│       ├── score.js               # Controlador de reproducción de partituras
│       ├── sidebar.js             # Navegación y paneles laterales
│       ├── timeline.js            # Controlador de transporte y posición
│       └── videolyrics*.js        # Controladores de sincronización lírica
│
├── test/                  # Suite completa de pruebas unitarias y de integración
├── ui/                    # Bundle generado y servido por Electron
├── package.json           # Configuración, scripts y dependencias
├── .gitignore             # Archivos excluidos del control de versiones
└── README.md              # Documentación principal
```

---

## 🚀 Inicio Rápido

### Requisitos previos
- **Node.js** (v18 o superior)
- **macOS** (optimizado para Apple Silicon / arm64)

### Instalación de dependencias

```bash
npm install
```

### Ejecutar en modo desarrollo

```bash
npm start
```

### Ejecutar suite de pruebas

```bash
npm test
```

### Compilar aplicación para distribución

```bash
npm run build
```

---

## 🎹 Características Principales

- **Capa (Looper)**: Grabación en bucle de 4 capas sincronizadas con corrección temporal.
- **Rig de Efectos**: Pedalboard modular con emulación analógica (overdrive, delay, chorus, reverb, compresores ópticos/FET, ecualizadores y amplificadores clásicos).
- **Prisma EQ**: Ecualizador paramétrico quirúrgico con analizador de espectro y emulación de curvas de consolas vintage.
- **Partituras y Tablaturas**: Soporte para MusicXML, Guitar Pro (GP7/GP8) y tabs en texto plano con práctica interactiva.
- **Batería y Secuenciador**: Motor SFZ multi-micrófono y mapeo rítmico General MIDI con humanización.
- **Audio Worklets nativos**: Procesamiento de audio de ultrabaja latencia en hilos dedicados sin bloquear la interfaz.
