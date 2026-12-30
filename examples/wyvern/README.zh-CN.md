# 用 Wyvern 节点测量的家

[English](README.md)

Lindworm 里的一套公寓，各房间由 [Wyvern env-node](https://github.com/Kukutx/Wyvern/tree/master/projects/env-node) 测量：一种 ESP32
小板子，上报温度、湿度和气压。节点通电后自己出现在对应的房间里，这边不用为它写任何配置。

房间布局是示例。目前只用电脑上运行的节点固件验证过，还没有在家里接过真实的板子。

## 启动

在一台长期开着的电脑上装好 [Docker](https://docs.docker.com/get-started/get-docker/)，在本文件夹运行：

```bash
cp .env.example .env        # 然后在 .env 里填一个密码
docker compose up -d --build
```

打开 <http://localhost:8787/>。页面只有这台电脑能访问；MQTT 服务器（端口 1883）对家里的网络开放，用 `.env` 里的用户名和密码登录。

## 添加节点

1. 用 Chrome 或 Edge 打开 <https://kukutx.github.io/Wyvern/flash/>，插上板子，点按钮烧录。
2. 用手机连接板子的热点 `Wyvern-Env`，密码 `wyvern123`，会弹出设置页，选择家里的 Wi-Fi。
3. 在“MQTT”里填这台电脑的地址（如 `192.168.1.20`，在路由器里设为固定分配）、端口 1883，以及 `.env` 里的用户名和密码。
4. 节点名写它所在的房间：`客厅`、`厨房`、`卧室`、`卫生间`、`书房` 或 `阳台`，英文、意大利文也认（`living-room`、`soggiorno`）。

名字对不上的节点会放在公寓旁边的“待安放”区。要给它单独加一个房间，在 `home.json` 里加上这个房间，并在 `gateway.json` 的 `room`
里加上名字，再运行 `docker compose restart lindworm`。

**手边没有板子**时，同一份固件可以在 Linux、macOS 或 WSL 上运行，读数是编的。在 Wyvern 仓库里：

```bash
NODE_MQTT_PASS=… python projects/env-node/firmware/host/virtual_node.py --user wyvern --name 厨房
```

## 会提醒什么

| 告警 | 条件 |
| --- | --- |
| 离线 | 节点断电或断网满一分钟。由 MQTT 服务器通知，不用等下一次上报 |
| 无读数 | 节点在线，但传感器没有读数，多半是接线问题 |
| 未上报 | 本应在线的节点三分钟没有消息，可能是 MQTT 服务器本身停了 |
| 偏潮，适合开窗 | 湿度超过 60%，且室外空气的含水量更低。比较的是露点而不是相对湿度：室外 5 °C、90% 时，给 21 °C 的房间开窗仍然能除湿 |
| 偏潮，开窗没有帮助 | 湿度超过 65%，室外并不更干 |
| 可能长霉 | 外墙最冷处的空气湿度估计连续六小时超过 80% |
| 偏干、Wi-Fi 信号弱 | 低于 30% 满两小时；弱于 −80 dBm 满半小时 |

需要内外对比的几条，要有一个放在室外的节点（`阳台`、`室外`）。长霉告警是估算：表面湿度 80% 和温度系数 0.7（`home.json` 里的
`wall`）取自 DIN 4108-2 的限值，不是对墙体的实测。保温好的房子系数接近 0.9。

节点卡片上的“让指示灯闪烁”会让板子的蓝灯闪半分钟，几个节点放在一起时用来分辨。

最近一周的记录可以回放（`R`）。AI 助手可以通过 MCP 查询各房间：见 README 的
[Use it from an assistant](../../README.md#use-it-from-an-assistant)，参数用 `--api http://localhost:8787/api/v2/wyvern`。

## 改成自己的家

- `home.json` 描述这套公寓：`entities` 里的 `outline` 是每个房间的角点（米），`structures` 是墙和家具。其余写法见
  [docs/MODELS.md](../../docs/MODELS.md)（英文）。
- **已经有 MQTT 服务器**（例如 Home Assistant 的）：把地址写进 `gateway.json` 的 `url`，只启动 Lindworm：
  `docker compose up -d --build --no-deps lindworm`。Home Assistant 和 Lindworm 可以同时读同一批节点。
- **只有一个节点、不想装 MQTT 服务器**：让 Lindworm 直接查询节点，写法见[英文版](README.md#your-own-home)最后一段。这种方式不能让
  指示灯闪烁。
