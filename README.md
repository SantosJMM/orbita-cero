# Órbita Cero

Arena espacial 2D para el navegador, inspirada en los controles y la exploración
de DarkOrbit. El juego principal admite hasta 64 pilotos en el mismo mapa; las salas privadas, dos. Los gráficos y sonidos del juego son propios. Este repositorio
respalda la edición Phaser, no la edición Canvas original.

[Architecture, diagrams, and references (English)](docs/README.md) · [PvE in Celdas](docs/cells-pve.md)

## Jugar en local

Con Node.js 24 o posterior:

```sh
npm run dev
```

Abre http://127.0.0.1:4173. No hay dependencias de npm que instalar. Crea tu
piloto y pulsa **Jugar**.

- Clic o toque en el sector o en el radar: traza una ruta que rodea asteroides.
  El marcador ámbar señala un destino ajustado al borde de una roca.
- Mantén pulsado y arrastra para pilotar manualmente.
- Clic o toque en el enemigo: fija o suelta el blanco. Doble clic o toque:
  activa el láser continuo. También puedes usar **Láser** o la tecla Ctrl.
- Derriba drones y recoge sus núcleos. Caben 8 en la bodega y se venden juntos
  en la estación; cuantos más llevas, más lento vuelas. Usa el portal para
  viajar al otro sector con la bodega vacía.

## Dos dispositivos

**Jugar en red → Conexión manual** intercambia ofertas y respuestas WebRTC sin
un servidor de señalización. Ambos dispositivos necesitan acceder al juego y
poder conectarse directamente, normalmente en la misma Wi-Fi. No incluye TURN.

El modo de enlace permanente usa un Worker y D1 para presencia y negociación.
En estas salas, la autoridad de la partida sigue en el navegador anfitrión y el
progreso se guarda en ese navegador, no en el Worker. `npm run dev` usa SQLite en memoria y
una identidad de prueba; no expongas ese servidor a Internet. En producción
el Worker requiere un proveedor de identidad confiable que inyecte el encabezado
de identidad; no debe aceptar un valor enviado por el cliente.
[Cómo comprobarlo](docs/architecture.md#identity-header).

## El juego: vuelo por Celdas

El hangar muestra tu nave, tus créditos y tus módulos, y te deja comparar las tres naves. Pulsa **Jugar**, elige tu arma e inicia el vuelo. Puedes volar solo o
compartir la invitación. Admite hasta 64 pilotos, que no necesitan cuenta: cada navegador
guarda la clave de su piloto. Quien creó el vuelo decide las solicitudes y
puede retirar pilotos desde **Invitación → Pilotos en el vuelo**. Este
progreso es independiente del de las salas de dos pilotos.

Un navegador simula el vuelo y otro puede relevarlo, porque el Worker guarda en
D1 la última copia del estado. [Funcionamiento y límites](docs/cells-multiplayer.md).

- `dist/cells/multi/`: vuelos compartidos, transporte y formato del estado guardado.
- `dist/cells/pve/domain/`: perfiles, comportamiento, navegación y combate PvE
  (jugador contra entorno, *Player versus Environment*).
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
- `worker/`, `drizzle/`: API (interfaz de programación, *Application Programming
  Interface*) y migraciones de la base. `scripts/bundle.mjs` une los módulos del
  Worker en el único archivo que se publica.
- `tools/synthesize.py`: generación de efectos de sonido.

Para restaurar en ChatGPT Sites, añade el identificador de **tu** proyecto a
`.openai/hosting.json`, aprovisiona el binding D1 `DB` y aplica todas las
migraciones de `drizzle/` antes de publicar.
Este respaldo no contiene partidas, datos de jugadores ni la configuración
privada de la instancia desplegada.

## Ship design and capability profiles

- [Concept art, turnarounds and editable 3D ships](art/ships/README.md)
- [Ship capability profiles](docs/ship-capabilities.md)

## Equipamiento en Celdas

Cada enemigo que derribas deja un núcleo, y cada núcleo vendido da 50 créditos de juego. En la bodega de tu primera nave caben 8. Si te destruyen, sueltas los que llevabas. En la estación puedes subir el escudo y el daño del arma hasta tres niveles, a 150, 400 y 900 créditos cada uno. El amplificador aumenta el daño por disparo un 25, 50 o 75 %, sin cambiar el ciclo. Tus créditos y módulos te acompañan a todos tus vuelos. Con **Llevar mi progreso a otro dispositivo**, en el hangar, usas el mismo piloto en el PC y en el teléfono. Si solo está en un navegador y borras sus datos, lo pierdes. Consulta [las reglas del sistema](docs/cells-economy.md).

## Naves en Celdas

En la estación puedes comprar otras naves. Se paga una vez, son tuyas en todos tus vuelos y cambiar entre ellas es gratis. Tus módulos pasan a la nave que uses.

| Nave | Precio | Casco / escudo | Bodega | Velocidad |
| --- | ---: | ---: | ---: | ---: |
| Vigía I | Gratis | 100 / 40 | 8 | Normal |
| Saeta | 5000 créditos | 80 / 40 | 6 | +20 % |
| Bastión | 12000 créditos | 180 / 60 | 14 | −12 % |

La Saeta recarga además el Impulso en 4 segundos. [Reglas](docs/cells-ship-loadout.md#ships).

## Impulso y contratos en Celdas

**Impulso** (tecla E) es un acelerón de 0,4 segundos que se recarga en 6. Sirve para esquivar disparos o escapar. Cada piloto tiene además un contrato corto activo que paga 40 o 60 créditos al cumplirlo; puedes cambiarlo cuando quieras. [Reglas](docs/cells-economy.md#pilot-contracts).

## Peligro creciente en Celdas

Tras tu primer derribo, el peligro sube cada 30 segundos que pases fuera de la estación, hasta el nivel 3. Cada derribo más lo adelanta 10 segundos. Los enemigos hacen más daño, vuelven antes y, desde el nivel 2, un Interceptor sale a buscarte. A cambio, cada derribo suma 30, 60 o 90 créditos extra. Los cobras al entrar en la estación y los pierdes si te destruyen. [Reglas](docs/cells-economy.md#rising-danger).

## Protección al reaparecer en Celdas

Al reaparecer tienes 3 segundos en los que ni los enemigos ni otros pilotos pueden dañarte. La protección termina antes si disparas o recoges un núcleo que soltó otro piloto. [Reglas](docs/cells-ship-loadout.md#protection-after-respawn).

## Ranking PvP

El hangar muestra los 20 mejores pilotos en combate entre jugadores (*Player versus Player*). Derribar a un piloto da de 1 a 3 puntos, y 50 créditos por punto: más si va mejor equipado que tú, y ninguno si tu equipo es muy superior. Tiene que haber vendido carga desde la última vez que dio puntos, así que turnarse para derribarse no suma. [Funcionamiento y límites](docs/cells-multiplayer.md#pvp-ranking).

## Contrato cooperativo: rescate escoltado

El piloto que interrumpe una amenaza real contra quien transporta un núcleo recibe 25 créditos. El transportista cobra 75 al entregarlo. El rescate sin escolta sigue pagando 50 créditos; un mismo núcleo no puede pagar dos escoltas. [Reglas y pruebas](docs/cells-economy.md).

El vuelo en Celdas puede iniciarse con un solo piloto, con ambas celdas
activas, enemigos, economía y recuperación del vuelo. El segundo piloto es
opcional y se incorpora al vuelo existente mediante **Invitación**.
