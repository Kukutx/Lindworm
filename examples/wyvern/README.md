# A home measured by Wyvern nodes

[简体中文](README.zh-CN.md)

A flat in Lindworm whose rooms are measured by [Wyvern env-nodes](https://github.com/Kukutx/Wyvern/tree/master/projects/env-node):
small ESP32 boards that report temperature, humidity and air pressure. A node appears in its room once it is switched on.
Nothing is set for it here.

The rooms are an example. So far this has been run with the nodes' firmware on a computer, not with boards in a home.

## Start it

On a computer that stays on, with [Docker](https://docs.docker.com/get-started/get-docker/), in this folder:

```bash
cp .env.example .env        # then write a password into .env
docker compose up -d --build
```

Open <http://localhost:8787/>. The page can be reached from this computer only; the MQTT broker (port 1883) from the home network, with
the user name and password in `.env`.

## Add a node

1. Open <https://kukutx.github.io/Wyvern/flash/> in Chrome or Edge, plug the board in and press the button.
2. With a phone, join the board's hotspot `Wyvern-Env`, password `wyvern123`. A setup page opens. Choose your Wi-Fi.
3. Under MQTT, give the address of the computer (such as `192.168.1.20`; reserve it in the router, so that it stays), port 1883 and
   the user name and password from `.env`.
4. Name the node after its room: `living-room`, `kitchen`, `bedroom`, `bathroom`, `study` or `balcony`, in English, Chinese or Italian.

One with any other name waits beside the flat, under “Not placed yet”. To have a room of its own for it, add the room to
`home.json` and its name to `room` in `gateway.json`. `docker compose restart lindworm` reads them again.

**Without a board**, the same firmware runs on a computer with Linux, macOS or WSL and invented readings. In a copy of the Wyvern
repository:

```bash
NODE_MQTT_PASS=… python projects/env-node/firmware/host/virtual_node.py --user wyvern --name kitchen
```

## What it tells you

| Alert | When |
| --- | --- |
| Offline | A node has lost its power or the Wi-Fi for a minute. The broker says so, without waiting for a report that does not come |
| No reading | The node is there and its sensor is not: a wire, most often |
| Has not reported | Nothing for three minutes from a node that should be there: the broker itself may be down |
| Damp, open the window | Over 60% humidity, and the air outside holds less water than inside. Whether it does shows in the dew points, not in the relative humidity: at 5 °C and 90% outside, airing still dries a room at 21 °C |
| Damp, airing does not help | Over 65%, and it is no drier outside |
| Mould can grow | For six hours the air at the coldest part of an outside wall would be over 80% humid |
| Dry, weak Wi-Fi | Under 30% for two hours; weaker than −80 dBm for half an hour |

What compares inside with outside needs a node outside (`balcony`, `outdoor`). The mould alert is an estimate: 80% at the surface and a
temperature factor of 0.7 (`wall` in `home.json`) are the limits of DIN 4108-2, not a measurement of your walls. A well insulated house is
nearer 0.9.

“Blink its light” on a node's card makes the board's blue light blink for half a minute, to tell several of them apart.

The last week can be replayed (`R`). An assistant can ask about the rooms over MCP: see
[Use it from an assistant](../../README.md#use-it-from-an-assistant), with `--api http://localhost:8787/api/v2/wyvern`.

## Your own home

- `home.json` is the flat: `outline` in `entities` gives each room's corners in metres, `structures` the walls and furniture.
  [docs/MODELS.md](../../docs/MODELS.md) describes the rest.
- **A broker you have already**, Home Assistant's for example: write its address into `url` in `gateway.json` and start only Lindworm,
  `docker compose up -d --build --no-deps lindworm`. Home Assistant and Lindworm can listen to the same nodes.
- **One node and no broker**: Lindworm can ask the node itself. In place of `connectors` and `commands` in `gateway.json`:

  ```json
  {
    "connectors": [
      {
        "url": "http://192.168.1.50/api/now",
        "every": 60,
        "mapping": {
          "id": "node",
          "type": { "path": "node", "names": { "*": "node" } },
          "place": "HOME",
          "properties": {
            "name": "node", "room": { "path": "node", "names": { "*": "living-room" } },
            "temperature": "t", "humidity": "h", "pressure": "p", "dew_point": "dew", "signal": "rssi", "version": "fw"
          }
        }
      }
    ]
  }
  ```

  Its light cannot be made to blink this way.
