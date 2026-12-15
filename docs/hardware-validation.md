# Validación en hardware (P0-05)

> **Estado: pendiente. No se ha ejecutado ninguna prueba.** Esta es la plantilla de resultados del protocolo [test-matrix.md](test-matrix.md). Cada valor se sustituye por el dato real solo después de la prueba en la TV, con su etiqueta de evidencia: `probado en hardware`, `documentado`, `hipótesis` o `no soportado`.

**Privacidad, el repositorio es público.** Aquí no se escriben números de serie, DUID, IP, nombres de red, emails ni datos personales. La evidencia en bruto (clips, fotos, hojas de cálculo) se guarda en `evidence/`, que git ignora, y aquí solo se cita por nombre de archivo.

Estados de prueba: `pendiente`, `PASA`, `FALLA`, `NO CONCLUYENTE`, `NO EJECUTADA`.

## 1. Entorno

| Campo | Valor |
|---|---|
| TV: código de modelo (sin número de serie) | pendiente |
| TV: versión de firmware | pendiente |
| Versión de Tizen (si la app la muestra) | pendiente |
| App: versión y commit | pendiente |
| Puerto HDMI de la TV usado por el PC | pendiente |
| Puerto HDMI de la TV usado por el Mac | pendiente |
| Cable del PC: tipo o certificación y longitud | pendiente |
| Cable del Mac: tipo, longitud y adaptador si lo hay | pendiente |
| PC: GPU y versión del driver en Windows | pendiente |
| PC: Windows 11, versión y compilación | pendiente |
| PC: CachyOS, kernel, Mesa, escritorio y sesión | pendiente |
| Mac: modelo, chip y versión de macOS | pendiente |
| Segundo monitor: modelo | pendiente |
| Segundo monitor: Hz máximo y Hz usado | pendiente |
| Segundo monitor: conexión y VRR (on/off) | pendiente |
| iPhone 14 Pro: versión de iOS y ajuste de cámara lenta | pendiente |
| Navegador usado para los estímulos, por SO | pendiente |
| Clips transferidos a 240 fps comprobados (PRE-06) | pendiente |
| Salida de audio usada | pendiente |
| Iluminación de la sala durante las grabaciones | pendiente |
| Fechas de las sesiones | pendiente |

## 2. Ajustes de la TV y de los equipos (PRE-01, PRE-07, FIN)

Copia el nombre exacto del menú. El valor "durante las pruebas" solo cambia si PRE-07 lo indica.

| Ajuste de la TV | Valor inicial | Durante las pruebas | Restaurado |
|---|---|---|---|
| Modo de imagen | pendiente | pendiente | pendiente |
| Modo Juego | pendiente | pendiente | pendiente |
| Modo Juego automático (ALLM) | pendiente | pendiente | pendiente |
| Game Motion Plus o interpolación | pendiente | pendiente | pendiente |
| VRR / FreeSync | pendiente | pendiente | pendiente |
| Mapeo de tonos HDR o HGiG | pendiente | pendiente | pendiente |
| Local Dimming | pendiente | pendiente | pendiente |
| Brillo | pendiente | pendiente | pendiente |
| Contraste | pendiente | pendiente | pendiente |
| Nitidez | pendiente | pendiente | pendiente |
| Color y tono | pendiente | pendiente | pendiente |
| Gamma o ST.2084 | pendiente | pendiente | pendiente |
| Nivel de negro HDMI | pendiente | pendiente | pendiente |
| Señal de entrada plus (puertos del PC y del Mac) | pendiente | pendiente | pendiente |
| Icono o tipo de dispositivo de cada entrada | pendiente | pendiente | pendiente |
| Tamaño de imagen o ajuste a pantalla | pendiente | pendiente | pendiente |
| Optimización de brillo o sensor de luz | pendiente | pendiente | pendiente |
| Ahorro de energía | pendiente | pendiente | pendiente |
| Anynet+ (HDMI-CEC) | pendiente | pendiente | pendiente |
| Salida de sonido | pendiente | pendiente | pendiente |
| Actualización automática | pendiente | pendiente | pendiente |
| Otros (añadir filas) | pendiente | pendiente | pendiente |

| Ajuste del SO o la GPU cambiado para las pruebas | Valor inicial | Durante las pruebas | Restaurado |
|---|---|---|---|
| Escala de pantalla (por SO) | pendiente | pendiente | pendiente |
| Modo de escritorio con el monitor de referencia | pendiente | pendiente | pendiente |
| Otros (añadir filas) | pendiente | pendiente | pendiente |

Evidencia (fotos de menús en `evidence/`): pendiente.

Revisión de privacidad final (FIN-03): pendiente.

## 3. Línea base de A y modos relevantes (PRE-03, PRE-04)

"A lo alcanza" se toma de los ajustes del SO y la GPU y del Game Bar, estando en A: es un dato de señal.

| Modo | Señal | A lo alcanza | Formato de color y bits (SO/GPU) | Game Bar en A | Uso diario | Evidencia |
|---|---|---|---|---|---|---|
| W1 | 4K 165 Hz SDR, VRR off | pendiente | pendiente | pendiente | pendiente (relevante siempre por el ADR) | pendiente |
| W2 | 4K 165 Hz SDR, VRR on | pendiente | pendiente | pendiente | pendiente (relevante siempre por el ADR) | pendiente |
| W3 | 4K 165 Hz HDR, VRR on | pendiente | pendiente | pendiente | pendiente (relevante siempre por el ADR) | pendiente |
| W4 | 4K 120 Hz SDR, VRR on | pendiente | pendiente | pendiente | pendiente | pendiente |
| W5 | 4K 60 Hz SDR, VRR off | pendiente | pendiente | pendiente | pendiente | pendiente |
| W6 | 4K 165 Hz HDR, VRR off | pendiente | pendiente | pendiente | pendiente | pendiente |
| W7 | 4K 120 Hz HDR, VRR on | pendiente | pendiente | pendiente | pendiente | pendiente |
| L1 | CachyOS, máximo de A, SDR | pendiente | pendiente | pendiente | pendiente | pendiente |
| L2 | CachyOS, L1 con HDR | pendiente | pendiente | pendiente | pendiente | pendiente |
| L3 | CachyOS, 4K 60 Hz SDR | pendiente | pendiente | pendiente | pendiente | pendiente |
| M1 | Mac, máximo de A, SDR | pendiente | pendiente | pendiente | pendiente | pendiente |
| M2 | Mac, M1 con HDR | pendiente | pendiente | pendiente | pendiente | pendiente |
| M3 | Mac, 4K 60 Hz SDR | pendiente | pendiente | pendiente | pendiente | pendiente |

## 4. Bloque 0: cribado

| ID | Prueba | Estado | Etiqueta | Evidencia | Notas |
|---|---|---|---|---|---|
| S-01 | Imagen en B (W1) | pendiente | pendiente | pendiente | pendiente |
| S-02 | Señal en B (W1, W2) | pendiente | pendiente | pendiente | pendiente |
| S-03 | HDR en B (W3) | pendiente | pendiente | pendiente | pendiente |
| S-04 | VRR en B (W2) | pendiente | pendiente | pendiente | pendiente |
| S-05 | 4:4:4 y 1:1 (W1) | pendiente | pendiente | pendiente | pendiente |
| S-06 | Fotogramas a 165 Hz (W1) | pendiente | pendiente | pendiente | pendiente |
| S-07 | Latencia, primera etapa (W1) | pendiente | pendiente | pendiente | pendiente |

## 5. Señal por condición (FRM-01, FRM-02)

Datos de señal: no prueban el refresco del panel. "No disponible" es un valor válido.

| Modo | Cond. | SO/GPU: resolución, Hz, formato y bits | Game Bar: resolución, Hz, VRR, HDR, Modo Juego | OSD de la app: resolución y Hz | Estado |
|---|---|---|---|---|---|
| W1 | A | pendiente | pendiente | no aplica | pendiente |
| W1 | B | pendiente | pendiente | pendiente | pendiente |
| W1 | C | pendiente | pendiente | pendiente | pendiente |
| W1 | D1 | pendiente | pendiente | pendiente | pendiente |
| W1 | D2 | pendiente | pendiente | pendiente | pendiente |
| W2 | A | pendiente | pendiente | no aplica | pendiente |
| W2 | B | pendiente | pendiente | pendiente | pendiente |
| W3 | A | pendiente | pendiente | no aplica | pendiente |
| W3 | B | pendiente | pendiente | pendiente | pendiente |
| Otros modos (añadir filas) | | pendiente | pendiente | pendiente | pendiente |

## 6. Fotogramas omitidos con cámara (FRM-03)

| ID | Modo | Cond. | rAF (PC) | Ventanas | Saltos | Duplicados | Estado | Evidencia |
|---|---|---|---|---|---|---|---|---|
| FRM-03-W1 | W1 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| FRM-03-W1 | W1 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| FRM-03-W2 | W2 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| FRM-03-W2 | W2 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| FRM-03-W3 | W3 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| FRM-03-W3 | W3 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| Otros modos y C, D1, D2 (añadir filas) | | | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |

## 7. Latencia (LAT)

### 7.1 Resumen

D, I y S en ms, según 7.1.6 y 7.1.7 del protocolo. Si el estado es PASA, la latencia se publica como "provisional, medida a 240 fps".

| ID | Comparación | Hz de la referencia | Rondas por condición (k) | D | I | S | Estado | Mediana A / B | p95 A / B | Notas |
|---|---|---|---|---|---|---|---|---|---|---|
| LAT-W1 | A / B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| LAT-W1-D | A / D2 | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| LAT-W2 | A / B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| LAT-W3 | A / B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| LAT-W5 | A / B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| LAT-M1 | A / B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| LAT-W4 | A / B (prioridad 3) | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| LAT-L1 | A / B (prioridad 3) | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| LAT-W1-C | A / C (prioridad 3) | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |

### 7.2 Hoja de rondas (copiar una por ID)

ID: pendiente. Modo confirmado en A (SO y Game Bar): pendiente. Hz de la referencia: pendiente.

n = fotogramas de cámara desde el encendido de la referencia hasta el de la TV (positivo si la TV va después). Media en ms = media de los n válidos × 4,167.

| Ronda | Cond. | Hora | Código del clip | n1 | n2 | n3 | n4 | n5 | Válidas | Media (ms) | Descartes y motivo |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 1 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 2 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 2 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 3 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 3 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 4 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 4 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 5 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 5 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 6 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 6 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| 7 a 18 (si hay ampliación; desde la 7, B va primero) | | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |

| Cálculo | A | B |
|---|---|---|
| k (rondas válidas) | pendiente | pendiente |
| m (media de las medias de ronda, ms) | pendiente | pendiente |
| s (desviación típica de las medias de ronda, ms) | pendiente | pendiente |
| Mediana de todos los Δ (ms) | pendiente | pendiente |
| p95 de todos los Δ (ms) | pendiente | pendiente |

| Resultado | Valor |
|---|---|
| D = m_B − m_A (ms) | pendiente |
| ET (ms) | pendiente |
| Factor t | pendiente |
| I = D − t × ET (ms) | pendiente |
| S = D + t × ET (ms) | pendiente |
| Estado (PASA, FALLA, ampliar o NO CONCLUYENTE) | pendiente |
| Rango de las medias de ronda de A (aviso si es mayor de 6 ms) | pendiente |
| Cola anómala de p95 | pendiente |
| Lectura ciega hecha | pendiente |

## 8. VRR

| ID | Modo | Cond. | 60 fps | 100 fps | 140 fps | Fluctuante 60–150 | Game Bar sigue los fps | Estado | Evidencia |
|---|---|---|---|---|---|---|---|---|---|
| VRR-01 | W2 | A | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| VRR-01 | W2 | B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| VRR-02 | W2 | D1 | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| VRR-02 | W2 | D2 | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| VRR-01 | W3 | A / B | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |
| Otros modos (añadir filas) | | | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |

Rango VRR informado por el SO o la GPU, si aparece: pendiente.

## 9. HDR y SDR

| ID | Modo | A | B | Estado | Evidencia |
|---|---|---|---|---|---|
| HDR-01 (disponible) | W3 | pendiente | pendiente | pendiente | pendiente |
| HDR-02 (activar y desactivar en B) | W3 | no aplica | pendiente | pendiente | pendiente |
| HDR-03 (valores de recorte o contenido HDR) | W3 | pendiente | pendiente | pendiente | pendiente |
| HDR-01 | L2 | pendiente | pendiente | pendiente | pendiente |
| HDR-01 | M2 | pendiente | pendiente | pendiente | pendiente |

## 10. Registro de brillo HDR/SDR (BRI, línea base)

Se anota cada aparición en A o en B, sin atribuir causa.

| Fecha y hora | Equipo y SO | HDR | Cond. | Qué había en pantalla | Duración | Qué lo corrigió |
|---|---|---|---|---|---|---|
| pendiente | pendiente | pendiente | pendiente | pendiente | pendiente | pendiente |

| Observación dirigida (10 min por condición) | Apariciones en A | Apariciones en B |
|---|---|---|
| PC Windows | pendiente | pendiente |
| PC CachyOS | pendiente | pendiente |
| Mac | pendiente | pendiente |

## 11. Crominancia 4:4:4 y escalado 1:1 (CHR)

| ID | Modo | A | B | Estado | Evidencia |
|---|---|---|---|---|---|
| CHR-01 (patrón de crominancia) | W1 | pendiente | pendiente | pendiente | pendiente |
| CHR-02 (patrones de 1 px) | W1 | pendiente | pendiente | pendiente | pendiente |
| CHR-03 (marco de 1 px, sin recorte) | W1 | pendiente | pendiente | pendiente | pendiente |
| CHR-04 (formato de color y bits) | W1 | pendiente | pendiente | pendiente | pendiente |
| CHR-01 a CHR-04 | W3 | pendiente | pendiente | pendiente | pendiente |
| Otros modos (añadir filas) | | pendiente | pendiente | pendiente | pendiente |

## 12. Imagen: gradientes, negros y rango (IMG)

| ID | Modo | A | B | Estado | Evidencia |
|---|---|---|---|---|---|
| IMG-01 (bandas en degradados) | W1 | pendiente | pendiente | pendiente | pendiente |
| IMG-02 (primer casi negro y último casi blanco distinguibles) | W1 | pendiente | pendiente | pendiente | pendiente |
| IMG-03 (rango y nivel de negro) | W1 | pendiente | pendiente | pendiente | pendiente |
| IMG-01 a IMG-03 | W3 | pendiente | pendiente | pendiente | pendiente |
| IMG-01 a IMG-03 | M1 | pendiente | pendiente | pendiente | pendiente |

## 13. Audio (AUD)

| ID | Prueba | Resultado | Estado |
|---|---|---|---|
| AUD-01 | Audio, volumen y silencio en B | pendiente | pendiente |
| AUD-02 | El audio sigue al cambio de entrada (tiempo) | pendiente | pendiente |
| AUD-03 | 10 min sin cortes | pendiente | pendiente |
| AUD-04 | Sincronía subjetiva de destello y pitido, A frente a B | pendiente | pendiente |

## 14. OSD visible (C) y estados D

| ID | Prueba | Resultado | Estado |
|---|---|---|---|
| OSD-01 | C: señal, fotogramas y patrones con el OSD visible | pendiente | pendiente |
| OSD-02 | D1: tras cerrar el OSD | pendiente | pendiente |
| OSD-03 | D2: tras un cambio de entrada | pendiente | pendiente |
| OSD-04 | LAT-W1-D (ver 7.1) | pendiente | pendiente |

## 15. Señal y hotplug (HOT)

| ID | Prueba | Recuperación (sola o con acción) | Tiempo (s) | Modo tras recuperar | Estado |
|---|---|---|---|---|---|
| HOT-01 | Suspender y despertar el PC en B | pendiente | pendiente | pendiente | pendiente |
| HOT-02 | Suspender y despertar el Mac en B | pendiente | pendiente | pendiente | pendiente |
| HOT-03 | Desconectar y reconectar el HDMI del PC | pendiente | pendiente | pendiente | pendiente |
| HOT-04 | Reiniciar el PC | pendiente | pendiente | pendiente | pendiente |
| HOT-05 | Elegir una entrada sin señal | pendiente | pendiente | pendiente | pendiente |
| HOT-06 | Comportamiento de Anynet+ | pendiente | no aplica | no aplica | pendiente |

## 16. Estabilidad (EST)

| ID | Prueba | Resultado | Estado |
|---|---|---|---|
| EST-01 | 30 cambios de entrada (correctos de 30, fallos y tiempos) | pendiente | pendiente |
| EST-02 | 10 ciclos de suspensión (PC y Mac; recuperados de 10) | pendiente | pendiente |
| EST-03 | Sesión de 2 h (modo al principio, a la hora y al final; respuesta del OSD) | pendiente | pendiente |

## 17. Incidencias y desviaciones

| Fecha | ID | Descripción | Afecta a | Seguimiento |
|---|---|---|---|---|
| pendiente | pendiente | pendiente | pendiente | pendiente |

## 18. Resumen para el gate (P0-06)

Según la sección 9 del protocolo y el [ADR 0001](decisions/0001-p0-scope-and-gate.md).

| Criterio del ADR | Modos | Estado | Evidencia |
|---|---|---|---|
| 4K165 se mantiene en B | W1, W2, W3 | pendiente | pendiente |
| VRR se mantiene en B | W2, W3 | pendiente | pendiente |
| HDR se mantiene en B | W3 | pendiente | pendiente |
| 4:4:4 y 1:1 se mantienen en B | W1, W3 | pendiente | pendiente |
| No se detecta penalización de un fotograma (6,06 ms) | LAT-W1, LAT-W2, LAT-W3, LAT-W1-D | pendiente | pendiente |
| El cambio de entrada funciona | EST-01, HOT-05 | pendiente | pendiente |
| Otros modos relevantes (PRE-04) | pendiente | pendiente | pendiente |

| Conclusión | Valor |
|---|---|
| Resultado propuesto (GO provisional, CONDICIONAL o NO-GO) | pendiente |
| Latencia publicable: "provisional, medida a 240 fps" (D [I, S], Hz de la referencia) | pendiente |
| Limitaciones conocidas | pendiente |
