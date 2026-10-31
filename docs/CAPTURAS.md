# Capturas aprendidas de Capzule

Primera base experimental propia: filtros FIR causales y saturación tanh por etapas. El entrenamiento ajusta sus coeficientes con gradientes y Adam. Usa NumPy, sin PyTorch, sin pesos de terceros ni dependencias de Orange-neural-amp. No es una implementación de su red de biquads multicanal.

## Grabar y entrenar

Necesitas dos WAV mono PCM de 16/24/32 bits: la señal limpia y exactamente la misma señal pasada por el equipo. Misma frecuencia y niveles coherentes, sin clipping; incluye notas, acordes, ataques y silencios. Alinea ambas grabaciones. `--delay 240` recorta 240 muestras del comienzo de la procesada; no hay detección automática de latencia. La versión inicial no modela perillas ni equipos variables: aprende un ajuste fijo.

Con Python y NumPy disponibles:

```sh
python3 scripts/train-capture.py limpia.wav procesada.wav mi-captura.json --name "Mi overdrive" --steps 600 --delay 0
```

El primer 75 % entrena y el último 25 % valida. Se exporta únicamente si mejora la validación frente a la inicialización. El archivo `.metrics.json` informa ESR; no prueba equivalencia perceptual. Esta división sobre la misma toma debe complementarse con otra interpretación para evaluar generalización.

En Efectos › Guitarra o Bajo › un espacio libre › Capturas › Captura Capzule › Cargar captura… importa el JSON del modelo, sin el sufijo `.metrics`. Se guarda dentro de la sesión y se puede deshacer la carga. Usa la misma frecuencia de audio de la captura. La entrada y salida ajustan el nivel, pero no equivalen a las perillas originales del equipo.

El procesamiento conserva la memoria de los filtros entre bloques de audio. La misma implementación se usa al tocar y exportar. No agrega ruido analógico ni sobremuestreo: hay que evaluar aliasing y consumo con capturas reales antes de usarlo como sustituto de un pedal. Un error de frecuencia se informa explícitamente, no se remuestrean coeficientes silenciosamente.

## Referencias de la pedalera solicitada

Objetivo musical compartido por el usuario, sin afirmar fidelidad de las implementaciones actuales:

- Preamp y chorus inspirado en CE-1.
- Booster inspirado en M133 Micro Amp.
- Wah inspirado en WH-10, después de las distorsiones en la cadena solicitada.
- Distorsión inspirada en DS-2 Turbo.
- Fuzz sostenido inspirado en Big Muff Pi.
- Fuzz de carácter inspirado en Fuzz Factory.

Los efectos existentes son puntos de partida. Esta lista no significa que esos seis modelos ya estén implementados. El sistema de capturas inicial sirve para efectos estáticos: chorus y wah requieren procesamiento variable propio; delay/reverb largos quedan fuera del alcance de los FIR cortos.

Verificación: `npm test` y `python3 scripts/test-capture-training.py`. La prueba Python verifica gradientes, aprende una señal sintética y compara la inferencia muestra a muestra con JavaScript. Esa señal no representa una captura de un equipo real.
