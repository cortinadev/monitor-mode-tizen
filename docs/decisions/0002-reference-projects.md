# ADR 0002: proyectos de referencia

- Estado: aceptado. El reparto por áreas lo fijó el propietario
- Fecha: 15-12-2026

## Decisión

Cada área parte de un proyecto existente. Los cuatro usan licencia MIT.

| Área | Proyecto (commit revisado) | Probado por su autor en | Fase |
|---|---|---|---|
| Implementación HDMI y pruebas de rendimiento | [Padthru](https://github.com/labanmne/padthru) (`026e1c0`) | Q70A 2021, Tizen 6.0 | P0 |
| Navegación con el mando y gestión de entradas | [Prism](https://github.com/shriram-ethiraj/prism) (`c64920e`) | Odyssey G70B | P0 mínimo, P1 completo |
| Detección de fuentes y diagnóstico | [arn0-tv](https://github.com/NelsonEU/arn0-tv) (`b35c292`) | Q70B, Tizen 6.5 | P0 |
| Arranque automático y ciclo de vida | [Skylight](https://github.com/SaudSatopay/skylight-tizen) (`f21e8e4`) | UE86AF 2025, Tizen 9.0 | Ciclo de vida P0/P1; arranque P2 |

Ninguno está probado en la QN90F. Sus resultados son `hipótesis` hasta repetirlos en ella.

## Qué se adopta

**Padthru**
- Orden `setSource` y después `show(MAIN, BEHIND)`, con el objeto de fuente original. El brief proponía el orden inverso, que queda como alternativa.
- `frequency` puede llegar en centésimas de Hz: se normaliza si es mayor que 1000, y el diagnóstico muestra también el valor en bruto.
- Leer la señal con un margen tras el cambio (su autor usa 1,5 s).
- Método de latencia con un cronómetro en dos pantallas. Su resultado publicado (~67 ms en nativo y ~75 ms en la app, tres fotos por modo) no permite descartar una penalización de un fotograma a 165 Hz. Su autor declara 4K a 120 Hz con HDR; no menciona 165 Hz ni VRR.

**Prism**
- Normalizar teclas por `keyCode`, con Volver en 10009.
- Activar al soltar la tecla, para que mantenerla pulsada no repita la acción.
- Volver a consultar las entradas antes de cada cambio y reconciliar el estado en `visibilitychange`.
- No se adopta el registro de la tecla Home: la reserva el brief para el sistema.

**arn0-tv**
- Timeout en todas las llamadas a la plataforma (su autor usa 8 s).
- Plan alternativo del gate: `setSource(fuente)` y después `launch('org.tizen.tv-viewer')` para abrir un HDMI concreto en el visor nativo. Prism hace lo mismo.

**Skylight**
- Pausar temporizadores al ocultarse y reconciliar al volver.
- Reanudar la app sin recargarla si ya estaba abierta.

## Arranque automático: conflicto con el brief

Skylight documenta que, en su TV con Tizen 9, ningún mecanismo local arranca una app instalada manualmente tras un corte de corriente. `on-boot` no tuvo efecto. Lo consigue con reglas de SmartThings en la nube, y el brief excluye SmartThings y las dependencias cloud.

Por tanto, en P2:
1. Se prueban primero las opciones locales de la QN90F, como reanudar tras la suspensión o la última app abierta.
2. Las reglas de SmartThings solo se consideran si el propietario acepta expresamente esa excepción. Serían opcionales y externas a la app.

## Uso del código

Se reimplementa con nuestros contratos. Si se copia una parte sustancial, se conserva su copyright y la licencia MIT en `THIRD_PARTY_NOTICES.md`. No se reutilizan iconos, marcas ni fondos.
