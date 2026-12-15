# Guía de puesta en marcha en la TV

Para el propietario: desde una Mac sin Java ni SDK hasta ver una entrada HDMI dentro de la app, en la QN90F.

> **Estado de la guía.** Los pasos de Samsung se han contrastado con sus páginas oficiales (consultadas el 15-12-2026, ver [Fuentes](#fuentes)). Los comandos `npm run tv:*` están leídos del código, pero **ningún paso se ha probado con el SDK real ni con la TV**: `scripts/tv.sh` está marcado como no probado. Lo que no esté confirmado lleva la etiqueta **(no probado)**. Si un paso falla o no coincide con lo que ves, anótalo: es información útil para corregir esta guía.

> **Privacidad: el repositorio es público.** No pegues aquí ni en ningún issue o PR tu IP, el DUID, el número de serie de la TV, contraseñas o certificados. El panel de diagnóstico muestra el modelo, no el número de serie, pero las fotos de los menús de la TV pueden mostrarlos: recórtalas o evítalas. Guarda las fotos en `evidence/` (git lo ignora).

## 0. Qué vas a necesitar

- Mac con Apple Silicon y [Homebrew](https://brew.sh). Node.js con la versión de `engines` de `package.json` (`node -v` para comprobarlo).
- La QN90F, encendida, en la **misma red** que la Mac y con el último firmware.
- Una cuenta de Samsung (paso 3).
- Un PC con Windows como alternativa si el SDK no funciona en la Mac (ver el aviso del paso 2).

Orden de trabajo: 1 JDK, 2 Tizen Studio, 3 cuenta, 4 Developer Mode, 5 conectar la TV, 6 certificado, 7 `.env.local`, 8 instalar y ejecutar, 9 primera ejecución.

## 1. Java (JDK 17)

```sh
brew install --cask temurin@17
```

Pide la contraseña de administrador de la Mac. Comprueba con `java -version`. Samsung exige JDK 1.8 o superior; 17 cumple. Si Tizen Studio se cuelga en macOS, Samsung recomienda actualizar el JDK.

## 2. Tizen Studio y extensiones

1. Descarga Tizen Studio 6.1 desde `download.tizen.org` y ejecuta el instalador. La ruta por defecto es `~/tizen-studio`: si eliges otra, tendrás que ponerla en `TIZEN_STUDIO_HOME` (paso 7).
2. Al terminar, abre el **Package Manager** y, en la pestaña **Extension SDK**, instala:
   - **TV Extensions** 9.0 o superior (la QN90F es Tizen 9.0 según `docs/api-research.md`, sección 7).
   - **Samsung Certificate Extension** 2.0.73 o superior. Con versiones anteriores no se pueden crear certificados desde septiembre de 2025.
3. En el Package Manager, comprueba que también está el paquete **Web CLI**: es el que aporta el comando `tizen` que usan los scripts (`docs/api-research.md`, sección 6).

> **Aviso: Apple Silicon no está confirmado.** Los requisitos oficiales del SDK solo mencionan macOS "on Intel-based hardware". No hay confirmación de que Tizen Studio 6.1 y sus extensiones funcionen en una Mac con chip Apple **(no probado)**. Si el instalador o el Package Manager fallan, las alternativas son:
>
> - La extensión oficial de Tizen para VS Code (`docs/product.md`, sección 6 la menciona; no está comprobado que cubra el CLI `tizen`/`sdb` ni los certificados de Samsung en Mac).
> - Hacer los pasos 2, 5, 6 y 8 en el PC con Windows. Los scripts `tv:*` son de bash para macOS; en Windows se usarían los mismos comandos `tizen` y `sdb` a mano (`docs/api-research.md`, sección 6).
>
> El emulador de TV no sirve para esto: exige VT-x (Intel) y no valida HDMI.

## 3. Cuenta Samsung

Necesitas una cuenta de Samsung (la misma que usarás para iniciar sesión en el Certificate Manager). Si no tienes, créala en `developer.samsung.com`. No hace falta publicar nada: es para firmar la app para tu TV.

## 4. Developer Mode en la TV

Con el mando de la TV (pasos de Samsung, [Fuentes](#fuentes)):

1. Abre **Smart Hub** y entra en el panel **Apps**.
2. Baja hasta **App Settings**.
3. En la ventana que se abre, escribe **12345** con el mando o con el teclado numérico en pantalla.
4. En el aviso de Developer Mode, pon **Developer mode** en **On**.
5. En el campo de IP escribe la **IP de la Mac** y pulsa **OK**. Para saberla, normalmente: `ipconfig getifaddr en0` (Wi-Fi; en Ethernet puede ser otra interfaz).
6. **Reinicia la TV** (apágala del todo y enciéndela).
7. Al volver a abrir el panel **Apps** debe aparecer "Develop Mode" arriba.

La IP de la Mac debe seguir siendo la misma: si tu router se la cambia, repite el paso 5. Para evitarlo, reserva esa IP en el router.

## 5. Conectar la TV desde Tizen Studio

1. Anota la IP de la TV: en la propia TV, en los ajustes de red, o en la lista de dispositivos del router.
2. En Tizen Studio: **Tools > Device Manager**.
3. **Remote Device Manager**, pulsa **+** y rellena nombre, IP de la TV y puerto (por defecto `26101`, el mismo de `.env.example`). **Add**.
4. Selecciona la TV en la lista y pon **Connection** en **On**.
5. Si el Device Manager lo ofrece, marca la TV como **Permit to install applications** (el CLI lo exige según `docs/api-research.md`, sección 6). Si no ves la opción, sigue y vuelve aquí solo si la instalación falla **(no probado)**.

Si en el paso 6 usas el botón **+** junto al dispositivo para rellenar el DUID, la TV debe estar conectada aquí.

## 6. Certificado

La app debe estar firmada con un certificado que incluya el DUID de tu TV.

1. **Tools > Certificate Manager**. Si aparece "Migration for Certificate Profile", pulsa **Cancel**.
2. Pulsa **+**, elige **Samsung**, luego **TV**, y **Next**.
3. Pon un nombre al perfil. Será tu `TIZEN_CERT_PROFILE`. Evita datos personales en el nombre.
4. **Create a new author certificate**, rellena los datos que pide e inicia sesión con tu cuenta Samsung.
5. **Backup path**: elige una carpeta **fuera del repositorio** (por ejemplo un directorio privado de tu Mac o un gestor de contraseñas). Samsung avisa: guarda la copia en un lugar seguro, porque una actualización debe firmarse con el mismo certificado de autor o se tratará como otra app.
6. **Create a new distributor certificate**. Elige el nivel de privilegio **Public**: todos los privilegios de `app/config.xml` son de nivel público (`docs/api-research.md`, sección 2). La página de Samsung no indica qué nivel elegir **(no probado)**.
7. Añade el **DUID** de la TV: con **+** junto al dispositivo conectado en la lista, o a mano. En la TV, según Samsung: **Menu > Support > Contact Samsung > Unique Device ID** (los nombres en español pueden variar). No lo copies a ningún archivo del repo.
8. **Finish**.

El DUID, el `.p12` y las contraseñas no se suben nunca al repositorio. `.gitignore` ya excluye `*.p12`, `.env.*`, `author-signature.xml` y similares, pero eso no sustituye a tu cuidado.

## 7. Configuración local: `.env.local`

En la raíz del repo:

```sh
cp .env.example .env.local
```

Edita `.env.local` (git lo ignora) y sustituye los valores de ejemplo:

| Variable | Qué poner |
|---|---|
| `TV_IP` | IP de la TV. El valor de ejemplo (`192.0.2.x`) es rechazado a propósito. |
| `TV_SDB_PORT` | `26101`, salvo que lo hayas cambiado. |
| `TIZEN_CERT_PROFILE` | El nombre del perfil del paso 6. |
| `TIZEN_STUDIO_HOME` | Solo si no instalaste en `~/tizen-studio` ni tienes `tizen` y `sdb` en el `PATH`. |

Una `KEY=VALUE` por línea. Una variable ya definida en el entorno tiene prioridad sobre el archivo. Los scripts nunca imprimen la IP de la TV: la sustituyen por `<TV_IP>` en sus mensajes, así que sus logs se pueden compartir.

Después:

```sh
npm install
npm run tv:check
```

`tv:check` solo informa, no cambia nada: comprueba `.env.local`, que existan `tizen` y `sdb`, que el perfil de certificado figure en `tizen security-profiles list` y el ID de la app. Si algo falta, indica el qué.

## 8. Instalar y ejecutar

Los comandos, leídos de `package.json` y `scripts/tv.sh`:

| Comando | Qué hace |
|---|---|
| `npm run tv:check` | Informa de lo que falta. No cambia nada. |
| `npm run tv:connect` | Conecta `sdb` a la TV y verifica que `sdb devices` la lista en estado `device`. |
| `npm run tv:package` | Hace `npm run build` y firma el resultado en `build/MonitorMode.wgt`. |
| `npm run tv:install` | Se conecta e instala `build/MonitorMode.wgt` (exige `tv:package` antes). |
| `npm run tv:run` | Se conecta y lanza la app instalada. |
| `npm run tv:debug` | Lanza la app con Web Inspector y reenvía su puerto a `localhost`. |
| `npm run tv:uninstall` | Desinstala la app de la TV. |

Primera vez, en orden:

```sh
npm run tv:check
npm run tv:package
npm run tv:install
npm run tv:run
```

`tv:install`, `tv:run`, `tv:debug` y `tv:uninstall` se conectan solos; `tv:connect` sirve para comprobar la conexión por separado. Si `tv:package` pide la contraseña del certificado, escríbela en la terminal. Con la TV encendida también puedes abrir la app desde el panel **Apps**.

**Todos estos comandos están sin probar con el SDK real** (`scripts/tv.sh` lo declara en su cabecera). Si uno falla, el mensaje de error del script sugiere el siguiente paso; una causa probable es `.env.local` o el estado de `sdb devices`. Para ver `tv:debug` en Chrome, Samsung avisa de que las versiones recientes pueden no funcionar con el inspector de la TV y puede hacer falta un Chromium antiguo.

### Volver a la TV nativa y desinstalar

La app no intercepta Home ni Power, así que **siempre tienes salida**:

- **Home** o **Power** del mando: la TV los gestiona ella (`AGENTS.md`, principio 4).
- Desde la app: con el menú oculto, **Volver** abre "¿Salir de Monitor Mode?" con tres opciones: **Seguir**, **Abrir TV nativa** y **Salir**. "Abrir TV nativa" selecciona la entrada actual y lanza el visor de TV; a qué pantalla llega es una pregunta abierta de la primera ejecución.
- Para quitarla: `npm run tv:uninstall`. Si falla, Samsung indica desinstalarla desde el panel **Apps** de la TV (error "1009 : App uninstall fail" en su página).
- Para dejar la TV como antes del todo: desinstala la app y pon **Developer mode** en **Off** en el mismo menú del paso 4, con reinicio **(no probado)**.

## 9. Primera ejecución

La app se abre sobre el vídeo. Mientras todo va bien, el menú se oculta solo a los 5 segundos.

### Cómo abrir el panel de diagnóstico

1. Pulsa **OK** para abrir la lista de entradas.
2. Baja con **▼** hasta la última fila, **Diagnóstico: mostrar fijo**, y pulsa **OK**. El panel queda fijo en pantalla.
3. Repite para ocultarlo (la fila pasa a **Diagnóstico: ocultar**).

### Lista corta

Con el PC encendido y conectado a un HDMI de la TV:

1. ¿Aparece el HDMI del PC en pantalla completa y sin bordes? (La línea de estado dice `HDMI n · señal presente`.)
2. ¿El panel dice `Estado: mostrando entrada`? Si no, anota el título rojo y el detalle.
3. Cambia de entrada: **OK**, elige otra y **OK**. Debe indicar `Cambiando a HDMI n…` y luego mostrarla.
4. Desconecta el cable o apaga el PC y observa **Señal**. Vuelve a conectarlo.
5. Pulsa **Volver** con el menú oculto: ¿sale "¿Salir de Monitor Mode?"? Prueba **Abrir TV nativa** y luego abre otra vez la app desde **Apps**.
6. Pulsa alguna tecla extra (Info, Tools, Source) y mira **Últimos eventos**: las que la app no usa se registran como `Tecla no gestionada: keyCode …`.

### Qué anotar del panel (una foto basta)

Una foto con el panel fijo recoge casi todo. Estas son las filas, con los textos exactos de la interfaz, y la pregunta de `docs/api-research.md`, sección 10, que responden:

| Fila del panel | Qué anotar | Pregunta |
|---|---|---|
| **Plataforma** | Debe poner `tizen`. Si pone "simulación", no es la TV. | 12 |
| **Estado** | `mostrando entrada`, `error`, `sin entrada`... Añade "(app oculta)" si está suspendida. | 1 |
| **Orden usado** | `setSource → show` o `show → setSource`: el que funcionó. | 10 |
| **Rect. pedido** / **Rect. efectivo** | Lo que se pidió a `show()` y lo que devuelve `getRect`. Compara con **Viewport HTML**. | 1 |
| **Viewport HTML** | Tamaño de la página y escala (`@1x`, `@2x`...). | 1 |
| **Señal** | `presente`, `ausente` o `desconocida`, con "(leída hace N s)". Prueba con el PC encendido, en reposo y con el cable fuera. | 2 |
| **Resolución** | Ancho por alto de la señal. Esperado 3840×2160. | 3 |
| **Frecuencia** | Hz y el valor "(bruto N)". Si el bruto es 100 veces el normalizado (por ejemplo 16500 y 165), la TV da centésimas. | 3, 9 |
| **Tizen** | Debe ser 9.0 (`no disponible` si falla). | 6 |
| **Chromium** | Versión leída del user agent, o `no disponible`. | 6 |
| **Modelo**, **Firmware** | Modelo y versión (no el número de serie). Si ponen `no disponible`, revisa **Últimos eventos**. | 6, 12 |
| **Salvapantallas** | `desactivado (la TV aceptó la llamada)` o `no desactivado: …`. | (nueva) |
| **App** | Versión y fecha de build. | (registro) |
| **Últimos errores** y **Últimos eventos** | Todo lo que no esté vacío. | todas |

La propia nota del panel lo recuerda: **resolución y Hz son los de la señal HDMI según la API, no la frecuencia real del panel.** No los interpretes como rendimiento.

### Lo que el panel no responde

Se comprueba a mano y se anota con la etiqueta `probado en hardware`:

- **4**: si se puede registrar Source/Info u otras teclas, y si Home o Power llegan a la app. La app no registra ninguna tecla; solo observa cuáles le llegan (paso 6 de la lista corta).
- **5 y 11**: a qué pantalla lleva **Abrir TV nativa** y si el visor conserva el HDMI.
- **7**: qué ocurre al ocultar la app y con una pulsación larga de **Volver** (la TV la termina; no se debe registrar).
- **8**: HDR, VRR, modo Juego y 165 Hz dentro de la app. Eso es el gate P0-06 con el método A/B de `docs/product.md`, sección 7, no esta guía.

Los resultados van en [hardware-validation.md](hardware-validation.md), con su etiqueta de evidencia. No inventes valores que no hayas visto.

## Problemas habituales

Solo los que se pueden respaldar con el código o con la documentación oficial.

| Síntoma | Causa y qué hacer | Respaldo |
|---|---|---|
| `tv:*`: "Tizen Studio CLI 'tizen' not found" | No está en el `PATH` ni en `~/tizen-studio`. Instala el paquete Web CLI o fija `TIZEN_STUDIO_HOME` en `.env.local`. | `scripts/tv.sh` |
| "TV_IP still has the example value" | No has cambiado el `.env.local` de ejemplo. | `scripts/tv.sh` |
| "The TV is not connected through sdb" | TV apagada, otra red, Developer Mode sin activar, o IP de la Mac distinta de la del paso 4 (reinicia la TV tras cambiarla). Estado `unauthorized` u `offline`: la TV no aceptó la Mac. | `scripts/tv.sh`, guía de Samsung |
| "1010 : App install fail" | Fallo de firma: revisa el certificado (que incluya el DUID de esta TV) y vuelve a intentarlo. | página de Samsung "TV Device" |
| La instalación falla con la app ya instalada | Un certificado de autor distinto del de la copia instalada: `npm run tv:uninstall` y reinstala. | `scripts/tv.sh` |
| "1013 : App run fail" | Reintenta o reinicia la TV. | página de Samsung "TV Device" |
| "You are not an authorized user!" / "Null Pointer" | Firmware o SDK antiguos: actualiza ambos. | página de Samsung "TV Device" |
| Tizen Studio se cuelga en macOS | Actualiza el JDK. | página de Samsung "TV Device" |
| No se puede crear el certificado | Samsung Certificate Extension anterior a 2.0.73: actualízala. | página de instalación de Samsung |
| Instalar por USB | Ya no se admite. Solo red. | página de Samsung "TV Device" |
| Pantalla de error al arrancar: "La app no puede usar las APIs de la TV" | La app está en la TV pero no existe el global `tizen`. En la TV nunca se usa el mock. | `app/src/main.ts` |
| Error de permiso (`permission-denied`) | Falta un privilegio en `config.xml` o el certificado no los cubre. | `docs/api-research.md`, sección 4 |
| **Modelo** y **Firmware** `no disponible` | `webapis.js` no se cargó o `productinfo` no está disponible; el resto de la app sigue funcionando. | `app/config.xml`, `tizen-adapter.ts` |
| **Salvapantallas** `no desactivado: …` | La llamada falló. Samsung indica que, si "Auto Protection Time" está desactivado en la TV, la llamada no tiene efecto. | página de Samsung "Setting Screensaver" |
| No sale el puerto de `tv:debug` | Algunos firmwares necesitan un argumento de tiempo (`sdb shell 0 debug <id> 300`); es uso de la comunidad, sin probar. | `scripts/tv.sh` |

## Fuentes

Páginas de `https://developer.samsung.com/smarttv/develop/`, consultadas el 15-12-2026:

- `getting-started/using-sdk/tv-device.html`: Developer Mode, Device Manager, errores.
- `getting-started/setting-up-sdk/creating-certificates.html`: perfil de certificado, DUID, copia de seguridad.
- `getting-started/setting-up-sdk/installing-tv-sdk.html`: Tizen Studio, TV Extensions, Samsung Certificate Extension 2.0.73.
- `guides/fundamentals/setting-screensaver.html` y `api-references/samsung-product-api-references/appcommon-api.html`: salvapantallas.
- `tools/prerequisites.html`: requisitos de macOS (solo Intel).

La versión 6.1 de Tizen Studio y los números de versión de TV Extensions vienen del encargo del propietario y de `docs/api-research.md`, no de estas páginas, que no los fijan.
