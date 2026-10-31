# Verificación local de Capzule Desktop 0.8.1

- Cinco pruebas del núcleo DSP pasaron: silencio, RMS/pico de seno conocido, instrucciones desconocidas, cambios acotados y lenguaje sobre ruido sin diagnóstico inventado.
- El bundle arm64 pasó `--desktop-check` con perfil temporal y sin micrófono. Resultado:

```json
{"localLogin":true,"secureContext":true,"audioWorklet":true,"offlineWavBytes":28844,"analysisWorker":true,"staleProposalRejected":true,"proposalUndo":true,"monoRouting":true,"pedals":5,"persistence":true,"parametricFrequency":1000,"tracks":1}
```

- La prueba de routing inyecta señales diferentes en los dos canales de un buffer estéreo y comprueba que llegan separadas a los canales elegidos. Volver a sincronizar sin cambios no reconecta el splitter.
- Se comprobó también la alineación de altura entre cabeceras y clips.
- El bundle quedó firmado ad hoc y pasó `codesign --verify --deep --strict`.
- La sesión y audio local en IndexedDB se respaldaron antes de instalar 0.8.1.

No se verificaron físicamente la UM2, permisos de micrófono sobre esa interfaz, round trip, desconexiones, tomas largas o buffer underflows de hardware. El selector de dispositivo y el routing mono están implementados; las cifras de latencia de las APIs no equivalen a una calibración física.

## Revisión 0.8.2

Pasó la misma comprobación integrada de audio, propuestas, routing mono y persistencia, con medición adicional del DOM a 1000, 1280 y 1440 de ancho. En los tres tamaños: transporte de 68 puntos de alto, sin overflow horizontal ni controles fuera del rectángulo. Se mantienen cinco pedales.

## Revisión 0.8.4

Pasó `--desktop-check` con `sidebarControls:true` y anchos reales 1000/1280/1440. La comprobación hace pointerdown y clic sobre Solo de una pista inicialmente no seleccionada y comprueba que el control sobrevive y modifica la pista correcta. A esos tres anchos se comprueba también que los controles laterales no quedan fuera de sus filas. Audio sintético, routing, propuestas, deshacer y persistencia volvieron a pasar.
