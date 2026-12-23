# Órbita Cero

Arena espacial 2D para dos pilotos, inspirada en los controles y la exploración
de DarkOrbit. Los gráficos y sonidos del juego son propios. Este repositorio
respalda la edición Phaser, no la edición Canvas original.

[Architecture, diagrams, and references (English)](docs/README.md) · [PvE in Celdas](docs/cells-pve.md)

## Jugar en local

Con Node.js 24 o posterior:

```sh
npm run dev
```

Abre http://127.0.0.1:4173. No hay dependencias de npm que instalar. Para jugar solo
o entre dos pestañas del mismo perfil, también puedes servir `dist/` como sitio
estático en localhost. Busca **Menú → Abrir segunda pestaña**.

- Clic o toque en el sector o en el radar: traza una ruta que rodea asteroides.
  El marcador ámbar señala un destino ajustado al borde de una roca.
- Mantén pulsado y arrastra para pilotar manualmente.
- Clic o toque en el enemigo: fija o suelta el blanco. Doble clic o toque:
  activa el láser continuo. También puedes usar **Láser** o la tecla Ctrl.
- Abate al dron, recoge el núcleo y llévalo a la estación. Usa el portal
  para viajar al otro sector después de entregar el núcleo.

## Dos dispositivos

**Jugar en red → Conexión manual** intercambia ofertas y respuestas WebRTC sin
un servidor de señalización. Ambos dispositivos necesitan acceder al juego y
poder conectarse directamente, normalmente en la misma Wi-Fi. No incluye TURN.

El modo de enlace permanente usa un Worker y D1 para presencia y negociación.
La autoridad de la partida sigue en el navegador anfitrión. El progreso se
guarda en ese navegador, no en el Worker. `npm run dev` usa SQLite en memoria y
una identidad de prueba; no expongas ese servidor a Internet. En producción
el Worker requiere un proveedor de identidad confiable que inyecte el encabezado
de identidad; no debe aceptar un valor enviado por el cliente.

## Vuelo por Celdas (beta)

En el hangar selecciona **Jugar en Celdas**, crea un vuelo y abre el enlace en
la segunda pestaña. En local, `npm run dev` proporciona la señalización y
una identidad de prueba. Este modo admite dos pilotos y no modifica el
progreso del modo normal.

- `dist/cells/pve/domain/`: perfiles, comportamiento, navegación y combate PvE.
- `dist/cells/pve/adapters/`: serialización y validación del estado en red.
- `dist/cells/cells-pve.mjs`: une la simulación y la réplica de cada celda.

## Código y pruebas

```sh
npm test
npm run build
```

- `dist/game.js`: entrada, controles y HUD.
- `dist/phaser-arena.js`: presentación con Phaser 4.3.0. Su licencia MIT está
  en `dist/vendor/phaser-LICENSE.md` y corresponde a Phaser.
- `dist/sim.js`, `dist/nav.js`, `dist/world.js`: reglas, rutas y sectores.
- `worker/`, `drizzle/`: señalización y migración de la base.
- `tools/synthesize.py`: generación de efectos de sonido.

Para restaurar en ChatGPT Sites, añade el identificador de **tu** proyecto a
`.openai/hosting.json` y aprovisiona el binding D1 `DB` antes de publicar.
Este respaldo no contiene partidas, datos de jugadores ni la configuración
privada de la instancia desplegada.

## Ship design and capability profiles

- [Concept art, turnarounds and editable 3D ships](art/ships/README.md)
- [Ship capability profiles](docs/ship-capabilities.md)

## Equipamiento en Celdas

Cada núcleo entregado da 50 créditos de juego. En la estación puedes reforzar el escudo por 50 o potenciar el arma por 100. El amplificador aumenta un 25 % el daño por disparo, sin reducir el ciclo. Cada piloto conserva su propio saldo y módulos en el vuelo. Consulta [las reglas del sistema](docs/cells-economy.md).

## Contrato cooperativo: rescate escoltado

El piloto que interrumpe una amenaza real contra quien transporta un núcleo recibe 25 créditos. El transportista cobra 75 al entregarlo. El rescate sin escolta sigue pagando 50 créditos; un mismo núcleo no puede pagar dos escoltas. [Reglas y pruebas](docs/cells-economy.md).

El vuelo en Celdas puede iniciarse con un solo piloto, con ambas celdas
activas, enemigos, economía y recuperación del vuelo. El segundo piloto es
opcional y se incorpora al vuelo existente mediante **Invitación**.
