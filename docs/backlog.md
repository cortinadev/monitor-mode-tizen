# Backlog

Estados: `pendiente`, `en curso`, `bloqueado`, `hecho`.

## P0: viabilidad

| ID | Entrega | Responsable | Depende de | Aceptación | Estado |
|---|---|---|---|---|---|
| P0-00 | Repositorio, reglas y contrato de plataforma | Orquestador | — | Repo público sin datos privados | hecho |
| P0-01 | Auditoría de APIs y permisos | Orquestador, `documenter` | — | Firmas, permisos, fuentes y límites documentados | hecho |
| P0-02 | Build, empaquetado y despliegue | `developer`, propietario | — | `.wgt` firmado e instalado, o bloqueo documentado | en curso: build y scripts integrados; falta firmar e instalar en la TV |
| P0-03 | HDMI transparente y cambio de entrada | `developer`, `tester` | P0-01, P0-02 | Imagen real en la TV, selector mínimo, manejo de errores | en curso: `probado en mock`; falta la TV |
| P0-04 | Protocolo A/B | `tester` | — | Matriz reproducible y plan de medición | hecho |
| P0-05 | Paridad en la TV | Propietario, `tester` | P0-02, P0-03, P0-04 | Resultados con evidencia e incertidumbre | pendiente |
| P0-06 | Gate | Orquestador, propietario | P0-05 | ADR con GO provisional, CONDICIONAL o NO-GO | pendiente |

## P1: MVP

Bloqueado hasta P0-06. Alcance en [product.md](product.md), secciones 3 y 8.
