# 厂房里的人和叉车

[English](README.md)

Lindworm 里的一个厂房，人和叉车按跟踪系统上报的位置移动。跟踪系统可以是摄像头、随身标签，或任何每秒几次给出位置的设备。
这类系统只给位置，速度、朝向、谁在哪个区域、谁离行驶中的叉车太近，都由这边算出来。

厂房和区域是示例。已用两种数据运行过：编造的位置，以及
[warehouse-digital-twin](https://github.com/Erol444/warehouse-digital-twin) 随仓库发布的两分钟轨迹（36 个摄像头，拍的是仿真仓库）。
还没有接过真实厂房里的跟踪系统。

## 启动

需要 Node.js 22.12 或更高版本，在仓库根目录运行：

```bash
npm ci
npm run build
npm run build:api
cp examples/tracking/hall.json examples/tracking/lindworm.config.json dist/
node dist-api/standalone.js --static dist --twin examples/tracking/gateway.json
```

打开 <http://localhost:8787/>，再开一个终端，生成走动的人和叉车：

```bash
node examples/tracking/play.mjs
```

## 接入自己的轨迹

`play.mjs` 也能按原速播放录好的文件，或转发正在写入的文件：

```bash
node examples/tracking/play.mjs tracks.json
tail -F run/live.jsonl | node examples/tracking/play.mjs -
```

一行是一个时刻，列出当时看到的所有目标。下面是 warehouse-digital-twin 的输出格式：

```json
{ "wall_seconds": 51.0, "tracks": [{ "id": 4, "kind": "person", "xy": [42.7, -38.7], "inferred": false }] }
```

其他格式只需改 `gateway.json` 里的 `mapping`，写法见 [docs/MODELS.md](../../docs/MODELS.md#connect-it-to-real-systems)（英文）。
对跟踪系统来说，有三个设置要注意：

- `flipZ`：平面图上 z 轴朝向观看者，多数跟踪系统的 y 轴方向相反。
- `forget`：消息里不再出现的目标，过多少秒移除。上面提到的轨迹里，有人最长丢失约 6 秒，之后又以同一编号出现。
- `pose` 里的 `within`：位置误差有多少米，不写时为 0.3。

## 能看到什么

| | |
| --- | --- |
| 距离过近 | 人与行驶中的叉车边到边不足 2 米。拉开到 3 米或叉车停下后告警消失，动态里的记录保留 |
| 在叉车上 | 位置落在叉车占地范围内的人视为司机，不算距离过近 |
| 占用人行道 | 叉车在人行道上连续行驶 3 秒 |
| 人数超限 | 区域内人数超过 `most`，持续半分钟 |

区域颜色表示其中的人数。最近四小时可以回放（按 `R`）。区域和限值都在 `hall.json` 里。

编号只在系统没有跟丢时代表同一个人，丢失太久的人会以新编号出现。结果的准确程度取决于位置数据。
这套示例用于记录和展示，不是安全装置。在不少国家，跟踪员工的位置需要先达成协议或取得许可。
