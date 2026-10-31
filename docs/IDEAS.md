# Ideas pendientes para Capzule

Lista de referencias e ideas guardadas el 28 de octubre de 2026, para retomarlas después.

## Videos de tono (Max Veres)

- **Audioslave – «Show Me How To Live»**: adivinar qué gabinete suena. Idea: un modo «adivina el gabinete» en el Rig, que compare gabinetes o IR con la misma toma.
  https://www.youtube.com/shorts/0L5eHvVxNcU
- **Guns N' Roses – «November Rain»**: Marshall JCM Slash, gate, overdrive como boost, EQ gráfico y hall de 4,3 s. Ya está como preset «Balada épica · 1991».
  https://youtube.com/shorts/AWGOPVuTs2g
- **Pearl Jam – «Even Flow»**: overdrive verde y crunch británico. Ya está como preset «Grunge · 1991».
  https://www.youtube.com/shorts/_9kutyDMxsI
- **Metallica – «Blackened»**: estilo Mark IV, Lead Gain 9.5, medios en 1 y EQ en V. Ya está como preset «Thrash · 1988».
  https://www.youtube.com/shorts/_VNR82226nU
- **Black Sabbath – «Paranoid»** a 82 BPM: practicar con la Partitura (velocidad y loop).
  https://www.youtube.com/shorts/v5b1f3OFbI0

## EQ interno de Capzule (⌘Q) — lo más importante

Referencias: FabFilter Pro-Q (precisión y analizador) y Kirchhoff EQ (bandas con modelos de hardware). Objetivo: precisión quirúrgica + personalidad del hardware clásico.

1. **Bandas independientes con modelo de hardware por banda.** Cada banda elige su «carácter» (estilo consola británica tipo SSL, estilo Neve, estilo Sontec, o limpio/digital). Así se arma un EQ a medida por sesión. (Nombres propios genéricos; sin marcas.)
2. **Comportamiento auténtico del modelo.** Al elegir un modelo, la banda queda limitada como el equipo real: Q y pendientes posibles, frecuencias fijas o en pasos, interacción entre ganancia y ancho (Q proporcional), saturación suave. En «Limpio» todo es libre.
3. **Modos de fase:** fase mínima (cero latencia), fase lineal (sin desfase, con latencia) y analógica (curvas y fase como el hardware).
4. **Mid/Side:** procesar y escuchar por separado Mid, Side, izquierda o derecha, por banda.
5. **EQ dinámico** con umbral por banda y **lookahead** ajustable.
6. **Estilo Pro-Q:** bandas ilimitadas con doble clic, arrastre directo de puntos, analizador en vivo antes/después, solo de banda, varias formas (campana, shelf, corte, notch, inclinación).
7. **Interfaz personalizable:** colores y flujo de trabajo, y **favoritos de modelo por banda** guardados para mezcla y mastering.
9. **Próximo:** expansor además de gate (más natural en la caja de arriba: deja los golpes fantasma) y botón de **polaridad (Ø)** por pista para sumar las dos cajas o los dos bombos sin cancelaciones. Modelo de banda «Consola digital» (modos LCut/LShv/PEQ/VEQ/HShv/HCut de la Midas M32).
8. Se abre con **⌘Q** (ya existe el atajo; hoy abre el EQ del canal).

## Amplificadores para el catálogo del Rig

- Laney (tipo Lionheart) y Bogner Überschall: con nombres genéricos, como el resto.
- Afinar el «Naranja británico» con el modelo de circuito de **Crush20L** (licencia MIT).
  https://github.com/jedlamartin/Crush20L

## Instrumentos virtuales y pedales (por revisar licencia y calidad)

- Órgano Hammond: https://github.com/search?q=organ+hammond&type=repositories
- Pianos realistas: https://github.com/search?q=piano+realist&type=repositories
- Piano honky-tonk: https://github.com/search?q=honky+tonk&type=repositories
- Pedales tipo BOSS: https://github.com/gantbd/BOSS y https://github.com/search?q=pedals+boss&type=repositories
- Simuladores de guitarra: https://github.com/search?q=guitar+simulator&type=repositories

## Partitura

- Abrir Guitar Pro antiguos (.gp3/.gp4/.gp5/.gpx) portando la lectura de **GuitarPro-to-Midi** (revisar licencia).
  https://github.com/alexsteb/GuitarPro-to-Midi
- Leer partituras desde fotos: necesitaría un modelo de IA externo y conexión. Hoy Capzule funciona sin conexión.

## Descartados

- https://github.com/aestevens/amplitube: no es AmpliTube, es un reproductor de audio de YouTube.
- https://github.com/dpurgin/guitarpro6-rpm: es un instalador de Guitar Pro 6 para Linux, no aporta código.
