# ADR 0001: alcance de P0 y criterio del gate

- Estado: aceptado por el propietario
- Fecha: 15-12-2026

## Contexto

El brief pide demostrar la paridad HDMI antes de construir el producto. El instrumento disponible es un iPhone 14 Pro a 240 fps, con una resolución de unos 4,17 ms por fotograma. No permite certificar el objetivo de 1 ms de la sección 7.

## Decisión

Se añade el resultado **GO provisional** a los del brief:

| Resultado | Condición |
|---|---|
| GO provisional | Se mantienen 4K165, VRR, HDR y 4:4:4, y no se detecta penalización de un fotograma (6,06 ms a 165 Hz). La latencia se publica como "provisional, medida a 240 fps" |
| CONDICIONAL | Falta evidencia en algún modo relevante. Solo se permiten experimentos |
| NO-GO | Se pierde algún modo o hay una penalización clara. Se prueba un selector que delega en `org.tizen.tv-viewer` |

Otras decisiones: Tizen Studio como SDK, TypeScript sin framework, repositorio público con licencia MIT.

## Consecuencias

- P1 puede avanzar sin medidor dedicado, pero ningún documento puede afirmar paridad de latencia.
- Si más adelante hay un medidor, se repite la prueba y se revisa este ADR.
