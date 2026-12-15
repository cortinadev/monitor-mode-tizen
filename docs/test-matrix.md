# Protocolo A/B y matriz de pruebas (P0-04)

> **Estado: protocolo sin ejecutar. Este documento no contiene resultados.** Los resultados se anotan en [hardware-validation.md](hardware-validation.md). El gate lo decide el orquestador en P0-06 según el [ADR 0001](decisions/0001-p0-scope-and-gate.md).

Este protocolo sirve para que el propietario, solo en casa, compare la entrada HDMI nativa de la Samsung QN90F de 43" con la app. Desarrolla la sección 7 de [product.md](product.md).

## 0. Cómo usar este documento

1. Lee una vez las secciones 1 a 3.
2. Haz la preparación (sección 4) y el **bloque 0** (sección 5). El bloque 0 está pensado para detectar pronto un NO-GO.
3. Si el bloque 0 no da un fallo claro, sigue la matriz por prioridad (sección 6) y los procedimientos (sección 7).
4. Al terminar la campaña, restaura los ajustes (sección 8). Si usas la TV entre sesiones, restáuralos también al final de cada sesión. La sección 9 explica cómo se traduce cada resultado en GO provisional, CONDICIONAL o NO-GO.

Cada prueba termina en uno de estos estados:

| Estado | Significado |
|---|---|
| PASA | Cumple el criterio de paso |
| FALLA | Incumple el criterio y el fallo se ha confirmado repitiendo la prueba |
| NO CONCLUYENTE | Se ejecutó, pero el método no permite decidir |
| NO EJECUTADA | No se pudo hacer: falta herramienta, la función no existe en la app, etc. |

Un resultado conseguido en la TV lleva la etiqueta `probado en hardware`. Un dato que solo informa la API, el sistema operativo o el Game Bar es un dato de **señal**, no del panel. Anótalo como tal.

## 1. Qué se compara

| Condición | Qué ve la TV |
|---|---|
| A | La entrada HDMI nativa, con la configuración habitual de monitor o juego |
| B | La misma entrada mostrada por la app, con el OSD oculto |
| C | Lo mismo que B, con el OSD de la app visible |
| D | B después de cerrar el OSD (D1) y B después de un cambio de entrada desde la app (D2) |

Un **modo** es la combinación de equipo, resolución, Hz, SDR o HDR y VRR on u off. Entre A y B no cambia nada más: el cable, el puerto, la GPU, el modo de vídeo del ordenador y los ajustes de la TV son los mismos. Si la TV obliga a cambiar algún ajuste en B, se anota. Las condiciones A y B se alternan en varias rondas para que la deriva o el orden no sesguen el resultado.

## 2. Qué cuenta como evidencia

- La resolución y los Hz que devuelve la API de la app (`getVideoResolution`), `requestAnimationFrame`, los ajustes del sistema operativo o de la GPU y el Game Bar de la TV **describen la señal**. No prueban el refresco real del panel ni la latencia. Se anotan, pero ninguna prueba se da por superada solo con ellos.
- En este protocolo, solo dos pruebas observan el panel: la de fotogramas omitidos (FRM, sección 7.2) y la de latencia (LAT, sección 7.1), ambas con la cámara. Las dos tienen límites, explicados en su sección.
- Las fotos sirven para comparar A y B tomadas seguidas, con el mismo encuadre. No son medidas: el procesado del iPhone puede cambiar el aspecto.
- **Privacidad:** el repositorio es público. No fotografíes ni anotes números de serie, DUID, IP, nombres de red ni datos personales. La pantalla "Acerca de este televisor" muestra el número de serie: copia a mano solo el código de modelo y la versión de firmware. Los clips del iPhone llevan ubicación en sus metadatos. Toda la evidencia en bruto se guarda en `evidence/`, que git ignora, y en hardware-validation.md solo se citan nombres de archivo.

## 3. Equipo y montaje

### 3.1 Equipo

| Equipo | Uso | A anotar |
|---|---|---|
| Samsung QN90F 43" | Pantalla bajo prueba | Código de modelo y firmware (sin número de serie) |
| PC con RX 7900 XT, Windows 11 y CachyOS | Fuente principal: primero Windows, luego CachyOS | Versión de SO, driver y escritorio |
| Mac | Segunda fuente, después del PC | Modelo, chip, macOS, si la salida es HDMI directa o con adaptador |
| Segundo monitor | Referencia fija para la latencia | **Modelo, Hz máximo y Hz usado** (hoy desconocidos), tipo de conexión, si tiene VRR |
| iPhone 14 Pro | Cámara lenta 1080p a 240 fps (≈ 4,17 ms por fotograma) | Versión de iOS |
| Trípode o apoyo fijo | Que la cámara no se mueva entre rondas | — |

Cada ordenador va a su propio HDMI de la TV. El segundo monitor se conecta **al ordenador que se está probando** (por DisplayPort o HDMI de la GPU), nunca a la TV. Si el Mac no admite dos pantallas externas a la vez, usa como referencia su pantalla integrada, fijada a 60 Hz si es ProMotion y macOS lo permite, y anótalo. No hay medidor de latencia: por eso el resultado de latencia es "provisional, medido a 240 fps" (ADR 0001).

### 3.2 Montaje para las pruebas con cámara

1. Coloca el segundo monitor pegado a un lateral de la TV, con el centro de ambas pantallas a una altura parecida y a una distancia de la cámara similar. Así las dos quedan en el mismo plano de vídeo: en el mismo encuadre y enfocadas a la vez.
2. Pon el iPhone en horizontal sobre el trípode, con la lente 1x y sin zoom. El zoom puede hacer que el iPhone cambie de lente. Encuadra las dos pantallas completas.
3. Configura **Ajustes > Cámara > Grabar a cámara lenta > 1080p a 240 fps**.
4. Apaga las lámparas LED o fluorescentes, que con la red de 50 Hz parpadean a 100 Hz y crean bandas en cámara lenta. La luz de las pantallas basta.
5. Antes de grabar, mantén el dedo sobre la imagen de la TV para bloquear la exposición y el enfoque, si el modo cámara lenta lo permite (no verificado). Baja un poco la exposición si los parches blancos se ven quemados.
6. A partir de aquí, no muevas la cámara ni las pantallas hasta terminar el modo. Si algo se mueve, anótalo; si el encuadre cambia mucho, repite el modo desde la primera ronda.

### 3.3 Escritorio extendido, nunca duplicado

- Usa siempre **extender** escritorio, con la TV como pantalla principal en el modo que se prueba.
- No uses **duplicar**: el sistema puede forzar una resolución común, otro refresco o desactivar el VRR de la TV. Entonces ya no se mide el modo que interesa.
- Tras conectar el segundo monitor, comprueba con el Game Bar y con los ajustes del SO que la TV sigue en el modo esperado.
- Fija el segundo monitor en su refresco máximo, con su VRR desactivado si lo tiene.
- Fuera de las pruebas de latencia, desconecta o desactiva el segundo monitor. Así no interfiere con el resto de pruebas.

## 4. Preparación (PRE)

Hazla al empezar la campaña y repite PRE-02 y PRE-03 si cambian el firmware, el driver o la versión de la app.

| ID | Paso |
|---|---|
| PRE-01 | **Anota los ajustes de la TV antes de tocar nada** en la tabla de hardware-validation.md (sección 2). Haz fotos de cada menú relevante en `evidence/`, sin pantallas de red ni "Acerca de". Como mínimo: modo de imagen, Modo Juego y su modo automático (ALLM), Game Motion Plus, VRR/FreeSync, mapeo de tonos HDR o HGiG, Local Dimming (el propietario lo tiene en Bajo), brillo, contraste, nitidez, color, gamma, nivel de negro HDMI, Señal de entrada plus de cada puerto, icono o tipo de dispositivo de cada entrada, tamaño de imagen (ajustar a pantalla), optimización de brillo o sensor de luz, ahorro de energía, Anynet+ (HDMI-CEC), salida de sonido y actualización automática. Usa el nombre exacto que muestre el menú. |
| PRE-02 | Anota las versiones: firmware de la TV, versión y commit de la app, versión de Tizen si la app la muestra, SO y driver de cada equipo e iOS. |
| PRE-03 | **Línea base de A.** En cada equipo y SO, anota qué modos alcanza A: 4K a 60, 120 y 165 Hz, SDR y HDR, VRR, formato de color y profundidad de bits. Toma el dato de los ajustes del SO y la GPU y del Game Bar, en A. Lo que A no alcanza queda fuera de la matriz para ese equipo. |
| PRE-04 | Indica qué modos usas a diario en cada equipo. Son los **modos relevantes** del gate. W1, W2 y W3 son relevantes siempre, porque el ADR exige 4K165, VRR, HDR y 4:4:4. |
| PRE-05 | Copia la página del apéndice A en un archivo `estimulos.html` de cada ordenador. Comprueba que abre sin red. |
| PRE-06 | Haz una grabación de prueba de 3 s y pásala al Mac como original sin modificar: Fotos > Archivo > Exportar > Exportar original sin modificar (no verificado). Comprueba que el archivo está a 240 fps, por ejemplo con QuickTime Player > Ventana > Mostrar inspector de película (no verificado). Si llega a 30 fps, el método de transferencia no sirve. |
| PRE-07 | Si te parece bien, durante la campaña desactiva la actualización automática de la TV y el sensor de luz o la optimización de brillo. Anota el cambio y restáuralo en FIN-01. Si el firmware cambia a mitad de campaña, repite el bloque 0. |

## 5. Bloque 0: cribado de NO-GO

Objetivo: en una sesión (estimación: 2 a 3 h, incluida la preparación), comprobar el modo más exigente del PC con Windows (4K165) y parar pronto si la app pierde algo. Haz las pruebas en este orden, de la más barata a la más cara.

| ID | Prueba (modo) | Cómo | Criterio de paso | Si falla |
|---|---|---|---|---|
| S-01 | Imagen en B (W1) | Abre la app y elige la entrada del PC | Se ve el escritorio a pantalla completa: sin bordes, sin recortes y sin negro. El mando abre y cierra el OSD y se puede volver a A | No es un veredicto del gate: es un bloqueo de P0-03. Avisa al orquestador |
| S-02 | Señal en B (W1, W2) | Game Bar en A y en B (FRM-02), ajustes del SO en B (FRM-01) | B muestra 3840×2160 a 165 Hz, VRR y Modo Juego igual que A, y el PC sigue en 4K165 tras pasar a B | Repite una vez. Si se confirma, es candidato a NO-GO |
| S-03 | HDR en B (W3) | Activa HDR en Windows estando en B | La TV entra en HDR igual que en A | Repite. Si se confirma, candidato a NO-GO |
| S-04 | VRR en B (W2) | VRR-01 a 60, 100 y 140 fps | Sin tearing y con el Game Bar siguiendo los fps, igual que en A | Repite. Si se confirma, candidato a NO-GO |
| S-05 | 4:4:4 y 1:1 (W1) | CHR-01 y CHR-02, solo observación y una foto | B igual que A | Repite. Si se confirma, candidato a NO-GO |
| S-06 | Fotogramas a 165 Hz (W1) | FRM-03 con 3 ventanas en A y en B | Criterio de FRM-03 | Si da FALLA, candidato a NO-GO |
| S-07 | Latencia (W1) | LAT A/B, solo la primera etapa (6+6 rondas, 30+30 tomas) | Regla de la sección 7.1.7 | FALLA: candidato a NO-GO. PASA o NO CONCLUYENTE: sigue con la matriz, donde LAT-W1 se amplía si hace falta |

Si una prueba del bloque 0 da un fallo claro:

1. Repítela una vez: reinicia la app y comprueba de nuevo A.
2. Si el fallo se confirma, no sigas con la matriz completa. Anótalo y avisa al orquestador. Según el ADR 0001 es un NO-GO, y el siguiente paso es probar el selector que delega en `org.tizen.tv-viewer`, que queda fuera de este protocolo.

## 6. Matriz de modos y prioridades

### 6.1 Modos

Solo se prueban los modos que A alcanza (PRE-03). En el resto se anota "A no lo soporta".

| Modo | Equipo | Señal | Prioridad |
|---|---|---|---|
| W1 | PC Windows 11 | 4K 165 Hz SDR, VRR off | 1 |
| W2 | PC Windows 11 | 4K 165 Hz SDR, VRR on | 1 |
| W3 | PC Windows 11 | 4K 165 Hz HDR, VRR on | 1 |
| W4 | PC Windows 11 | 4K 120 Hz SDR, VRR on | 2 |
| W5 | PC Windows 11 | 4K 60 Hz SDR, VRR off | 2 |
| W6 | PC Windows 11 | 4K 165 Hz HDR, VRR off | 3 |
| W7 | PC Windows 11 | 4K 120 Hz HDR, VRR on | 3 |
| L1 | PC CachyOS | El modo máximo que alcance A, SDR, VRR on si A lo soporta | 2 |
| L2 | PC CachyOS | L1 con HDR, si A lo soporta | 3 |
| L3 | PC CachyOS | 4K 60 Hz SDR | 3 |
| M1 | Mac | El modo máximo que alcance A, SDR, con VRR (Adaptive-Sync) si A lo soporta | 2 |
| M2 | Mac | M1 con HDR, si A lo soporta | 2 |
| M3 | Mac | 4K 60 Hz SDR | 3 |

Con la 7900 XT en CachyOS hay que comprobar en A qué modos HDMI se alcanzan de verdad. Hay informes públicos de limitaciones de HDMI 2.1 en el driver libre de AMD; es una `hipótesis` no verificada para la versión instalada.

### 6.2 Pruebas por modo

✔ = se hace, · = no se hace. Las pruebas de la sección 7 que no dependen del modo se hacen en W1 o en el modo habitual de cada equipo.

| Modo | FRM señal | FRM cámara | LAT | VRR | HDR | CHR | IMG |
|---|---|---|---|---|---|---|---|
| W1 | ✔ | ✔ | ✔ A/B y A/D | · | · | ✔ | ✔ |
| W2 | ✔ | ✔ | ✔ A/B | ✔ | · | · | · |
| W3 | ✔ | ✔ | ✔ A/B | ✔ | ✔ | ✔ | ✔ |
| W4 | ✔ | ✔ | prioridad 3 | ✔ | · | · | · |
| W5 | ✔ | ✔ | ✔ A/B | · | · | ✔ | · |
| W6, W7 | ✔ | · | · | W7 | ✔ | ✔ | · |
| L1 | ✔ | ✔ | prioridad 3 | ✔ | · | ✔ | · |
| L2, L3 | ✔ | · | · | · | L2 | ✔ | · |
| M1 | ✔ | ✔ | ✔ A/B | ✔ si A lo soporta | · | ✔ | ✔ |
| M2, M3 | ✔ | · | · | · | M2 | ✔ | · |

Pruebas independientes del modo: AUD (7.7), OSD y D (7.8), HOT (7.9), EST (7.10) y el registro de brillo BRI (7.4), que se lleva durante toda la campaña.

### 6.3 Sesiones orientativas

Las duraciones son estimaciones, no medidas. Una etapa de latencia (12 clips más la lectura de 60 tomas) puede llevar entre 1 y 1,5 h.

| Sesión | Contenido |
|---|---|
| 1 | PRE-01 a PRE-07 y bloque 0 |
| 2 | W1 completo: FRM, CHR, IMG, LAT A/B con sus ampliaciones y LAT A/D |
| 3 | W2 y W3: VRR, HDR y LAT |
| 4 | W4, W5 y CachyOS (L1 a L3) |
| 5 | Mac (M1 a M3) |
| 6 | AUD, HOT, EST (incluye 2 h seguidas), C y D pendientes, y FIN-01 |

## 7. Procedimientos

### 7.1 Latencia (LAT)

#### 7.1.1 Principio

La TV y el segundo monitor muestran **el mismo destello a la vez**. Con los dos en el mismo encuadre, se mide en cada toma el desfase entre la TV y la referencia, en fotogramas de cámara. No se mide la latencia absoluta de la TV: se compara ese desfase en A y en B. Todo lo que es igual en A y en B se cancela: la latencia del monitor de referencia, la posición del parche, el rolling shutter y el ordenador. Lo que queda es lo que la app añade o quita.

IDs: `LAT-<modo>` compara A con B; `LAT-<modo>-D` compara A con D2; `LAT-<modo>-C` compara A con C (opcional, prioridad 3).

#### 7.1.2 Qué puede y qué no puede resolver una cámara a 240 fps

**Puede:**

- Detectar con alta probabilidad una penalización de un fotograma a 165 Hz (6,06 ms) promediando muchas tomas, siempre que la fase entre el destello y la cámara cambie de una toma a otra. La página de estímulos introduce un retardo aleatorio de hasta 400 ms por ese motivo. En la simulación del apéndice B, la regla la detecta en el 93 % de los casos con una referencia a 60 Hz y en el 99,8 % o más con 100 Hz o más.
- Detectar penalizaciones de dos o más fotogramas con pocas rondas.

**No puede:**

- Medir una toma individual con precisión mejor que ±4,17 ms. Cada instante de encendido cae en algún punto dentro de un fotograma de cámara, y la diferencia entre dos pantallas acumula ese error dos veces.
- Certificar el objetivo de diferencia mediana ≤ 1 ms ni el de p95 ≤ 2 ms de product.md. Ningún resultado de este protocolo puede afirmar "paridad de latencia".
- Distinguir de forma fiable una penalización de 0 ms de una de unos 1,5 ms (un cuarto de fotograma). En la simulación, una penalización de ese tamaño se declara PASA entre un 46 y un 79 % de las veces, según el Hz de la referencia.
- Medir la latencia absoluta de entrada ni el tiempo de respuesta de los píxeles.

**Incertidumbres que el protocolo controla:**

| Fuente | Efecto | Cómo se controla |
|---|---|---|
| Barrido de las pantallas | Cada pantalla dibuja de arriba abajo durante aproximadamente un refresco: hasta unos 6 ms la TV a 165 Hz y hasta 16,7 ms una referencia a 60 Hz. El parche se enciende antes o después según su altura | Parche fijo, en la misma posición relativa en ambas pantallas y sin moverse entre A y B: el retardo es constante y se cancela |
| Rolling shutter del iPhone | El sensor se lee línea a línea; su tiempo de lectura a 240 fps no está publicado (no verificado). Dos parches a distinta altura de la imagen se captan en instantes distintos, y un parche puede salir medio encendido | Cámara fija (el desfase es constante y se cancela), parches a la misma altura en la imagen y criterio de lectura fijo (7.1.5) |
| Refresco del segundo monitor | La referencia espera hasta su siguiente refresco: entre 0 y 16,7 ms a 60 Hz y entre 0 y 6,9 ms a 144 Hz. No sesga A frente a B, pero añade ruido: en la simulación, con 60 Hz hacen falta de media unas 54 tomas por condición, frente a unas 36 con 144 Hz | Usar su Hz máximo y anotarlo. La regla amplía rondas cuando no hay decisión |
| Fase repetida con referencias de 60 o 120 Hz | 240 es múltiplo de 60 y de 120: dentro de un mismo clip, los refrescos de la referencia caen siempre en la misma fase de la cámara y su error de cuantización apenas cambia entre tomas. En la simulación, su efecto fue pequeño | El cálculo usa como unidad la **media de cada ronda**, no la toma, y exige al menos 6 rondas por condición |
| Resincronización tras cada cambio de entrada | La TV podría quedar con otra fase interna tras cada cambio (`hipótesis`) | Rondas alternas: cada ronda empieza tras un cambio, y la variación entre rondas entra en el cálculo |
| Sesgo del lector | Saber si un clip es A o B puede influir al elegir el fotograma | Lectura ciega (7.1.5) |

#### 7.1.3 Preparación de cada modo

1. Monta según 3.2 y 3.3, con el segundo monitor conectado y el escritorio extendido.
2. Abre `estimulos.html#lat` en **dos ventanas** del mismo navegador: una en la TV y otra en la referencia. Pon ambas a pantalla completa con doble clic (o F11). Se ve un cuadrado oscuro con un borde gris en el centro de cada pantalla.
3. Comprueba a simple vista que los dos cuadrados destellan a la vez, aproximadamente una vez por segundo. El esquema de destellos se calcula a partir del reloj del sistema, así que dos ventanas del mismo ordenador destellan juntas sin comunicarse.
4. Aparta el ratón de los cuadrados. Desactiva las notificaciones del SO.
5. Con la TV en A, anota en hardware-validation.md el modo que indican el SO y el Game Bar, y el Hz de la referencia. En los modos con VRR on, comprueba en el Game Bar que, con la página abierta, la TV se mantiene en su Hz máximo. Si no, anótalo: la simulación del apéndice B supone un refresco fijo.

#### 7.1.4 Grabación: rondas alternas

Cada ronda es un clip de 8 a 10 s con al menos 5 destellos completos. La primera etapa son 6 rondas de cada condición: 30 tomas por condición.

1. **A1.** La TV en la entrada HDMI nativa. Espera 10 s con la imagen estable. Graba de 8 a 10 s en cámara lenta y para.
2. **B1.** Pasa a la app con el OSD oculto. Espera 10 s. En la primera ronda B, comprueba con el Game Bar (si se puede abrir dentro de la app) que el modo no ha cambiado y ciérralo antes de grabar. Graba de 8 a 10 s.
3. Vuelve a A con el método habitual (salir de la app o elegir la fuente). Anota el método la primera vez.
4. Repite hasta completar A1 B1 A2 B2 … A6 B6.
5. Lleva el registro de rondas en hardware-validation.md: orden, condición, hora e incidencias. **No borres ningún clip**, aunque salga mal: márcalo como descartado. Si no, el orden de los archivos deja de coincidir con el registro.
6. Si la regla pide ampliar, graba 6 rondas más de cada condición empezando por B (B7 A7 … B12 A12) y, si hace falta, otras 6 empezando por A (A13 B13 … A18 B18).

Para LAT-…-D, cada ronda D empieza abriendo el OSD, cambiando a la otra entrada, volviendo a la del ordenador probado y cerrando el OSD. Espera 10 s y graba. Para LAT-…-C, graba con el OSD visible y comprueba antes que no tapa los cuadrados.

#### 7.1.5 Lectura ciega

1. Pasa los clips al Mac como originales sin modificar a una carpeta dentro de `evidence/`.
2. **Antes de verlos,** renómbralos con un código aleatorio y guarda la correspondencia en un archivo que no abrirás hasta terminar. Por ejemplo, en Terminal, dentro de la carpeta:

   ```sh
   for f in *.MOV; do c=$(openssl rand -hex 3); echo "$c,$f" >> ../mapa-no-abrir.csv; mv "$f" "$c.MOV"; done
   ```

   Ordenados por nombre, los clips quedan en orden aleatorio y no se sabe cuál es A o B.
3. Abre cada clip en QuickTime Player y páusalo. Las flechas izquierda y derecha avanzan un fotograma (comprobar).
4. **Criterio de "encendido"** (el mismo para las dos pantallas en toda la campaña): el primer fotograma en el que el cuadrado está claramente encendido, al menos la mitad de brillante que cuando está fijo en blanco. Si dudas entre dos fotogramas, elige el posterior.
5. Para cada destello, empezando por el primero completo:
   1. Busca el fotograma de encendido de la referencia.
   2. Cuenta con las flechas cuántos fotogramas hay hasta el encendido de la TV. Ese número es **n**: positivo si la TV se enciende después y negativo si antes.
   3. Anota n en la hoja del código del clip.
6. Usa los 5 primeros destellos válidos de cada clip. Un destello solo se descarta por causa visible, anotándola: el clip empieza a mitad del destello, el cuadrado está tapado, aparece una notificación o el Game Bar, o la imagen sale movida. **Nunca se descarta por su valor.** Si un n se aleja 3 o más fotogramas de lo habitual en su clip, vuelve a leerlo antes de aceptarlo.
7. Una ronda necesita al menos 4 destellos válidos. Si no los tiene, repite la ronda.
8. Cuando hayas leído todo, abre la correspondencia y asigna cada código a su ronda y condición.

#### 7.1.6 Cálculo

Con una hoja de cálculo. Los nombres de función son los de Excel en español y pueden variar en otras hojas.

1. Para cada toma, Δ = n × 4,167 ms.
2. Para cada ronda, su media: `=PROMEDIO(Δ de la ronda)`.
3. Para cada condición (A y B):
   - k = número de rondas;
   - m = media de las medias de ronda;
   - s = desviación típica muestral de las medias de ronda, con `=DESVEST.M(…)`.
4. D = m_B − m_A.
5. ET = `RAIZ(s_A^2/k + s_B^2/k)`.
6. Factor t según k: **6 → 2,23; 12 → 2,07; 18 → 2,03.**
7. Límite inferior I = D − t × ET. Límite superior S = D + t × ET.

#### 7.1.7 Regla de decisión

Umbral: **3,03 ms**, medio fotograma a 165 Hz, a mitad de camino entre "sin penalización" y "un fotograma de penalización" (6,06 ms). Se usa el mismo umbral en todos los modos.

| Condición | Resultado |
|---|---|
| S < 3,03 ms | **No se detecta penalización de un fotograma.** PASA. Si además I > 0, anota "aumento pequeño detectado, menor de medio fotograma", con D, I y S |
| I > 3,03 ms | **Penalización detectada.** FALLA |
| Otro caso, con k < 18 | Amplía 6 rondas por condición (7.1.4, paso 6) y recalcula con todas las rondas |
| Otro caso, con k = 18 | **NO CONCLUYENTE** (90 tomas por condición sin decisión) |
| S < 0 (B claramente más rápido que A) | No es un éxito. Revisa que A estaba en Modo Juego y con los mismos ajustes, y repite el modo |

Comprobaciones de calidad:

- Si las medias de ronda de A varían más de 6 ms entre sí, la TV podría resincronizar con fases distintas. Anótalo: la regla sigue siendo válida, pero necesitará más rondas.
- Publica siempre D con su intervalo [I, S], el número de rondas y el Hz de la referencia. La etiqueta es "provisional, medida a 240 fps".

#### 7.1.8 Mediana y p95

Por cada condición, anota también la mediana y el p95 de todos los Δ: `=MEDIANA(…)` y `=PERCENTIL.INC(…;0,95)`. Anota además sus diferencias B − A. Son descriptivos, no deciden:

- Están cuantizados en saltos de 4,17 ms, así que la mediana de B − A sale casi siempre 0 o ±4,17 ms.
- Con 30 tomas, el p95 es prácticamente el segundo valor más alto y varía mucho entre repeticiones.
- Δ incluye la latencia del monitor de referencia. No es la latencia de la TV.

Si el p95 de B supera al de A en 2 o más fotogramas de cámara (≥ 8,3 ms) y la regla da PASA, anótalo como "cola anómala" e indica si se concentra en alguna ronda.

### 7.2 Resolución, refresco efectivo y fotogramas omitidos (FRM)

**FRM-01: señal según el ordenador.** En A y en B, anota lo que indican los ajustes del SO (en Windows, Configuración > Pantalla > Pantalla avanzada) y de la GPU (formato de píxel, profundidad de color y FreeSync en AMD Software). Criterio: el ordenador sigue en el mismo modo al pasar a B. Si el ordenador baja de modo al pasar a B, es un FALLA, porque la TV ha cambiado lo que anuncia.

**FRM-02: señal según la TV.** Abre el Game Bar en A y en B. En los mandos Samsung suele abrirse manteniendo pulsado el botón de reproducción con el Modo Juego activo, según la guía de Samsung enlazada en product.md (no verificado en la QN90F ni dentro de la app). Anota la resolución, los Hz, el VRR, el HDR y el Modo Juego. Si el Game Bar no abre en B, anota "no disponible en B": es un dato, no un fallo por sí solo. Anota también lo que informe el OSD de diagnóstico de la app. Criterio: B igual que A en todo lo que se pueda leer. Un Modo Juego no disponible en B es un hallazgo importante: avisa al orquestador aunque el resto pase.

**FRM-03: fotogramas omitidos con la cámara a 240 fps.** Es la única prueba de este protocolo que observa el refresco efectivo del panel.

1. Abre `estimulos.html#frames` a pantalla completa solo en la TV, con el segundo monitor desconectado. Se ven 10 celdas en fila: en cada refresco del ordenador se enciende la siguiente.
2. Comprueba la cifra "rAF (PC)" de la esquina: debe ser cercana al Hz del modo. Mide el ordenador, no el panel. Si es menor, cierra programas y repite: así no se confunde un fallo del PC con uno de la TV.
3. Graba 3 s en cámara lenta solo de la TV, primero en A y luego en B.
4. En cada clip, revisa fotograma a fotograma **3 ventanas de 120 fotogramas** (unos 0,5 s cada una).
5. Cuenta los **saltos**: la celda encendida pasa de una posición a la de dos más allá y la intermedia no aparece encendida, ni siquiera débil, en ningún fotograma.
6. Cuenta también, como dato informativo, los **duplicados**: la misma celda es la más brillante durante más fotogramas de lo normal (ver la tabla).

| Hz del modo | Fotogramas de cámara por refresco | Normal | Duplicado |
|---|---|---|---|
| 165 | 1,45 | La celda avanza 0 o 1 posición por fotograma de cámara | Misma celda en 3 o más fotogramas |
| 144 | 1,67 | Igual | 3 o más |
| 120 | 2 | Igual | 4 o más |
| 60 | 4 | Igual | 6 o más |

**Criterio**, con saltos contados en A y en B:

1. Con 3 ventanas por condición: si B − A ≤ 1, PASA; si B − A ≥ 5, FALLA. Si queda en medio, revisa 3 ventanas más en ambos clips.
2. Con 6 ventanas por condición: si B − A ≤ 2, PASA; si B − A ≥ 3, FALLA.

Si la TV mostrara 165 Hz a un ritmo interno menor, por ejemplo 144 Hz, perdería unos 21 fotogramas por segundo: decenas de saltos en 3 ventanas. Un salto suelto en A y en B suele venir del ordenador.

**Interpretación y límites:**

- Un salto (celda que nunca se enciende) indica un fotograma que no llegó al panel. Si el ordenador se retrasa, la celda anterior se ve más tiempo, pero no falta ninguna. Por eso un duplicado sin salto apunta al ordenador o a una repetición, y un salto apunta a la TV o a la cadena HDMI.
- A 165 Hz cada refresco dura 6,06 ms y la cámara toma un fotograma cada 4,17 ms, así que todo refresco aparece al menos en parte en algún fotograma. Por la respuesta de los píxeles puede verse tenue: tenue cuenta como encendida.
- La prueba no mide la latencia ni la cadencia fina, no ve frecuencias internas por encima de unos 240 Hz y no sirve con fps variables (para eso está VRR).
- Desactiva Game Motion Plus o cualquier interpolación, o anota que está activa: crea fotogramas que no envió el ordenador.

**Alternativa con exposición larga (opcional):** la prueba TestUFO Frame Skipping (sección 10) se fotografía con una exposición de 1/10 s o más, y un hueco en la secuencia indica un fotograma omitido. La cámara del iPhone no permite fijar esa exposición: haría falta una app con obturación manual (no verificada). El efecto "Exposición larga" de las Live Photos mezcla fotogramas y no equivale. Otra opción es generar una exposición larga sintética a partir del clip de 240 fps, promediando 16 fotogramas con el filtro `tmix` de ffmpeg (no instalado ni probado en esta tarea). Con 16 fotogramas deberían verse las 10 celdas encendidas, con brillo desigual; una celda negra sería un salto.

### 7.3 VRR

Herramienta: VRRTest (sección 10), en su escena por defecto de barras, a pantalla completa y con V-Sync desactivado en la propia herramienta.

| ID | Paso | Criterio de paso |
|---|---|---|
| VRR-01 | En A, con VRR activo en la TV y FreeSync en la GPU, fija 60, 100 y 140 fps y luego fps fluctuantes entre 60 y 150. Observa el tearing (líneas de corte horizontales en las barras), los tirones y los Hz del Game Bar. Repite en B | B se comporta como A: sin tearing dentro del rango VRR y con el Game Bar siguiendo los fps (si se puede abrir) |
| VRR-02 | Repite VRR-01 en D1 y D2 | Igual que A |
| VRR-03 | Opcional: graba 3 s a 240 fps en B a 100 fps para documentar el tearing | Evidencia de apoyo |

Si en B aparece tearing con V-Sync desactivado y no aparece en A, el VRR no está actuando en B: es un FALLA. Si las diferencias son solo subjetivas y no hay Game Bar en B, el resultado es NO CONCLUYENTE. Los límites del rango VRR (mínimo, máximo y LFC) dependen de la TV y de la GPU: anótalos si el SO o la GPU los muestran.

### 7.4 HDR, SDR y registro de brillo (BRI)

| ID | Paso | Criterio de paso |
|---|---|---|
| HDR-01 | Con HDR activo en el SO (Windows: Configuración > Pantalla > Usar HDR; en macOS y KDE, su ajuste equivalente), comprueba en A y en B que la TV indica HDR (aviso o Game Bar) | Disponible en B en todos los modos en que lo está en A |
| HDR-02 | Estando en B, desactiva y vuelve a activar HDR desde el SO | La TV sigue el cambio igual que en A |
| HDR-03 | Muestra el mismo contenido HDR en A y en B. Puede ser la app Calibración HDR de Windows (no verificada): anota el valor en que desaparece cada patrón y **sal sin guardar** (si no permite salir sin guardar, no la uses). O un vídeo o imagen HDR local, pausado en el mismo fotograma y fotografiado con el mismo encuadre | Los mismos valores de recorte, con una diferencia máxima de un paso, y sin bandas, negros aplastados ni blancos quemados que no estén en A |

**Registro de brillo (BRI), durante toda la campaña.** El propietario ha visto cambios bruscos de brillo en A, al alternar entre escritorio y ventanas, en Windows y en macOS. Alternar HDR y SDR lo ha corregido. Se registra como **línea base**, sin atribuir causa:

1. Cada vez que ocurra, en A o en B, anota en la tabla BRI la fecha y hora, el equipo y SO, el estado HDR, la condición, qué había en pantalla, cuánto duró y qué lo corrigió.
2. Una vez por equipo, con HDR activo, observa 10 minutos en A alternando cada 30 s entre el escritorio vacío y una ventana blanca maximizada. Después repite 10 minutos en B.
3. Criterio: no decide el gate. Si aparece en B más que en A, es una desviación para el orquestador. Si no aparece en B, **no** se concluye que la app lo corrige: el fallo es intermitente.

### 7.5 Crominancia 4:4:4 y escalado 1:1 (CHR)

Antes de empezar, pon la escala del SO al 100 % (anótalo y restáuralo al final) o comprueba que la página no muestra el aviso rojo de `devicePixelRatio`.

| ID | Paso | Criterio de paso |
|---|---|---|
| CHR-01 | Abre TestUFO Chroma (sección 10) o el patrón de RTINGS a tamaño real y compara A y B a unos 30 cm. Haz una foto del mismo detalle en A y en B, con el mismo encuadre y zoom 3x | El texto rojo, azul y morado sobre fondo de color es igual de nítido en B que en A |
| CHR-02 | Abre `estimulos.html#pix` a pantalla completa. Mira las rayas de 1 px, el damero, las rayas rojo-azul y el texto de color | En B se ven líneas limpias como en A: sin moiré, sin gris uniforme y sin colores mezclados |
| CHR-03 | En el mismo patrón, comprueba el marco blanco de 1 px del borde de la pantalla | Se ven los 4 bordes completos en A y en B: sin recorte (overscan) ni marco negro |
| CHR-04 | Anota el formato de color y la profundidad de bits que indica el SO o la GPU en el modo (por ejemplo, RGB 4:4:4 a 8 o 10 bits) | Dato de señal. Si A no es 4:4:4 en ese modo por ancho de banda, el criterio es que B sea igual que A |

### 7.6 Imagen: gradientes, negros y rango (IMG)

Con `estimulos.html#pix` a pantalla completa, en A y en B:

| ID | Paso | Criterio de paso |
|---|---|---|
| IMG-01 | Observa los degradados gris y RGB | B no muestra más bandas ni saltos que A |
| IMG-02 | En la fila de cuadros casi negros (valores 0 a 24), anota el primero que distingues del negro. En la de casi blancos (231 a 255), el último que distingues del blanco | Igual que A, con una diferencia máxima de un cuadro |
| IMG-03 | Compara a la vez el nivel de negro y de blanco general | Sin negros grisáceos ni negros aplastados que no estén en A: el rango RGB completo o limitado no cambia |

### 7.7 Audio (AUD)

| ID | Paso | Criterio de paso |
|---|---|---|
| AUD-01 | Reproduce audio en el ordenador estando en B. Prueba el volumen y el silencio con el mando de la TV | Se oye por la salida habitual, y el volumen y el silencio funcionan como en A |
| AUD-02 | Desde la app, cambia de entrada y vuelve | El audio sigue a la entrada elegida. Anota cuánto tarda |
| AUD-03 | Reproduce 10 minutos de audio continuo en B | Sin cortes que no se recuperen solos |
| AUD-04 | Abre `estimulos.html#av` (haz un clic para activar el sonido). Compara en A y en B si el pitido coincide con el destello | Sin desincronización perceptible que no esté en A. Es una observación subjetiva: no mide milisegundos |

### 7.8 OSD visible (C) y estados D

| ID | Paso | Criterio de paso |
|---|---|---|
| OSD-01 | Con el OSD visible (C): comprueba FRM-02 (si el Game Bar convive con el OSD), FRM-03 con 3 ventanas (con las celdas sin tapar) y CHR-02 en la zona sin tapar | Anota cualquier cambio de modo mientras el OSD está visible. Un cambio momentáneo se documenta; uno que persiste tras cerrar el OSD es un FALLA |
| OSD-02 | D1: abre el OSD, espera 5 s, ciérralo y espera 5 s. Repite FRM-02, FRM-03 con 3 ventanas y CHR-02 | Igual que B |
| OSD-03 | D2: cambia desde la app a la otra entrada y vuelve. Cierra el OSD y espera 10 s. Repite FRM-02, FRM-03 con 3 ventanas, CHR-02 y HDR-01 (si el modo es HDR) | Igual que B |
| OSD-04 | LAT-W1-D (sección 7.1) | Regla 7.1.7 |

Si la versión de la app no tiene OSD, C y D1 quedan como NO EJECUTADA y se anota.

### 7.9 Señal y hotplug (HOT)

En todas: cronometra con el móvil el tiempo hasta recuperar la imagen y comprueba después FRM-02. Volver con un modo peor (por ejemplo, 60 Hz o sin HDR) también es un fallo.

| ID | Paso | Criterio de paso |
|---|---|---|
| HOT-01 | Estando en B con el PC, suspende el PC y despiértalo | Vuelve la imagen sola, o la app muestra un estado claro y se recupera con una acción del OSD. Sin cuelgues, y el mando responde |
| HOT-02 | Lo mismo con el Mac | Igual |
| HOT-03 | Estando en B, desconecta el HDMI del PC 10 s y vuelve a conectarlo | Igual |
| HOT-04 | Estando en B, reinicia el PC | Igual |
| HOT-05 | Estando en B, elige una entrada sin señal (ordenador apagado) | Negro o aviso de "sin señal", nunca un error confuso. Se puede volver a otra entrada y a la TV nativa |
| HOT-06 | Anota si Anynet+ (HDMI-CEC) cambia la entrada o saca de la app por su cuenta | Dato. Si interfiere, anótalo como desviación |

### 7.10 Estabilidad (EST)

| ID | Paso | Criterio de paso |
|---|---|---|
| EST-01 | 30 cambios de entrada desde la app (PC → Mac cuenta como uno). Anota los fallos y el tiempo aproximado de cada cambio | 30 de 30 con imagen, sin cuelgues ni reinicios de la app |
| EST-02 | 10 ciclos de suspensión y reanudación de los ordenadores con la app en primer plano: al menos 5 del PC y el resto del Mac | 10 de 10 recuperados según HOT-01 |
| EST-03 | Sesión de 2 h seguidas en B con uso normal, que incluya vídeo. Comprueba FRM-02 al principio, a la hora y al final, y anota si el OSD responde igual de rápido al final | Sin cuelgues, sin pérdida de vídeo que no se recupere sola, mismo modo al final y sin lentitud evidente que vaya a más |

## 8. Cierre (FIN)

| ID | Paso |
|---|---|
| FIN-01 | Restaura todos los ajustes de la TV a los valores de PRE-01 y marca cada uno como restaurado en hardware-validation.md |
| FIN-02 | Restaura los ajustes del SO y de la GPU que hayas cambiado (escala, HDR, refresco, monitor de referencia) |
| FIN-03 | Comprueba que la evidencia en bruto está en `evidence/` y que hardware-validation.md no contiene números de serie, DUID, IP, nombres de red ni datos personales |

## 9. De resultados a decisión (ADR 0001)

| Resultado | Cuándo |
|---|---|
| **GO provisional** | En W1, W2 y W3 y en los demás modos relevantes (PRE-04), todos con PASA: FRM-01 a FRM-03, VRR-01, HDR-01 a HDR-03, CHR-01 a CHR-04, LAT-<modo> y LAT-W1-D. Además, el cambio de entrada funciona (EST-01 y HOT-05). La latencia se publica como "provisional, medida a 240 fps", con D, [I, S] y el Hz de la referencia, sin afirmar paridad |
| **CONDICIONAL** | Ningún FALLA confirmado, pero alguna de esas pruebas queda NO CONCLUYENTE o NO EJECUTADA en un modo relevante. Por ejemplo: latencia sin decisión tras 18 rondas, o VRR sin Game Bar en B y con diferencias solo subjetivas. Solo se permiten experimentos |
| **NO-GO** | En un modo relevante, B pierde algo que A tiene y el fallo está confirmado: 4K165, VRR, HDR, 4:4:4 o 1:1. También si FRM-03 detecta saltos, si el ordenador baja de modo al pasar a B (FRM-01) o si LAT da FALLA (penalización detectada). Se prueba el selector que delega en `org.tizen.tv-viewer` |

Propuestas para lo que el ADR no menciona expresamente (decide el orquestador en P0-06):

- Que B no tenga audio de forma persistente es una pérdida de prestación y se trata como NO-GO.
- Si el Game Bar indica que el Modo Juego no está activo en B, se comunica al orquestador. Su efecto lo deciden LAT, VRR y FRM.
- Los fallos de HOT, EST u OSD atribuibles al código de la app no cambian el veredicto de la ruta TVWindow, pero se listan como problemas conocidos antes de P1.
- IMG y AUD-04 con diferencias solo subjetivas cuentan como NO CONCLUYENTE.
- BRI nunca decide el gate.
- Un FALLA en un modo que el propietario no usa (PRE-04) se documenta como limitación y no bloquea por sí solo.

## 10. Herramientas y webs

| Herramienta | Uso | Verificación |
|---|---|---|
| Página local de estímulos (apéndice A) | LAT, FRM, CHR, IMG, AUD-04 | Escrita para este protocolo. Comprobada solo en Chrome de escritorio en macOS, sin pantalla completa real y con escala 1: los patrones de 1 px y el marco salen exactos. **No probada en Windows, en CachyOS ni en el montaje real** |
| TestUFO Frame Skipping, <https://www.testufo.com/frameskipping> | Alternativa a FRM-03 con exposición larga | Página consultada el 15-12-2026. No probada con este equipo |
| TestUFO Chroma, <https://testufo.com/chroma> | CHR-01 | Página consultada el 15-12-2026. No probada con este equipo |
| Patrón de crominancia de RTINGS, <https://www.rtings.com/tv/learn/chroma-subsampling> | CHR-01 | **No verificado:** no se pudo leer el patrón desde la página |
| VRRTest, <https://github.com/Nixola/VRRTest> | VRR-01 | README consultado el 15-12-2026: binarios para Windows y Linux, y otros SO con el runtime LÖVE. No probado. En el Mac no está verificado |
| Lagom LCD test, <http://www.lagom.nl/lcd-test/> | Alternativa a IMG | **No verificado:** la web no respondió al consultarla |
| Calibración HDR de Windows (Microsoft Store) | HDR-03 | **No verificada** en esta tarea |
| Game Bar de Samsung | FRM-02, VRR, HDR | Documentado por Samsung (enlace en product.md). No verificado en la QN90F ni dentro de la app |
| QuickTime Player y Fotos en el Mac | Lectura fotograma a fotograma y exportación del original | **No verificado** con clips de 240 fps del iPhone 14 Pro |
| ffmpeg (opcional) | Exposición larga sintética para FRM-03 | **No probado** en esta tarea |

## Apéndice A. Página local de estímulos

Copia el bloque en un archivo `estimulos.html` y ábrelo con el navegador. No usa red ni archivos externos. Modos, según lo que sigue a `#` en la dirección:

| Dirección | Contenido |
|---|---|
| `estimulos.html#lat` | Cuadrado central que destella en blanco unos 200 ms cada segundo, con un inicio aleatorio de hasta 400 ms. Todas las ventanas del mismo ordenador destellan a la vez |
| `estimulos.html#frames` | 10 celdas; en cada refresco del ordenador se enciende la siguiente |
| `estimulos.html#pix` | Rayas y damero de 1 px, rayas rojo-azul, texto de color, cuadros casi negros (0 a 24) y casi blancos (231 a 255), degradados y marco de 1 px |
| `estimulos.html#av` | Como `#lat`, más un pitido de 50 ms en cada destello. Requiere un clic |

Doble clic: pantalla completa. La cifra "rAF (PC)" mide el ordenador, no el panel. Un bloque de 4×4 px en la esquina inferior derecha cambia en cada refresco. Así el navegador envía un fotograma nuevo cada vez y, con VRR, la TV debería mantenerse en su Hz máximo durante la prueba de latencia (`hipótesis`: compruébalo en el Game Bar).

```html
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>P0-04 estimulos</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; cursor: none; }
  .view { display: none; }
  #patch { position: fixed; top: 40vh; left: calc(50vw - 10vh); width: 20vh; height: 20vh;
           background: #000; outline: 2px solid #333; }
  #cells { position: fixed; top: 40vh; left: 5vw; width: 90vw; height: 20vh; gap: 1vw; display: flex; }
  #cells div { flex: 1; background: #1a1a1a; }
  #cells div.on { background: #fff; }
  #beat { position: fixed; right: 0; bottom: 0; width: 4px; height: 4px; }
  #info { position: fixed; left: 8px; bottom: 8px; color: #777; font: 14px monospace; }
  #pix { position: fixed; inset: 0; border: 1px solid #fff; box-sizing: border-box;
         grid-template-columns: repeat(4, 1fr); grid-auto-rows: 1fr; gap: 8px; padding: 8px; }
  #pix > div { min-height: 0; color: #aaa; font: 12px monospace; }
  .vl { background: repeating-linear-gradient(90deg, #fff 0 1px, #000 1px 2px); }
  .hl { background: repeating-linear-gradient(0deg, #fff 0 1px, #000 1px 2px); }
  .ck { background: repeating-conic-gradient(#fff 0 25%, #000 0 50%) 0 0 / 2px 2px; }
  .rb { background: repeating-linear-gradient(90deg, #f00 0 1px, #00f 1px 2px); }
  .gg { grid-column: span 4; background: linear-gradient(90deg, #000, #fff); }
  .gr { grid-column: span 4; background: linear-gradient(90deg, #000, #f00 33%, #000 34%, #0f0 66%, #000 67%, #00f); }
  .steps { grid-column: span 2; display: flex; }
  .steps span { flex: 1; }
  .txt span { display: inline-block; padding: 2px 4px; font: 14px sans-serif; }
  #warn { position: fixed; top: 8px; left: 8px; color: #f33; font: 20px monospace; }
</style>
</head>
<body>
<div id="lat" class="view"><div id="patch"></div></div>
<div id="frames" class="view"><div id="cells"></div></div>
<div id="pix" class="view">
  <div class="vl"></div><div class="hl"></div><div class="ck"></div><div class="rb"></div>
  <div class="txt" id="txt"></div><div class="steps" id="lo"></div><div></div>
  <div class="steps" id="hi"></div><div></div><div></div>
  <div class="gg"></div><div class="gr"></div>
</div>
<div id="beat"></div>
<div id="info"></div>
<div id="warn"></div>
<script>
'use strict';
// Modes, chosen with the URL hash: #lat (default), #frames, #pix, #av.
// Everything is local: no network, no external files.
const mode = location.hash.slice(1) || 'lat';
const $ = (id) => document.getElementById(id);
const PERIOD = 1000, JITTER = 400, ON_MS = 200;

// Integer mixer so every window derives the same pseudo-random schedule
// from the shared system clock, without talking to each other.
function mix(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}
// True while the patch must be white: one flash per second, start
// jittered by up to 400 ms so it never locks to a display or camera rate.
function flashOn(t) {
  const slot = Math.floor(t / PERIOD);
  const x = t - slot * PERIOD;
  const start = mix(slot) % JITTER;
  return x >= start && x < start + ON_MS;
}

let frame = 0, last = performance.now(), count = 0, state = false, audio = null;
const cells = [];

function beep() {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = 1000;
  g.gain.value = 0.2;
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.05);
}

function tick(now) {
  // A changing 4x4 px corner forces a new frame every refresh, so with VRR
  // the display keeps running at the full rate.
  $('beat').style.background = (frame & 1) ? '#111' : '#000';
  frame++;
  count++;
  if (now - last >= 1000) {
    // Measured on the computer: it is not the panel refresh rate.
    $('info').textContent = 'rAF (PC): ' + (count * 1000 / (now - last)).toFixed(1) + ' fps';
    last = now;
    count = 0;
  }
  if (mode === 'lat' || mode === 'av') {
    const on = flashOn(Date.now());
    if (on !== state) {
      state = on;
      $('patch').style.background = on ? '#fff' : '#000';
      if (on && mode === 'av') beep();
    }
  } else if (mode === 'frames') {
    cells[(frame - 1) % 10].className = '';
    cells[frame % 10].className = 'on';
  }
  requestAnimationFrame(tick);
}

function setup() {
  const view = mode === 'av' ? 'lat' : mode;
  const el = $(view);
  if (!el) { $('warn').textContent = 'Modo desconocido: ' + mode; return; }
  el.style.display = view === 'pix' ? 'grid' : 'block';
  if (view === 'frames') {
    for (let i = 0; i < 10; i++) cells.push($('cells').appendChild(document.createElement('div')));
  }
  if (view === 'pix') {
    $('info').style.display = 'none';
    $('beat').style.display = 'none';
    for (let v = 0; v <= 24; v++) {
      const s = $('lo').appendChild(document.createElement('span'));
      s.style.background = `rgb(${v},${v},${v})`;
      s.title = String(v);
    }
    for (let v = 231; v <= 255; v++) {
      const s = $('hi').appendChild(document.createElement('span'));
      s.style.background = `rgb(${v},${v},${v})`;
    }
    const pairs = [['#f00', '#00f'], ['#00f', '#f00'], ['#f0f', '#0f0'], ['#0f0', '#f0f'], ['#f00', '#000'], ['#00f', '#000']];
    for (const [fg, bg] of pairs) {
      const s = $('txt').appendChild(document.createElement('span'));
      s.textContent = 'Texto 4:4:4 ||| ';
      s.style.color = fg;
      s.style.background = bg;
    }
    if (window.devicePixelRatio !== 1) {
      $('warn').textContent = 'devicePixelRatio = ' + window.devicePixelRatio + ': los patrones de 1 px NO son 1:1';
    }
  }
  if (mode === 'av') {
    $('warn').textContent = 'Haz clic una vez para activar el sonido';
    addEventListener('click', () => {
      audio = audio || new AudioContext();
      $('warn').textContent = '';
    }, { once: true });
  }
  addEventListener('dblclick', () => document.documentElement.requestFullscreen());
  requestAnimationFrame(tick);
}
setup();
</script>
</body>
</html>
```

## Apéndice B. Comprobación de la regla de latencia por simulación

> **Esto es una simulación numérica, no una medida.** Sirve para comprobar que la regla de 7.1.7 decide bien cuando se cumplen sus supuestos. No dice nada sobre la QN90F. Los scripts se ejecutaron fuera del repositorio y no están versionados.

### Supuestos

1. La TV está a 165 Hz fijos, con VRR off. La referencia está a 60, 100, 120 o 144 Hz y no está sincronizada con la TV.
2. Cada pantalla muestra el destello en su siguiente refresco después del instante programado. Los destellos están separados entre 600 y 1400 ms, como en la página del apéndice A.
3. La cámara graba a 240 fps con una exposición de un fotograma completo. Dentro de cada clip, la cámara, la TV y la referencia mantienen su fase. Los relojes tienen errores de hasta ±0,02 %; también se probaron relojes exactos y errores de ±0,1 %.
4. El lector marca el primer fotograma con más de la mitad de la luz y se equivoca en ±1 fotograma en el 10 % de las lecturas.
5. Hay un desfase fijo de rolling shutter de 1,6 ms entre los dos parches, y una fluctuación de 0,5 ms (desviación típica) por toma en cada pantalla.
6. Cada ronda tiene 5 tomas. Las rondas se alternan, la regla se revisa con 6, 12 y 18 rondas por condición, y se usan los factores 2,23, 2,07 y 2,03.
7. La penalización solo existe en B y es constante, salvo en el caso en que afecta a la mitad de las tomas.

No se modelan la deriva lenta (temperatura, brillo), el sesgo del lector según la condición (lo cubre la lectura ciega), los fotogramas perdidos por la cámara, el VRR con fps variables, la dinámica del Local Dimming, el movimiento de la cámara entre rondas ni las diferencias de forma del encendido entre A y B.

### Resultados

Se simularon 2000 experimentos completos por casilla. El error de Monte Carlo es de unos ±1 a 2 puntos. Cada casilla da el porcentaje de veces que la regla termina en PASA, FALLA o NO CONCLUYENTE (NC), y entre paréntesis las tomas por condición que hicieron falta de media.

| Penalización real en B | Referencia a 60 Hz | Referencia a 100 Hz | Referencia a 144 Hz |
|---|---|---|---|
| Ninguna (B = A) | PASA 93,3 · FALLA 0,0 · NC 6,7 (≈ 54) | PASA 99,8 · FALLA 0,0 · NC 0,2 (≈ 41) | PASA ≥ 99,9 · FALLA 0,0 · NC 0,1 (≈ 36) |
| ¼ de fotograma (1,52 ms) | PASA 46,1 · FALLA 0,4 · NC 53,5 | PASA 70,0 · FALLA 0,0 · NC 30,1 | PASA 78,8 · FALLA 0,0 · NC 21,2 |
| ½ fotograma (3,03 ms, el umbral) | PASA 5,8 · FALLA 4,6 · NC 89,7 | PASA 5,7 · FALLA 4,6 · NC 89,7 | PASA 5,0 · FALLA 6,0 · NC 89,0 |
| 1 fotograma (6,06 ms) | FALLA 93,2 · PASA 0,0 · NC 6,8 (≈ 54) | FALLA 99,8 · PASA 0,0 · NC 0,2 (≈ 40) | FALLA 100,0 · PASA 0,0 · NC 0,0 (≈ 37) |
| 1 fotograma en la mitad de las tomas | PASA 5,8 · FALLA 6,0 · NC 88,3 | PASA 6,0 · FALLA 5,7 · NC 88,3 | PASA 5,0 · FALLA 4,5 · NC 90,6 |
| 2 fotogramas | FALLA 100 con 30 tomas | FALLA 100 con 30 tomas | FALLA 100 con 30 tomas |

Pruebas de estrés, con la referencia a 60 Hz:

| Variación del supuesto | B = A | 1 fotograma de penalización |
|---|---|---|
| La TV resincroniza con +1 fotograma en la mitad de las rondas, igual en A y en B | PASA 64,8 · FALLA 0,0 · NC 35,1 | FALLA 65,9 · PASA 0,1 · NC 34,0 |
| Lector peor: ±1 fotograma en el 25 % de las lecturas y ±3 en el 3 % | PASA 82,8 · FALLA 0,1 · NC 17,1 | FALLA 83,0 · PASA 0,0 · NC 17,0 |
| Relojes exactos: la fase de la referencia no cambia dentro del clip | PASA 93,0 · FALLA 0,0 · NC 7,0 | FALLA 92,1 · PASA 0,0 · NC 7,9 |
| Solo la primera etapa (30 tomas), sin ampliar | PASA 41,6 · FALLA 0,0 · NC 58,4 | FALLA 44,8 · PASA 0,1 · NC 55,1 |

### Lectura

- **Errores graves** (FALLA cuando B = A, o PASA con un fotograma de penalización): como máximo un 0,2 % en todos los escenarios y referencias simulados.
- **Errores en el umbral:** con una penalización real de medio fotograma, la regla se inclina hacia un lado en un 4 a 7 % de los casos por cada lado. Es lo esperable con tres revisiones del 2,5 % nominal cada una.
- **Coste de una referencia a 60 Hz:** más tomas (≈ 54 por condición de media, frente a ≈ 36 con 144 Hz) y alrededor de un 7 % de NO CONCLUYENTE cuando no hay penalización.
- **Ampliación:** sin ampliar, 30 tomas con una referencia a 60 Hz solo deciden en menos de la mitad de los casos. Por eso la regla amplía hasta 18 rondas.
- **Tamaños pequeños:** una penalización de ¼ de fotograma se declara PASA entre un 46 y un 79 % de las veces. El método no la distingue de cero, como se dice en 7.1.2.
- **Por qué la unidad es la ronda:** una variante que trata cada toma como independiente da resultados parecidos en condiciones ideales. Pero con resincronización por rondas se equivoca de lado en un 15 a 20 % de los casos en el umbral, y da FALLA con B = A en un 0,6 %. Agrupar por rondas lo evita a cambio de más NO CONCLUYENTE.
- Un primer modelo más simple, con la fase de la cámara independiente en cada toma, dio cifras equivalentes: PASA 94,1 % con B = A y FALLA 94,3 % con un fotograma, con la referencia a 60 Hz.
