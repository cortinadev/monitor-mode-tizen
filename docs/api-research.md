# Referencia de APIs (P0-01)

Fecha de consulta: 15-12-2026. Alcance: lo necesario para el prototipo HDMI de P0 en el QN90F.

Etiquetas (de `AGENTS.md`): **documentado** = leído en la página citada; **hipótesis** = deducción o dato sin confirmar. Nada de este documento está **probado en hardware**: todo se valida en la TV real (ver la última sección).

Abreviaturas de URL: `SD` = `https://developer.samsung.com/smarttv/develop`; `TZ` = `https://samsungtizenos.com/docs/application/web/api/10.0.0/tv/device_api/tv/tizen` (referencia oficial de Tizen, versión 10.0 TV; `docs.tizen.org` redirige ahora a `samsungtizenos.com/docs/`).

## 1. Resumen: lo que decide el diseño

1. **El vídeo HDMI se gestiona con `tizen.tvwindow`.** `show(..., 'MAIN', 'BEHIND')` coloca el vídeo detrás del HTML; el HTML debe tener fondo transparente y la guía pide no crear capas de fondo para el overlay. Documentado.
2. **`signal` no sirve desde `systeminfo`.** `getPropertyValue('VIDEOSOURCE')` devuelve siempre `signal: null`; solo `tvwindow.getSource()` y `setSource()` lo informan (desde 5.5). Por tanto `unknown` es el estado normal tras enumerar, y nunca equivale a `absent`. Documentado.
3. **No consta ningún evento de cambio de fuente ni de señal.** El único listener documentado de `tvwindow` es el de resolución. Para detectar pérdida de señal habrá que hacer polling de `getSource('MAIN')`. Hipótesis hasta probarlo en la TV.
4. **Resolución y frecuencia de `getVideoResolution()` describen la señal de entrada** (ancho, alto, "vertical frequency rate in Hz", aspect ratio). La página no dice nada de HDR, VRR ni modo Juego. Documentado.
5. **Volver a la TV nativa es posible con `tizen.application.launch("org.tizen.tv-viewer")`**, según la FAQ. Exige el privilegio público `application.launch`. No consta que vuelva a una entrada HDMI concreta.
6. **Back (10009) no se puede abandonar sin confirmación.** La política de Samsung pide, desde la pantalla principal, un popup de salida propio en HTML y salir solo con "Sí". `exit()` termina la app y se pierde el estado; la pulsación larga de Back/Exit la termina el sistema y no se debe registrar.
7. **No se pueden capturar Home ni Power.** Solo son obligatorias (sin registro) las flechas, Enter y Back. Home y Power no aparecen en ninguna tabla de teclas. Es coherente con el principio 4 de `AGENTS.md`.
8. **La versión de Tizen se obtiene con `tizen.systeminfo.getCapability("http://tizen.org/feature/platform.version")`.** La página no declara privilegio para `getCapability`. La versión de Chromium no tiene API documentada.
9. **Hardware objetivo:** el QN90F está en el grupo `25TV_PREMIUM3`, año 2025, Tizen 9.0, Chromium M120.
10. **macOS:** los requisitos del SDK solo mencionan hardware Intel. El CLI (`tizen`, `sdb`) es la vía para automatizar.

## 2. Tabla de APIs

Nivel de privilegio tal como lo declara cada página. "Desde" es el campo `Since` de la página.

| API | Firma | Privilegio y nivel | Desde | URL |
|---|---|---|---|---|
| `tizen.tvwindow.getAvailableWindows` | `(successCb, errorCb?)`; devuelve `WindowType[]` (solo `"MAIN"`) | `http://tizen.org/privilege/tv.window`, público | 2.3 | `SD/api-references/tizen-web-device-api-references/tvwindow-api.html` |
| `tvwindow.setSource` | `(videoSource: SystemInfoVideoSourceInfo, successCb(source, type), errorCb?, type? = "MAIN")` | `tv.window`, público | 2.3 | idem |
| `tvwindow.getSource` | `(type?) -> SystemInfoVideoSourceInfo` (síncrona) | `tv.window`, público | 2.3 | idem |
| `tvwindow.show` | `(successCb(windowRect, type), errorCb?, rectangle?: string[4], type?, zPosition? = "FRONT")` | `tv.window`, público | 2.3 (`zPosition` desde 2.4) | idem |
| `tvwindow.hide` | `(successCb, errorCb?, type?)` | `tv.window`, público | 2.3 | idem |
| `tvwindow.getRect` | `(successCb(windowRect, type), errorCb?, unit? = "px", type?)` | `tv.window`, público | 2.3 | idem |
| `tvwindow.getVideoResolution` | `(type?) -> VideoResolution {width, height, frequency, aspectRatio}` (síncrona) | `tv.window`, público | 2.4 | idem |
| `tvwindow.addVideoResolutionChangeListener` / `remove...` | `(callback(resolution, type), type?) -> long` / `(listenerId)` | `tv.window`, público | 2.4 | idem |
| `tizen.systeminfo.getPropertyValue('VIDEOSOURCE')` | `(property, successCb(SystemInfoVideoSource), errorCb?)`; resultado con `connected[]` y `disconnected[]` de `{type, number, signal}` | La página solo declara privilegio condicional para `CELLULAR_NETWORK` (`telephony`); ninguno para `VIDEOSOURCE` | `VIDEOSOURCE` 2.3; `signal` 5.5 | `SD/api-references/tizen-web-device-api-references/systeminfo-api.html` |
| `systeminfo.getPropertyValue('PANEL')` | resultado `{panelWidth, panelHeight}`, "resolution limits of the panel" | sin privilegio declarado | 5.5 | idem |
| `systeminfo.getCapability` | `(key: DOMString) -> any`; síncrona | sin privilegio declarado | 2.3 | idem y `SD/api-references/tizen-web-device-api-references/systeminfo-api/getting-device-capabilities-using-systeminfo-api.html` |
| `tizen.application.getCurrentApplication().exit()` / `.hide()` | `() -> void`; no soportados en Web Widget | sin privilegio declarado | 2.0 | `SD/api-references/tizen-web-device-api-references/application-api.html` |
| `tizen.application.launch` | `(id: ApplicationId, successCb?, errorCb?)`; errores: `NotFoundError`, `UnknownError`, y `SecurityError` sin privilegio | `http://tizen.org/privilege/application.launch`, público | 2.0 | `TZ/application` |
| `tizen.application.launchAppControl` | `(appControl, id?: ApplicationId, successCb?, errorCb?, replyCb?)`; errores: `NotFoundError`, `SecurityError`, `UnknownError` | `application.launch`, público | 2.0 | `TZ/application` |
| `tizen.tvinputdevice.registerKey` / `registerKeyBatch` / `getKey` / `getSupportedKeys` | `registerKey(keyName)`; `registerKeyBatch(keyNames[], successCb?, errorCb?)`; `getKey(keyName) -> InputDeviceKey?`; `getSupportedKeys() -> InputDeviceKey[]` (sin las obligatorias) | `http://tizen.org/privilege/tv.inputdevice`, público | 2.3 | `SD/api-references/tizen-web-device-api-references/tvinputdevice-api.html` |
| `webapis.productinfo.getModel()` / `getRealModel()` / `getFirmware()` | `() -> DOMString`, síncronas. `getVersion()` devuelve la versión del plugin, no la de Tizen | `http://developer.samsung.com/privilege/productinfo`, público; hay que cargar `<script src="$WEBAPIS/webapis/webapis.js">` en `index.html` | 2.3 | `SD/api-references/samsung-product-api-references/productinfo-api.html` |
| `webapis.appcommon.setScreenSaver` | `(state: AppCommonScreenSaverState, onsuccess?, onerror?) -> void`; `SCREEN_SAVER_OFF = 0`, `SCREEN_SAVER_ON = 1`; `TypeMismatchError` si el parámetro no es del tipo esperado | La página no declara privilegio. Hay que cargar `<script src="$WEBAPIS/webapis/webapis.js">` | 2.3 (producto: TV, B2B) | `SD/api-references/samsung-product-api-references/appcommon-api.html` y `SD/guides/fundamentals/setting-screensaver.html` |

Notas:

- **`launch` y `launchAppControl` no aparecen en la copia de la API de Samsung.** Esa página (`application-api.html`, también con `?device=htv`, `?device=tv` y `?device=signage`) lista `ApplicationManager` sin ellos; `launchAppControl` solo se ve en ejemplos de código. Sí están en la referencia oficial de Tizen 10.0 TV (`TZ/application`), con firma, `Since: 2.0` y privilegio público `application.launch`. Es una discrepancia entre fuentes: el contrato de `openNativeViewer` se apoya en una API documentada por Tizen pero no por Samsung. Hipótesis hasta probarla en el QN90F, que usa Tizen 9.0 (la referencia consultada es la 10.0).
- **`show`:** `rectangle` son exactamente cuatro cadenas (x, y, ancho, alto) en `px` o `%`; sin unidad se toma como absoluto. Sin `rectangle` reutiliza el último correcto y, si nunca se indicó, pantalla completa. `InvalidValuesError` por formato o número de elementos erróneo; `NotSupportedError` si el rectángulo cae fuera de la pantalla. El ejemplo oficial de overlays usa `['0px','0px','1920px','1080px']` (guía en `SD/guides/pip-picture-in-picture/showing-pip-overlays.html?device=htv`), y `getRect` devuelve `["0px","0px","1920px","1080px"]` como ejemplo en una pantalla de 1920x1080. Documentado.
- **`zPosition`:** `FRONT` (por defecto) o `BEHIND`.
- `getAvailableWindows` solo declara `"MAIN"`.
- `PANEL` da el límite de resolución del panel, no su frecuencia. Documentado. No hay campo de refresco.
- **Salvapantallas:** la guía de Samsung (`setting-screensaver.html`) dice que la API sirve para activarlo o desactivarlo y que la app debe desactivarlo mientras el usuario ve contenido sin pulsar teclas. Condición documentada: si "Auto Protection Time" está desactivado en los ajustes de la TV, llamar a `setScreenSaver` no tiene efecto. Consultado el 15-12-2026. Lo que no consta: si el ajuste persiste al salir de la app o al volver a la TV nativa (la app lo reaplica al arrancar y al volver a estar visible; ver `source-controller.ts`). Hipótesis hasta probarlo en la TV.
- Soporte de la API: `getCapability("http://tizen.org/feature/tv.pip")` es `true` si el dispositivo soporta TV Window. Documentado (`getting-device-capabilities-using-systeminfo-api.html`).

## 3. Permisos recomendados para `config.xml`

Los nombres son los literales de las páginas. El fragmento no es un `config.xml` completo (el ID de aplicación y el paquete los genera el SDK, ver `docs/product.md` sección 6).

```xml
<tizen:privilege name="http://tizen.org/privilege/tv.window"/>
<tizen:privilege name="http://tizen.org/privilege/application.launch"/>
<tizen:privilege name="http://developer.samsung.com/privilege/productinfo"/>
```

| Privilegio | Decisión | Justificación |
|---|---|---|
| `tv.window` | Obligatorio | Todas las funciones de `tvwindow` lo exigen y lanzan `SecurityError` sin él. |
| `application.launch` | Obligatorio para `openNativeViewer` | Exigido por `launch("org.tizen.tv-viewer")`. Sin él, ese botón falla con `SecurityError`. |
| `productinfo` | Obligatorio para `model` y `firmware` | `app/config.xml` lo declara y el adaptador lo usa en `getDeviceInfo`: los resultados de hardware se registran con el modelo y el firmware exactos. Obliga a cargar `webapis.js` desde `$WEBAPIS`, que lo aporta la TV (no un CDN). Si la TV lo rechaza, `model` y `firmware` quedan en `null` (el panel dice `no disponible`) y el resto de la app no se ve afectado. |
| Salvapantallas (`appcommon`) | Sin privilegio declarado | `webapis.appcommon.setScreenSaver` no declara privilegio en su página, así que no se añade ninguno. Reutiliza el `webapis.js` ya cargado. Hipótesis hasta probar que la TV no lo exige. |

Privilegios **descartados**:

- `tv.inputdevice` (público): `config.xml` ya **no lo declara** porque la app no registra ninguna tecla. Flechas, Enter y Back llegan sin registro (sección 5), y Home, Power y Source siguen siendo del sistema. Solo haría falta para `registerKey`, `getKey` o `getSupportedKeys` (teclas de color, Info, etc.); se vuelve a añadir si un diseño futuro de mando lo exige. El brief (sección 6) lo incluía; este documento prevalece.
- `appmanager.kill` (nivel **partner**): cerrar otras apps; no se necesita ni está al alcance.
- `appmanager.certificate` (**partner**), `application.info` y `apphistory.read` (públicos): sin uso en P0.
- `system` (público): solo protege `platformVersion` de la capability **deprecada** `getCapabilities()`. Usar `getCapability()`, que no declara privilegio.
- `telephony`: solo para `CELLULAR_NETWORK`.

Otros ajustes de `config.xml` documentados en la FAQ (`SD/faq/other-features.html`):

- `tizen:setting background-support` debe quedar en `"disable"` (Q22). Desde los modelos 2015 las apps ocultas se pausan.
- Para desactivar Multi Link Screen basta `<tizen:metadata key='http://samsung.com/tv/metadata/multiscreen.support' value='false' />`, pero la FAQ lo describe para modelos 2014 y 2015 (Q15); no aplica al QN90F.
- Sobre `devel.api.version` (Q21): no hace falta que sea la última; vale el mínimo que cubra las funciones usadas.
- Overlays de otras apps y capturas de pantalla no están soportados (Q10, Q18). Coherente con el principio 1 de `AGENTS.md`.

## 4. Señal nula y errores

**Señal.** `SystemInfoVideoSourceInfo.signal` es `boolean?`:

- `true`: hay señal. `false`: no hay señal. `null`: la información no se pudo recuperar en ese momento.
- `getPropertyValue('VIDEOSOURCE')` no soporta ese campo y devuelve `null`; solo el módulo TVWindow lo rellena (`getSource()`, `setSource()`). Desde 5.5.

Mapeo propuesto a `SignalState` de `contracts.ts` (hipótesis hasta verificar en la TV): `true` → `present`; `false` → `absent`; `null` → `unknown`. Nunca convertir `null` en `absent`.

Qué **no** consta: qué devuelve `getVideoResolution()` sin señal; si `signal` pasa a `false` por sí solo al desconectar el cable; si la actualización es inmediata.

**Errores.** Todas las funciones pueden lanzar `WebAPIException` de forma síncrona además de usar `errorCallback`; el spike del brief ya lo prevé. Tipos documentados en `tvwindow`:

| Error nativo | Cuándo | Código `PlatformError` sugerido |
|---|---|---|
| `SecurityError` | Falta el privilegio | `permission-denied` |
| `NotSupportedError` | `show()` con rectángulo fuera de pantalla o sin ventana soportada en esa orientación; propiedad de `systeminfo` no soportada | `not-supported` |
| `InvalidValuesError` | `show()` con rectángulo mal formado; `registerKey` con nombre inválido | `invalid-source` solo si viene de `setSource`; en otro caso `unknown` |
| `TypeMismatchError` | Parámetros de tipo incorrecto (error de programación) | `unknown` |
| `NotFoundError` | `launch` / `launchAppControl`: no existe la app | `not-supported` |
| `UnknownError` | Cualquier otro fallo | `unknown` |

`setSource` documenta `TypeMismatchError`, `SecurityError` y `UnknownError`; no documenta un error específico de fuente inválida o desconectada. No hay un error de "timeout" en las páginas: si se quiere ese código, lo genera la app. Hipótesis hasta ver el comportamiento real. Guardar siempre `error.name` en `nativeName`.

## 5. Mando

Fuente: `SD/guides/user-interaction/remote-control.html`, `SD/api-references/tizen-web-device-api-references/tvinputdevice-api.html`, `SD/guides/fundamentals/terminating-applications.html`.

| Tecla | `keyCode` | Registro |
|---|---|---|
| ArrowLeft / Up / Right / Down | 37 / 38 / 39 / 40 | No (obligatorias) |
| Enter | 13 | No |
| Back | 10009 | No |
| Info, Tools, Menu, Source, Exit | 457, 10135, 18, 10072, 10182 | Aparecen en la tabla de códigos; la página no dice si todas se pueden registrar. Comprobar con `getKey(name)` (devuelve `null` si no está soportada) |

Los eventos llegan por `keydown` en el DOM. Las obligatorias no aparecen en `getSupportedKeys()`, y `registerKey` no puede registrarlas.

**Back en la primera pantalla.** La política de retorno de Samsung Apps TV dice:

- desde una pantalla de detalle, Back muestra la pantalla anterior;
- desde la pantalla principal, Back **debe** mostrar un popup de confirmación de salida, y la app solo termina si el usuario pulsa "Sí";
- el popup se hace con un elemento HTML propio.

Esa política es de publicación en la tienda; para una app instalada con certificado propio no consta que se aplique, pero seguirla es lo más seguro y encaja con el principio 4. Propuesta: en la pantalla de nivel superior, Back abre un popup con tres opciones: seguir, "Abrir TV nativa" (`launch("org.tizen.tv-viewer")`) y "Salir" (`exit()`). Hipótesis de diseño, no requisito documentado.

**`exit()` frente a `hide()`:**

- `exit()` termina la app. Al salir, la ejecución de JavaScript se pausa y el estado no se guarda; al relanzar, el estado se reinicia. Documentado en la guía de terminación.
- `hide()` oculta la app y la página solo dice eso: no consta a qué pantalla llega el usuario. Desde los modelos 2015 las apps ocultas se pausan y no se puede mantener la ejecución en segundo plano (FAQ Q22). La guía remite a "Multitasking" para ocultar sin terminar; esa página no se ha leído.
- Pulsación larga de Back/Exit: la app se termina por la fuerza. La guía dice que no hay que registrarla.

**Home, Power y Source.** No consta en ninguna de las páginas leídas que una app pueda interceptar Home ni Power. Las únicas teclas sin registro son flechas, Enter y Back; Home y Power no están en las tablas de códigos. Source aparece en la tabla (10072), pero la página no indica que la TV la entregue a la app ni que se pueda impedir su función nativa. Hipótesis: Home, Power y Source siguen siendo del sistema. Se comprueba en la TV, sin intentar interceptarlas.

## 6. CLI y entorno macOS

Fuente: `SD/getting-started/using-sdk/command-line-interface.html`, `SD/getting-started/using-sdk/tv-device.html`, `SD/tools/prerequisites.html`.

**Requisitos del SDK (tabla oficial):** macOS "OS version 10.6 or higher on Intel-based hardware" (y menciona 10.10 a 10.12); 4 GB de RAM, 6 GB de disco, JDK 1.8 o superior. La página no menciona Apple Silicon: si el equipo del propietario es ARM, no hay confirmación de soporte, y es una hipótesis que haya que probar el instalador. El emulador exige VT-x (Intel) y no funciona dentro de VirtualBox, VMware ni Parallels. Documentado. La guía de TV indica que en macOS, si Tizen Studio se cuelga, hay que actualizar el JDK.

**Requisitos del CLI:** Tizen Studio 1.1 o superior, paquete "Web CLI" y un perfil de certificado válido. Hay que marcar la TV como "Permit to install applications" en Device Manager.

Flujo documentado (sustituir los valores entre `<>`):

```sh
tizen build-web -- <ruta-proyecto>
tizen package -t wgt -s <perfil-certificado> -- <ruta-proyecto>/.buildResult
sdb devices                                              # serie y nombre de la TV
tizen install -t <nombre-destino> --name <app>.wgt -- <ruta-del-wgt>
tizen run -t <nombre-destino> -p <application-id>
tizen uninstall -t <nombre-destino> -p <application-id>
```

Puntos clave: solo se instalan `.wgt` en una TV; `-p` pide el **ID de aplicación** (el de `config.xml`), no el de paquete; si la instalación falla, comprobar que `config.xml` contiene ID de aplicación y de paquete. La instalación por USB ya no se admite. Los comandos `sdb connect` y la gestión del certificado de distribuidor no se han leído en estas páginas: documentarlos tras probarlos con el SDK instalado.

**Developer Mode (guía de TV):** Smart Hub, panel Apps, "App Settings", introducir 12345 con el mando, activar "Developer mode", escribir la IP del equipo anfitrión y reiniciar. Conectar después desde Device Manager (añadir TV por IP y puerto, "Connection" en On). Requiere la misma red para TV y ordenador y el último firmware. No incluir IP ni DUID en el repo.

## 7. Entorno de la TV

| Dato | Valor | Fuente |
|---|---|---|
| Grupo del QN90F | `25TV_PREMIUM3` (año 2025) | `SD/specifications/tv-model-groups.html` |
| Plataforma del grupo | Tizen 9.0 (la celda dice "TV Extension 9.0 or higher") | idem |
| Motor web 2025 | Chromium M120 en Tizen 9.0 (2026: Tizen 10.0, M130) | `SD/specifications/web-engine-specifications.html` |

La celda de Tizen 9.0 está en la primera fila del año 2025 (`25TV_PREMIUM1`); es una celda combinada que cubre el año, y la página del motor web confirma 2025 = Tizen 9.0. Documentado.

**Cómo leer la versión por API:**

- Tizen: `tizen.systeminfo.getCapability("http://tizen.org/feature/platform.version")`, `DOMString` en formato `[Major].[Minor].[Patch]`, desde 2.2.1; la guía "Retrieving Platform Information" (`SD/guides/fundamentals/retrieving-platform-information.html`) lo muestra como la forma de obtener la versión de Tizen. Esa guía no declara privilegio. Contraste: el atributo deprecado `platformVersion` de `getCapabilities()` sí declara `http://tizen.org/privilege/system`. Documentado; hipótesis que el QN90F no exija el privilegio, hasta probarlo. Otras claves: `platform.web.api.version` y `platform.version.name`.
- Chromium: sin API documentada. La misma guía describe el `navigator.userAgent` (con `Tizen xxx` obligatorio en el campo plataforma); no está confirmado que contenga el número de Chromium. Hipótesis: parsear `Chrome/<n>` del user agent, o dejar `chromiumVersion: null`.
- Modelo y firmware: `webapis.productinfo.getModel()` y `getFirmware()` (requieren `productinfo` y `webapis.js`). `getVersion()` no sirve: es la versión del plugin.
- Desde los modelos 2023 el firmware puede traer un Tizen distinto del del año del modelo, así que no deducir la versión del año (la guía de plataforma lo indica para actualizaciones de OS).

## 8. Límites: no consta en la documentación

Estos puntos no figuran en ninguna página leída. Se tratan como hipótesis y se resuelven en la TV:

- **HDR, VRR, modo Juego y 165 Hz** dentro de TVWindow: ninguna página los menciona. `frequency` de `VideoResolution` es la "vertical frequency rate in Hz" de la señal; no hay garantía de que refleje 165 Hz ni de que el panel o la ruta de TVWindow los mantengan. `PANEL` da solo ancho y alto.
- **Que TVWindow equivalga a la entrada HDMI nativa** en latencia y calidad: no consta.
- **Seleccionar un HDMI concreto en tv-viewer:** la FAQ (Q12) solo dice que `launch("org.tizen.tv-viewer")` lleva a la pantalla de señal "live" ("TV live signal screen"). No indica cómo elegir fuente ni si vuelve a la última entrada. El formato del ID es una cadena literal de aplicación del sistema, distinta de los IDs `pkgid.nombre` de las apps propias (p. ej. `0ifISz74ep.BasicProject` en el CLI). No hay `appControl` documentado para HDMI.
- **Listener de `VIDEOSOURCE`:** `addPropertyValueChangeListener` acepta propiedades, pero la página no confirma `VIDEOSOURCE`, y sí documenta que `BUILD` y `DEVICE_ORIENTATION` no disparan. `SOURCE_INFO` (5.5) figura en el enum sin interfaz descrita.
- **Qué pasa con `signal` y `getVideoResolution()` sin señal o con el cable desconectado**, y el comportamiento al cambiar la señal con la app abierta.
- **Interceptar Home, Power o Source.** Ver sección 5.
- **Apagar el panel y seguir detectando HDMI**, arrancar siempre en la app, desactivar Local Dimming: fuera de las páginas leídas.
- **Soporte Apple Silicon** del SDK: solo se menciona Intel.

## 9. Evidencia comunitaria (hipótesis para el QN90F)

Datos de código MIT de terceros, leídos por el orquestador; no los he verificado yo y no proceden de Samsung. No son evidencia sobre el QN90F: todo es **hipótesis** hasta probarlo en la TV.

| Proyecto | Commit y archivo | TV probada por su autor | Qué hace |
|---|---|---|---|
| Padthru (`github.com/labanmne/padthru`) | `026e1c0`, `tv/main.js` | Q70A, Tizen 6.0 | Llama a `setSource` y **después** a `show(MAIN, BEHIND)`; usa el objeto de fuente original de `VIDEOSOURCE`; espera 1,5 s tras cambiar para leer la señal; `getVideoResolution().frequency` llegaba en centésimas de Hz (lo normaliza si es mayor que 1000), aunque Samsung documenta Hz. |
| arn0-tv (`github.com/NelsonEU/arn0-tv`) | `b35c292`, `src/js/inputs.js` | Q70B, Tizen 6.5 | Para abrir un HDMI concreto en el visor nativo: `setSource(fuente)` y luego `launch("org.tizen.tv-viewer")`. |
| Prism (`github.com/shriram-ethiraj/prism`) | `c64920e`, `src/platform.ts` | Odyssey G70B | Mismo patrón `setSource` y `launch("org.tizen.tv-viewer")`. |

Estos proyectos y Skylight declaran `http://tizen.org/privilege/application.launch`, lo que coincide con la referencia oficial de Tizen (sección 2). Implicaciones, siempre como hipótesis:

- Orden `setSource` y luego `show` (el brief propone lo contrario; probar ambos).
- Normalizar `frequency` si la unidad es incierta y no asumir Hz sin medirlo.
- Dejar un margen antes de leer `signal` tras cambiar de fuente.
- `openNativeViewer` podría fijar antes el HDMI con `setSource`; esto responde en parte a la laguna de la sección 8 sobre tv-viewer, pero solo en TV de otros modelos.

## 10. Preguntas para la TV real

1. ¿`show(..., 'MAIN', 'BEHIND')` seguido de `setSource` (y al revés) muestra HDMI a pantalla completa en el QN90F? ¿`getRect` devuelve 1920x1080 o 3840x2160?
2. ¿`getSource('MAIN').signal` es `true`/`false` o `null` con el PC encendido, en reposo y desconectado? ¿Cambia sin llamar de nuevo?
3. ¿`getVideoResolution()` informa 3840x2160 y los Hz esperados (60, 120, 144, 165)? ¿Cambia el listener al cambiar de modo?
4. ¿Se puede registrar `Source`, `Info` u otras teclas con `registerKey`? ¿Llegan Home o Power a la app (no deberían)?
5. ¿`launch("org.tizen.tv-viewer")` funciona con solo `application.launch`, y a qué pantalla lleva?
6. ¿`getCapability("http://tizen.org/feature/platform.version")` devuelve "9.0" sin `system`? ¿Contiene el user agent la versión de Chromium?
7. ¿Qué ocurre con `hide()` y con la pulsación larga de Back?
8. ¿Se mantienen HDR, VRR y modo Juego dentro de TVWindow? (Gate P0-06, con el método A/B del brief.)
9. ¿En qué unidad llega `frequency` (Hz o centésimas de Hz)?
10. ¿Qué orden funciona, `setSource` y luego `show`, o al revés?
11. Tras `setSource` y `launch("org.tizen.tv-viewer")`, ¿el visor nativo conserva el HDMI fijado?
12. ¿El instalador del SDK y `tizen`/`sdb` funcionan en la Mac del propietario (Intel o ARM)?

## 11. Consecuencias para `contracts.ts`

El contrato ya recoge dos necesidades que surgieron al implementar el prototipo (commit "move window rect and screensaver control into the platform contract"):

- **`getWindowRect(): Promise<WindowRect>`**: devuelve `{ requested, effective }`. `requested` es el rectángulo del último `show()` correcto (`null` antes del primero) y `effective` lo que informa `tvwindow.getRect(..., 'px', 'MAIN')`. Sirve para la pregunta 1 de la sección 10: comprobar si la imagen llena la pantalla.
- **`disableScreenSaver(): Promise<void>`**: llama a `webapis.appcommon.setScreenSaver(SCREEN_SAVER_OFF)` (sección 2). Si falta `webapis` o `appcommon`, rechaza con `not-supported`.

Observaciones que siguen vigentes:

- `onVideoChange` solo puede apoyarse en el listener de resolución. Para señal y fuente activa, el adaptador debe hacer polling moderado.
- `openNativeViewer(id?)` requiere `application.launch` en `config.xml`.
- `DeviceInfo.chromiumVersion` no tiene API documentada; el adaptador parsea `Chrome/<n>` del user agent y devuelve `null` si no aparece (hipótesis hasta verlo en la TV). `model` y `firmware` salen de `productinfo`.
- Opcional, aún no incluido: `VideoInfo` podría incluir `aspectRatio` (la API lo da) y `DeviceInfo` el `PANEL` (ancho y alto). No es necesario en P0.
- `PlatformErrorCode` no tiene código para `NotFoundError` ni `TypeMismatchError`; el mapeo propuesto de la sección 4 los absorbe en `not-supported` y `unknown`.
- Los permisos que declara hoy `config.xml` son `tv.window`, `application.launch` y `productinfo` (sección 3).
