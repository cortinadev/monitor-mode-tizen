# Monitor Mode for Samsung Tizen

Aplicación para televisores Samsung (Tizen) que muestra una entrada HDMI a pantalla completa y permite cambiar de entrada con el mando, para usar la TV como monitor de ordenador.

> **Estado: fase P0, prueba de viabilidad.** La paridad con la entrada HDMI nativa (4K a 165 Hz, VRR, HDR, 4:4:4 y latencia) **no está verificada**. No uses este proyecto dando por hecho que conserva esas prestaciones.

Es un proyecto independiente, sin relación con Samsung.

## Puesta en marcha en la TV

Guía paso a paso, desde cero hasta ver el HDMI en la app: [docs/tv-setup.md](docs/tv-setup.md). Los scripts de la TV no están probados todavía con el SDK real.

## Desarrollo

Requiere Node.js (versiones en `engines` de `package.json`).

```sh
npm install        # dependencias
npm run dev        # servidor de desarrollo en el navegador, con la TV simulada
npm run typecheck  # tipos
npm run lint       # estilo
npm test           # pruebas
npm run build      # compila y verifica dist/
```

En el navegador de escritorio la app usa una TV simulada (mock), que solo prueba la lógica y la interfaz: **no es evidencia de que funcione en la TV**. Se puede forzar un fallo con `?mock=` y una lista de escenarios separados por comas, por ejemplo `http://localhost:5173/?mock=no-signal,setsource-fail` (el puerto lo muestra `npm run dev`):

| Escenario | Simula |
|---|---|
| `no-signal` | La entrada activa no tiene señal |
| `signal-null` | La TV no informa de la señal (`desconocida`) |
| `setsource-fail` | `setSource` falla |
| `timeout` | `setSource` no responde |
| `no-inputs` | Ninguna entrada HDMI conectada |
| `show-first` | `setSource` falla hasta que se llama a `show()` |

Un nombre desconocido se avisa en el registro de eventos. Con **Escape** como Volver y las flechas y Enter, se maneja como el mando. En la TV el mock nunca se usa: un fallo de la API real se muestra.

Comandos para la TV (`npm run tv:check`, `tv:package`, `tv:install`, `tv:run`, `tv:debug`, `tv:uninstall`): ver la guía.

## Documentación

- [Puesta en marcha en la TV](docs/tv-setup.md)
- [Brief de producto y arquitectura](docs/product.md)
- [Referencia de APIs](docs/api-research.md)
- [Backlog y estado](docs/backlog.md)
- [Decisiones](docs/decisions/)
- [Reglas para agentes y colaboradores](AGENTS.md)

## Licencia

[MIT](LICENSE)
