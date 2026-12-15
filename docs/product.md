# Monitor Mode for Samsung Tizen

> Brief de producto, arquitectura y ejecución multiagente. Documento inicial v0.1 — 15 de diciembre de 2026.
> Este documento sirve como contexto de arranque para un repositorio nuevo y para todos sus agentes. No presupone que se haya ejecutado ninguna prueba física ni que exista código implementado.

## 1. Visión del producto

Transformar una Samsung Smart TV en una experiencia de monitor de ordenador mediante una aplicación instalada en la propia TV (Tizen), sin depender de un cliente instalado en el ordenador, SmartThings, servidores, capturadoras ni streaming.

La aplicación debe mostrar directamente la entrada HDMI a pantalla completa, permanecer visualmente invisible durante el uso normal y permitir cambiar de entrada con el mando de Samsung mediante un OSD minimalista. La prioridad absoluta es conservar la calidad y el rendimiento de la ruta HDMI nativa. El objetivo no es construir otro Smart Hub ni un reproductor multimedia.

### Contexto del propietario y hardware inicial

- Samsung QN90F de 43 pulgadas, Mini LED, utilizada como monitor principal de escritorio.
- Equipos de uso diario: Mac y PC con Windows 11 / CachyOS (Linux); GPU AMD Radeon RX 7900 XT en el PC.
- En el PC se ha conseguido 4K a 165 Hz con VRR; esta combinación debe formar parte de la prueba de referencia real. No se presupone que todos los equipos o puertos soporten lo mismo.
- El propietario ha observado cambios bruscos de brillo al mostrar el escritorio frente a abrir ventanas tanto en Windows como en macOS. Alternar HDR y SDR ha restaurado el funcionamiento normal. Local Dimming ya estaba en Bajo. Se sospecha de un estado incorrecto del procesamiento HDR/SDR, pero no se ha demostrado el origen ni que la aplicación pueda corregirlo.
- Se desea que, al perder señal, la TV se comporte como un monitor: negro sin distracciones, recuperación al volver la señal, sin obligar a navegar por Smart Hub. La suspensión física y el arranque automático son objetivos de investigación, no funciones garantizadas.
- El mando debe seguir siendo el mecanismo principal para elegir una entrada, incluso si un ordenador está apagado.

### Principios no negociables

1. HDMI directo, sin captura de fotogramas, codificación, transcodificación, streaming, canvas ni reproducción de un vídeo HTML.
2. No degradar resolución, frecuencia efectiva, VRR, HDR, crominancia, audio ni latencia respecto al modo HDMI nativo equivalente.
3. Aplicación local y offline, sin cuentas de terceros, telemetría ni dependencias de red en tiempo de ejecución.
4. Usar APIs públicas y permisos mínimos; no requerir root, modificaciones de firmware, menú de servicio ni desactivación de protecciones.
5. Fallar de forma recuperable: el usuario siempre debe poder volver al funcionamiento nativo de la TV.
6. No confundir información de la señal entrante con rendimiento efectivo del panel.

## 2. Estado del conocimiento técnico

| Afirmación | Estado | Implicación |
|---|---|---|
| `tizen.tvwindow` permite mostrar una fuente de vídeo y cambiarla | Documentado | Base del prototipo |
| `MAIN` + `BEHIND` permite colocar HTML por encima de la ventana de vídeo | Documentado | OSD propio y fondo transparente |
| `VIDEOSOURCE` devuelve fuentes conectadas y desconectadas | Documentado | Enumerar entradas reales |
| `getSource().signal` informa de señal, o `null` si no se conoce | Documentado | Distinguir conexión de señal; verificar comportamiento real |
| `getVideoResolution()` y listener de cambios | Documentado | Diagnóstico de resolución y frecuencia reportadas |
| El HDMI conserva 4K165, VRR, HDR y modo Juego dentro de TVWindow | No verificado | Bloqueante para producto final |
| TVWindow no necesita una etapa de captura/compresión implementada por la app | Deducción del modelo de API | No equivale a garantía de ruta interna bit a bit ni de latencia cero |
| Se puede apagar físicamente el panel y seguir detectando HDMI | No verificado | Investigar en una fase posterior |
| Se puede arrancar siempre en la app o sustituir Home | No verificado en QN90F | No prometer; soluciones comunitarias pueden depender del modelo |
| Se puede desactivar Local Dimming o reiniciar HDR desde una app normal | No demostrado | Fuera del MVP |

### Modelo conceptual de señal

```text
HDMI del ordenador --> procesamiento de vídeo del televisor --> plano de vídeo --> panel
                                                               ^
Aplicación Tizen (HTML/CSS/JS) --> plano gráfico / OSD ---------+
```

Es un modelo conceptual, no un diagrama confirmado del hardware Samsung. La API ofrece una ventana de vídeo gestionada por la plataforma; el código web no tiene que leer ni volver a codificar los píxeles HDMI. Sin embargo, Samsung no garantiza en la documentación citada que su ruta de procesamiento sea idéntica a la entrada HDMI nativa en el QN90F. Puede haber restricciones por composición, modo Juego, escalado o firmware. La interfaz web puede funcionar a 60 Hz sin que eso pruebe por sí solo que el vídeo esté limitado a 60 Hz, ni que funcione a 165 Hz.

## 3. Alcance y experiencia de usuario

### P0 — Prueba de viabilidad (obligatoria antes del producto)

- Paquete `.wgt` mínimo instalable en la TV real mediante modo desarrollador y certificado Samsung.
- Fondo completamente transparente, ventana HDMI `MAIN` a pantalla completa, inicialmente sin framework ni animaciones.
- Enumerar entradas, elegir una conectada, mostrarla y cambiar entre Mac y PC con el mando.
- OSD de diagnóstico opcional, ocultable: fuente, señal (sí/no/desconocida), resolución y frecuencia reportadas por API, errores, versión de app.
- Verificar la paridad HDMI mediante el protocolo de la sección 7. No iniciar una interfaz compleja hasta superar la puerta de decisión.

### P1 — MVP de uso diario (condicionado a P0)

- Selector de entradas HDMI con alias editables, orden configurable y última fuente recordada.
- Navegación exclusivamente por mando; dirección, aceptar, volver. No exigir ratón, teclado, móvil ni conexión a un PC auxiliar.
- OSD compacto, estilo monitor: lista de HDMI, alias, estado conocido y entrada activa; foco visual inequívoco.
- OSD totalmente oculto en reposo; mostrarlo bajo demanda y ocultarlo tras un tiempo configurable (propuesta: 5 segundos).
- Cambio de fuente serializado, indicador breve de transición, recuperación ante errores o fuente desconectada.
- Sin señal confirmada: mostrar negro con aviso opcional temporal; reanudar al detectar señal. Nunca interpretar estado desconocido como pérdida confirmada.
- Preferencias persistentes locales, restaurables y versionadas.
- Salida explícita a interfaz nativa, sin secuestrar Home/Power ni bloquear botones del sistema.

### P2 — Mejoras opcionales, sujetas a viabilidad

- Selector automático al conectar una fuente, desactivado por defecto; no cambiar si se está usando otra entrada sin consentimiento.
- Políticas de inactividad y apagado de imagen/panel (solo APIs públicas que se demuestren disponibles).
- Arranque automático y reanudación tras suspensión; investigar límites de aplicaciones de fondo, servicios y firmware.
- Diagnóstico del fallo HDR/SDR: registrar coincidencias entre transiciones de fuente, recuperación y cambios de modo. No afirmar que TVWindow lo corrige sin reproducirlo.
- Perfiles de imagen y audio únicamente si hay APIs públicas accesibles en el modelo; evitar automatizar menús frágiles.
- Localización (ES/EN), accesibilidad, compatibilidad con más modelos Samsung y publicación comunitaria.

### Fuera de alcance

- Cliente de escritorio obligatorio, control remoto IP como requisito, dependencias cloud, sustitución completa del sistema operativo, rooting, menú de servicio, bypass de HDCP, firmware modificado, captura de vídeo, procesamiento de imagen por JavaScript.
- Garantizar encendido por HDMI desde apagado profundo, reprogramar botones reservados o corregir fallos del firmware sin pruebas.

## 4. UX y contrato de mando

Diseño sobrio, inspirado en OSD de monitores: negro/gris neutro, tipografía legible a distancia y acento discreto. El escritorio es el protagonista. No usar blur a pantalla completa, fondos opacos, animaciones constantes ni elementos persistentes.

Propuesta inicial de controles (validar contra mando real y eventos disponibles):

| Tecla | OSD oculto | OSD visible |
|---|---|---|
| Enter/OK | Abrir selector | Confirmar fuente enfocada |
| Arriba/abajo | Sin acción o abrir selector (decidir en P0) | Mover foco |
| Izquierda/derecha | Alternar fuente solo si se habilita esa opción | Navegar ajustes o lista según vista |
| Return/Back | Salir mediante flujo explícito/nativo | Cerrar OSD o volver |
| Home / Power | Comportamiento del sistema | Comportamiento del sistema |

No registrar innecesariamente teclas estándar. Para teclas adicionales, consultar `getSupportedKeys()` y registrar únicamente las soportadas según `TVInputDevice`. Verificar qué eventos realmente llegan; respetar funciones reservadas. Conservar foco al reabrir el selector. No generar repetición de cambios por mantener una tecla pulsada.

## 5. Arquitectura propuesta

Aplicación web Tizen TV, HTML/CSS/TypeScript. Para P0, HTML y JS/TS mínimo; para P1, Vite + TypeScript sin framework obligatorio. React es opcional, no requisito. Usar rutas relativas, sin CDN ni service worker requerido. Verificar versión de Tizen y motor web en la TV antes de fijar target de compilación. No asumir Tizen 9 / Chromium 120 a partir del modelo sin comprobación.

```text
monitor-mode/
  AGENTS.md                  # reglas comunes y puertas de calidad
  README.md                  # instalación y estado real de compatibilidad
  docs/
    product.md               # este brief o versión mantenida
    api-research.md          # API, versión, privilegios y evidencias
    decisions/               # ADRs
    hardware-validation.md   # resultados, modelo/firmware, fotografías si procede
    test-matrix.md
  app/
    config.xml               # manifiesto Tizen
    index.html
    src/
      main.ts
      platform/
        contracts.ts         # interfaces de capacidades y adaptadores
        tizen-adapter.ts     # única capa dependiente de globals Tizen
        mock-adapter.ts      # simulación para pruebas en navegador
      core/
        source-controller.ts
        signal-monitor.ts
        lifecycle.ts
        settings.ts
      ui/
        osd.ts
        remote-navigation.ts
        styles.css
      diagnostics/
        logger.ts
        capabilities.ts
    public/
  tests/
    unit/
    integration/
    fixtures/
  scripts/                   # build, empaquetado y deploy documentados
  package.json
  vite.config.ts
```

La estructura puede simplificarse tras el prototipo. No crear servicios o capas vacías por anticipado. La frontera de plataforma debe ser pequeña y reemplazable para poder probar lógica sin televisor.

### Contratos mínimos (propuesta, no API oficial)

```ts
type SourceId = `HDMI:${number}`;
type SignalState = 'present' | 'absent' | 'unknown';
type InputSource = { id: SourceId; port: number; connected: boolean };
type VideoInfo = { width: number; height: number; reportedHz: number };
interface MonitorPlatform {
  listInputs(): Promise<InputSource[]>;
  showVideo(): Promise<void>;
  selectInput(id: SourceId): Promise<void>;
  getActiveInput(): Promise<SourceId | null>;
  getSignal(): Promise<SignalState>;
  getVideoInfo(): Promise<VideoInfo | null>;
  onVideoChange(cb: () => void): () => void;
  dispose(): void;
}
```

El adaptador guardará los objetos de fuente originales devueltos por Tizen. No fabricar objetos que la API pueda rechazar. Normalizar errores y distinguir falta de permiso, API no disponible, timeout y fuente inválida. Las capacidades no soportadas deben aparecer como tales, no como valores simulados.

### Máquina de estados

`BOOT -> DISCOVERING -> SWITCHING -> ACTIVE | NO_SIGNAL | ERROR`.

- `UNKNOWN` se representa como estado de señal, no como apagado.
- OSD abierto/cerrado es un estado ortogonal a la señal.
- Cada cambio tiene identificador de operación; ignorar callbacks obsoletos y serializar cambios físicos de fuente.
- `NO_SIGNAL -> ACTIVE` al recuperar señal. Debounce configurable; evitar parpadeos ante reconexiones.
- En `visibilitychange` y al volver a primer plano, reconciliar fuente, señal y suscripciones. No confiar en temporizadores en segundo plano.
- Ante error persistente, mostrar recuperación manual y opción de salir a TV nativa.

## 6. APIs Tizen y primera implementación

### APIs a consultar

- `tizen.tvwindow.getAvailableWindows()` para confirmar `MAIN`.
- `tizen.systeminfo.getPropertyValue('VIDEOSOURCE', ...)`: `connected` y `disconnected`; filtrar `type === 'HDMI'`.
- `tizen.tvwindow.show(..., 'MAIN', 'BEHIND')`: plano de vídeo bajo interfaz HTML.
- `tizen.tvwindow.setSource(source, success, error, 'MAIN')` y `getSource('MAIN')`.
- `getSource().signal`: booleano nullable. No confiar en `signal` devuelto por `systeminfo` para presencia efectiva.
- `getVideoResolution('MAIN')`, `addVideoResolutionChangeListener`, `removeVideoResolutionChangeListener`.
- `systeminfo.addPropertyValueChangeListener('VIDEOSOURCE', ...)` si se admite; contrastar contra polling moderado de la fuente activa cuando no haya eventos fiables.
- `tizen.tvinputdevice` para teclas adicionales admitidas; eventos `keydown` para navegación.
- `tizen.application` y `visibilitychange` para ciclo de vida; APIs Samsung ProductInfo/TvInfo únicamente para capacidades públicas documentadas.

Permisos iniciales para el manifiesto generado por SDK (fragmento, no un `config.xml` completo):

```xml
<tizen:privilege name="http://tizen.org/privilege/tv.window"/>
<tizen:privilege name="http://tizen.org/privilege/tv.inputdevice"/>
```

Añadir otros permisos solo tras justificar la API que los requiere. Crear identificador de aplicación y paquete mediante SDK; no usar IDs de ejemplos ajenos. El certificado de autor y distribuidor es externo al repositorio.

### Spike JavaScript ilustrativo

```js
// Basado en TVWindow y SystemInfo públicos. Sin ejecución todavía en QN90F.
function fail(err) { console.error(err?.name, err?.message, err); }
function start() {
  tizen.systeminfo.getPropertyValue('VIDEOSOURCE', (sources) => {
    const inputs = sources.connected.filter(s => s.type === 'HDMI');
    if (!inputs.length) { console.log('No HDMI conectado'); return; }
    const source = inputs[0]; // en el MVP, selección explícita / última entrada válida
    tizen.tvwindow.show(() => {
      tizen.tvwindow.setSource(source, () => {
        console.log('Fuente', tizen.tvwindow.getSource('MAIN'));
        try { console.log('Vídeo', tizen.tvwindow.getVideoResolution('MAIN')); }
        catch (e) { fail(e); }
      }, fail, 'MAIN');
    }, fail, ['0px', '0px', '1920px', '1080px'], 'MAIN', 'BEHIND');
  }, fail);
}
// Ejecutar después de comprobar window.tizen y de cargar el DOM.
```

```css
html, body { margin: 0; width: 100%; height: 100%; background: transparent; }
#osd[hidden] { display: none; }
```

El rectángulo 1920×1080 proviene del ejemplo oficial de overlays; corresponde al espacio lógico del ejemplo, no a una petición de reducir el HDMI a 1080p. Comprobar rectángulo efectivo y pantalla completa en la TV; investigar coordenadas porcentuales si fuese necesario. Probar también el orden setSource/show si el primer orden falla en hardware. Capturar excepciones síncronas además de callbacks de error.

### Preparación y despliegue

1. Instalar Tizen Studio, Samsung TV Extension y Samsung Certificate Extension, o entorno oficial VS Code compatible. Confirmar soporte de la estación de desarrollo (macOS ARM, Windows o Linux) antes de automatizar.
2. Habilitar Developer Mode en el apartado Apps de la TV según guía oficial; configurar IP del host y reiniciar si corresponde. Mantener el desarrollo en LAN de confianza.
3. Conectar Device Manager/SDB a la TV, obtener DUID y crear perfil de certificado Samsung válido para ella. Autorizar instalación cuando se requiera.
4. Crear proyecto TV Web mínimo, probar en TV real, empaquetar y firmar `.wgt`. Documentar comandos exactos del SDK instalado antes de convertirlos en scripts; el emulador solo sirve para UX y APIs simulables.
5. No commitear contraseñas, certificados, tokens, DUID ni datos personales de la red. Desinstalación y vuelta a entrada nativa documentadas.

## 7. Puerta de viabilidad: calidad de imagen y latencia

**No vender el producto como monitor equivalente antes de completar esta sección.** No se ha medido ningún resultado aún.

### Método A/B

A = entrada HDMI nativa con configuración de monitor/juego habitual. B = misma fuente mostrada por el prototipo Tizen. C = B con OSD visible. D = después de cerrar OSD y después de un cambio de fuente. Mantener mismo cable, puerto, GPU, resolución, ajustes del TV, HDR y modo Juego en la medida en que la plataforma lo permita. Registrar cualquier ajuste que Tizen fuerce a cambiar. Alternar A/B en varias rondas para reducir sesgos.

| Prueba | Método / evidencia | Criterio propuesto de paso |
|---|---|---|
| Resolución y refresco | Ajustes del SO/GPU, información TV/Game Bar si disponible, test de frames con captura rápida | 3840×2160 y mismo refresco efectivo que A (165 Hz en PC donde A lo soporte); sin frames omitidos adicionales |
| Latencia | Cámara de alta velocidad con estímulo común y referencia; ideal fotodiodo/medidor adecuado; al menos 30 repeticiones por modo, informar mediana, p95 y resolución del método | Sin aumento medible relevante; objetivo diferencia mediana ≤ 1 ms si el instrumento lo permite, sin aumento p95 > 2 ms. Si solo hay cámara a 240 fps, no declarar precisión de 1 ms; resultado provisional con margen de ~4,17 ms por frame |
| VRR | Prueba de refresco variable en juego o demo, variar FPS en rango compatible, comprobar TV/GPU y observar tearing/stutter | VRR se mantiene y no hay degradación reproducible respecto de A |
| HDR/SDR | Activar/desactivar desde SO, patrones HDR, estado TV si accesible, observar brillo/contraste y clipping | Misma disponibilidad y comportamiento comparable; si el fallo original persiste, documentarlo sin atribuir causalidad |
| Crominancia y texto | Patrón 4:4:4, texto fino, patrones de un píxel, escalado 1:1, comparación de fotografías en igual condición | No pérdida perceptible frente a A; no escalado/croma peor |
| Imagen | Patrones de gradiente, detalle, negros, rango RGB; comparar con A | Sin artefactos, bandas, recortes ni cambios de nitidez atribuibles al prototipo |
| Audio | HDMI audio, volumen/mute nativos, cambios de fuente | Audio disponible y sin cortes persistentes ni desincronización introducida |
| OSD | Repetir pruebas relevantes con OSD abierto y cerrado | Sin degradación persistente; documentar si la composición altera momentáneamente el modo |
| Señal y hotplug | Suspender/despertar Mac/PC, desconectar/reconectar HDMI, alternar fuentes varias veces | Recuperación fiable o error explícito; no bloqueos |
| Estabilidad | Al menos 30 cambios de fuente, 10 ciclos sueño/despertar, sesión de 2 h inicial | Sin cuelgues, fugas evidentes ni pérdida persistente de vídeo |

165 Hz equivale a ~6,06 ms por fotograma. Detectar una penalización de un fotograma es importante; el método debe tener resolución suficiente. No usar tiempos de respuesta de callbacks, `requestAnimationFrame` del OSD, resolución reportada o frecuencia del SO como prueba de latencia ni de frecuencia efectiva del panel. Si no se puede medir adecuadamente, dejar la propiedad como pendiente, nunca certificarla por inferencia.

Registrar resultados para 60, 120 y 165 Hz cuando la fuente y el puerto los soporten; SDR/HDR y VRR on/off. Primero validar P0 en el PC, después en Mac y los sistemas que el propietario realmente usa. Documentar modelo exacto, firmware, entrada, cable, versión SO/GPU y versión de aplicación. Evitar datos identificativos innecesarios.

### Decisión go/no-go

- GO: la ruta TVWindow cumple paridad en los modos de uso relevantes y el mando/cambio de fuente funcionan.
- CONDICIONAL: falta instrumento o evidencia; seguir solo con experimentos, sin prometer paridad.
- NO-GO: 4K165/VRR/HDR se pierden o hay penalización relevante de latencia sin solución pública reproducible. No compensar con streaming o captura.
- Fallback a explorar: aplicación como selector rápido que cambia la fuente y delega la visualización a `org.tizen.tv-viewer` (documentado por Samsung). Confirmar si mantiene HDMI seleccionado y prestaciones; asumir que la app pierde su OSD/mando al dejar el primer plano. No afirmar que pueda interceptar Home o superponer elementos globalmente. Si no hay forma de volver al selector de manera cómoda, explicitar el compromiso o detener el proyecto.

## 8. Estrategia multiagente

Un único orquestador mantiene el alcance, los contratos y la puerta de viabilidad. El propietario es quien ejecuta/autoriza las pruebas que necesitan la TV física. Los agentes no deben inventar resultados de hardware ni dar por hecho acceso a la LAN del usuario.

| Agente | Responsabilidad | Entregable / área de trabajo |
|---|---|---|
| A0 — Tech Lead / Orquestador | Coordinar dependencias, aprobar cambios de contrato, gestionar ADRs y decisiones P0 | `AGENTS.md`, backlog, ADRs, integración |
| A1 — Tizen Research | Auditar APIs públicas, permisos, compatibilidad, versión real, modelos de referencia y límites | `docs/api-research.md`, matriz API/evidencia |
| A2 — Platform Engineer | Spike HDMI, adaptador real, manejo de callbacks, detección de fuente y señal, fallback nativo | `app/src/platform/tizen-adapter.ts`, prototipo |
| A3 — QA / Display Performance | Diseñar A/B, guiar al propietario, verificar HDR/VRR/Hz/latencia, documentar evidencia y limitaciones | `docs/test-matrix.md`, `docs/hardware-validation.md` |
| A4 — UX / Frontend | OSD mínimo, foco por mando, diseño sin sobrecarga; P1 tras gate | `app/src/ui/` |
| A5 — Core / Reliability | Estados, serialización, debounce, ajustes, ciclo de vida, adaptador mock | `app/src/core/`, mock, pruebas de lógica |
| A6 — Build / Release | SDK, certificados, empaquetado, scripts, reproducibilidad y CI | `scripts/`, config, README de instalación |

Opcional tras P1: agente de investigación de energía y arranque. Debe usar una rama aislada, no alterar configuración del televisor sin autorización, y descartar mecanismos incompatibles con los principios del proyecto.

### Orden de ejecución y dependencias

1. A0 inicializa repo, define interfaces compartidas y asigna archivos. A1, A3 y A6 trabajan en paralelo sobre documentación, matriz y entorno.
2. A2 implementa spike pequeño con apoyo de A1 y A6. A4 puede preparar un OSD de diagnóstico mínimo, sin construir el producto completo. A5 aporta solo mock/contrato imprescindible.
3. A6 empaqueta; propietario instala; A3 guía prueba y registra resultado real. A0 decide GO/CONDICIONAL/NO-GO.
4. Tras GO: A4 y A5 implementan UI y lógica contra contrato congelado; A2 completa adaptador y A6 automatiza build. A3 añade regresiones. No escribir simultáneamente el mismo archivo sin coordinar.
5. A0 integra mediante PRs pequeños, exige revisión de cambios de plataforma/contratos y actualiza matriz de capacidades. P2 solo tras estabilizar MVP.

### Protocolo de trabajo de cada agente

- Leer este brief y `AGENTS.md` antes de actuar. Distinguir requisitos, propuestas y hechos comprobados.
- Trabajar con rama/worktree propia si la infraestructura lo permite; evitar sobrescribir cambios ajenos.
- Cada tarea devuelve: ID, objetivo, archivos modificados, decisiones, comandos y resultados reales, evidencia con URL o log, limitaciones, dependencias y siguiente paso.
- Etiquetar resultados `documentado`, `probado en mock`, `probado en hardware`, `hipótesis` o `no soportado`. No convertir un éxito en navegador/emulador en éxito en TV.
- Usar tests deterministas y mocks para errores, callbacks tardíos, pérdida de señal, duplicados, fuentes inexistentes y persistencia corrupta.
- No ejecutar cambios de configuración físicos sin permiso del propietario. No introducir secretos ni dependencias sin justificación; respetar licencias de repositorios de referencia.
- Mantener documentación actualizada. Toda característica relacionada con calidad de HDMI requiere evidencia de QA y aprobación de A0.

### Backlog inicial y criterios de aceptación

| ID | Entrega | Dueño | Dependencia | Aceptación |
|---|---|---|---|---|
| P0-01 | Auditoría de APIs y manifiesto | A1 | — | Firmas, permisos, fuentes y límites documentados |
| P0-02 | SDK y proyecto instalable | A6 | — | Build firmado y despliegue real o bloqueo documentado |
| P0-03 | HDMI transparente y cambio de fuente | A2 | P0-01 | Imagen real en TV, selector mínimo, manejo de error |
| P0-04 | Protocolo A/B | A3 | — | Matriz reproducible y plan de medición |
| P0-05 | Paridad en TV física | A3/A2/propietario | P0-02/03/04 | Resultados con evidencia, incluyendo incertidumbre |
| P0-06 | Gate | A0 | P0-05 | ADR GO, CONDICIONAL o NO-GO |
| P1-01 | Máquina de estados y persistencia | A5 | GO | Tests de transiciones y configuración |
| P1-02 | OSD y navegación | A4 | GO | Uso completo con mando, invisible en reposo |
| P1-03 | Detección y recuperación de señal | A2/A5 | GO | Ausente vs desconocida, ciclos sueño/despertar |
| P1-04 | Build, instalación y documentación | A6 | GO | Reproducible, sin secretos, rollback |
| P1-05 | Regresión y release alpha | A3/A0 | P1-01..04 | Matriz actualizada, problemas conocidos publicados |

## 9. Calidad, seguridad y Definition of Done

- CI: comprobación de tipos, lint, tests unitarios/integración con mock, build sin acceso al dispositivo. La firma de TV queda en entorno seguro.
- Tests de unidad: normalización de fuentes, selección persistente, señal nullable, debounce, error y retry, foco, timeouts, limpieza de listeners.
- Tests de integración: navegador con adaptador mock; mando simulado; OSD oculto y transparente. No usar mock en TV silenciosamente si falla la API real.
- Logs locales acotados, sin imágenes HDMI ni identificadores persistentes; exportación manual de diagnóstico si se implementa.
- MVP terminado cuando P0 supera el gate, la TV conserva prestaciones de referencia, el usuario puede seleccionar Mac/PC con el mando, el vídeo permanece visible sin OSD, se recupera de pérdida de señal o informa de límites, existe salida nativa y la instalación se puede repetir.
- El estado actual de este documento es **planificado, no implementado**. Una función opcional no es requisito de release hasta demostrar su viabilidad.

## 10. Referencias primarias y comunitarias

Consultadas el 15-12-2026. Las referencias comunitarias son antecedentes, no pruebas de compatibilidad QN90F; revisar sus licencias y versiones antes de reutilizar código.

- Samsung — TVWindow API (firmas, permisos, fuente y resolución): https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/tvwindow-api.html
- Samsung — Showing PiP Overlays (ejemplo MAIN/BEHIND): https://developer.samsung.com/smarttv/develop/guides/pip-picture-in-picture/showing-pip-overlays.html?device=htv
- Samsung — Managing PiP Windows: https://developer.samsung.com/smarttv/develop/guides/pip-picture-in-picture/managing-pip-windows.html?device=htv
- Samsung — SystemInfo API (VIDEOSOURCE, connected/disconnected, signal nullable): https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/systeminfo-api.html
- Samsung — referencias TypeScript (incluye TVInputDevice): https://developer.samsung.com/smarttv/develop/api-references/tizen-typescript-api-references.html
- Samsung — ProductInfo API: https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/productinfo-api.html
- Samsung — FAQs, lanzamiento de TV viewer nativo: https://developer.samsung.com/smarttv/develop/faq/other-features.html
- Samsung — despliegue en TV física: https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html
- Samsung — certificados: https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html
- Samsung — modo Juego, VRR y ALLM: https://www.samsung.com/es/support/tv-audio-video/como-usar-el-modo-juego-en-tu-smart-tv-samsung/
- Samsung — Game Bar y datos de diagnóstico: https://www.samsung.com/au/support/tv-audio-video/using-game-bar-on-samsung-tv/
- arn0-tv (launcher minimalista probado por su autor en Q70B/Tizen 6.5): https://github.com/NelsonEU/arn0-tv
- Skylight Tizen (investigación de launcher, Home y arranque): https://github.com/SaudSatopay/skylight-tizen
- Clean Your TV (investigación comunitaria Tizen; revisar por modelo): https://github.com/supreeth99/clean-your-TV

## 11. Prompt de arranque para el orquestador

```text
Actúa como Tech Lead de Monitor Mode for Samsung Tizen. Lee íntegramente
este documento y conviértelo en la fuente de verdad inicial del repositorio.
El objetivo es una aplicación instalada en la propia Samsung QN90F de 43",
no una app de escritorio. Debe mostrar HDMI nativo a pantalla completa y
permitir elegir entradas con el mando sin perder prestaciones de monitor.

Coordina agentes independientes de investigación Tizen, plataforma, QA de
imagen/latencia, interfaz, lógica y despliegue. Crea AGENTS.md, un backlog con
IDs y criterios verificables, contratos mínimos y un registro de decisiones.
Asigna responsabilidades y dependencias según la sección multiagente.

Ejecuta P0 antes de P1. Construye el mínimo .wgt para mostrar HDMI con
TVWindow MAIN/BEHIND, alternar fuentes y diagnosticar señal/resolución.
Valida firmas y privilegios contra documentación oficial. No inventes APIs,
resultados, acceso al televisor ni soporte 4K165/VRR/HDR. Si no tienes acceso
físico, entrega el paquete o instrucciones reproducibles de build y solicita
al propietario exclusivamente las pruebas físicas necesarias.

La prioridad absoluta es calidad y latencia HDMI equivalentes a la ruta
nativa. Si la medición no es suficiente, registra el resultado como pendiente.
Si la ruta degrada prestaciones, investiga un selector que delegue al visor
nativo o declara NO-GO. No sustituyas HDMI por captura/streaming. No uses
root, menú de servicio, firmware modificado ni secretos en el repositorio.

No implementes funciones P2 ni una UI compleja antes del gate. Cada agente
entrega cambios verificables, evidencia, pruebas y bloqueos. Integra solo
cambios que cumplan los contratos y las puertas de calidad del documento.
```
