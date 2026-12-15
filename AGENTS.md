# Reglas del repositorio

Fuente de verdad del producto: [docs/product.md](docs/product.md). Los ADR de [docs/decisions/](docs/decisions/) prevalecen sobre el brief cuando lo modifican.

## Fase actual

**P0, prueba de viabilidad.** No se implementan funciones P1 o P2 ni una interfaz compleja antes de superar el gate P0-06.

## Principios

1. HDMI directo mediante `tizen.tvwindow`. Nunca captura, streaming, canvas ni reproducción de vídeo HTML.
2. Offline: sin red, telemetría ni CDN en tiempo de ejecución.
3. Solo APIs públicas y permisos mínimos. Cada permiso se justifica en `docs/api-research.md`.
4. El usuario siempre puede volver a la TV nativa. No se interceptan Home ni Power.
5. No se inventan resultados de hardware. Resolución y Hz de la API describen la señal, no el panel.

## Etiquetas de evidencia

Todo resultado lleva una: `documentado`, `probado en mock`, `probado en hardware`, `hipótesis` o `no soportado`. Un éxito en navegador o emulador no es un éxito en la TV.

## Roles

| Rol del brief | Quién | Archivos |
|---|---|---|
| A0 Tech Lead | Orquestador | `AGENTS.md`, `docs/backlog.md`, `docs/decisions/`, `app/src/platform/contracts.ts` |
| A1 Investigación | Orquestador y `documenter` | `docs/api-research.md` |
| A2 Plataforma, A4 UI, A5 Core | `developer` | `app/src/` |
| A6 Build | `developer` | `app/config.xml`, `scripts/`, `.github/`, configuración raíz |
| A3 QA | `tester` | `tests/`, `docs/test-matrix.md`, `docs/hardware-validation.md` |

Las pruebas en la TV las ejecuta el propietario.

## Forma de trabajo

- Documentación en español. Código, comentarios y commits en inglés.
- Rama por tarea y PR pequeño. Dos agentes no editan el mismo archivo a la vez.
- `contracts.ts` solo cambia con aprobación del orquestador.
- `tizen-adapter.ts` es el único archivo que accede a los globales `tizen` y `webapis`.
- El mock solo se usa en navegador. En la TV, un fallo de la API real se muestra; nunca se sustituye por el mock.
- Antes de entregar: `npm run typecheck`, `npm run lint`, `npm test` y `npm run build`.
- Cada entrega indica: ID, archivos, decisiones, comandos con su resultado real, limitaciones y siguiente paso.

## Privacidad: el repositorio es público

Nunca se suben certificados, contraseñas, IP de la red, DUID, números de serie ni emails personales, tampoco en logs o capturas. La configuración local va en `.env.local` y la evidencia en bruto en `evidence/`, ambos ignorados por git.
