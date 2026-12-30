# Lindworm

[English](README.md)

**[打开在线演示](https://kukutx.github.io/Lindworm/)**：仓储、[工厂](https://kukutx.github.io/Lindworm/?domain=factory)、[园区微电网](https://kukutx.github.io/Lindworm/?domain=microgrid)、[医院](https://kukutx.github.io/Lindworm/?domain=hospital)、[城区](https://kukutx.github.io/Lindworm/?domain=city)、[住宅](https://kukutx.github.io/Lindworm/?domain=home)、[博洛尼亚市中心](https://kukutx.github.io/Lindworm/?domain=bologna) · [同一视图嵌在另一个产品的页面里](https://kukutx.github.io/Lindworm/embed-demo.html)

Lindworm 把一处作业现场显示成实时的 3D 场景：有哪些场地，里面有什么，各自处于什么状态，哪里需要关注。
它可以跑内置的演示，也可以跟随掌握真实情况的业务系统。

显示什么由**领域**决定。仓储是随附的、用代码写成的领域：若干站点连成一片场区，有卡车、叉车、泊位和库存。其他业务
用一个**模型文件**来描述：一份 JSON，写明有什么、长什么样、每样东西有哪些数据、如何变化、要盯住什么。随附的例子是
一座工厂、一个园区微电网、一栋三层的医院、一片城区和一套住宅，还有用开放地图和市政测绘建成的博洛尼亚市中心，共 1.7 万栋建筑。界面、告警、回放、假设推演、宿主 API 和 AI 助手工具对所有领域都是同一套。

它被打包成一个模块：按部署配置，通过 SDK 嵌入别的产品，由宿主 API 驱动，也可以作为一组工具交给 AI 助手。技术栈是
React 19、TypeScript、React Three Fiber、three.js、Tailwind CSS v4、Zustand 和 Vite。场景里的所有物体都是程序化
生成的几何体，没有任何 3D 模型文件。

名字取自丹麦民间故事《林德龙王》：王后生下一对双胞胎，一个是龙蛇，一个是人，同出一源，正如现实中的场地和它的数字孪生。

**它本身还不是某个地方的数字孪生。** 随附的内容都是虚构的，只有博洛尼亚是真实的：建筑、公园和学校来自地图，三个停车场的空位实时取自市政开放数据。给它一处真实场地的布局并接上真实数据之后才是，协议、
网关和模型文件就是为此准备的。

<!-- screenshots -->
![博洛尼亚市中心，日照推演里试放了一栋楼](docs/images/bologna.jpg)

*用开放地图和市政测绘建成的博洛尼亚市中心：一栋拟建楼会挡掉周围地面多少日照（`?domain=bologna`）。*

![场区视图，打开了泊位时间轴](docs/images/yard.jpg)

*场区视图，打开了泊位时间轴。*

![Northgate DC 内部](docs/images/interior.jpg)

*Northgate DC 内部，按真实比例绘制。*

![深色主题下的全网总览](docs/images/network-dark.jpg)

*深色主题下的全网总览。*

![模拟的宿主页面](docs/images/embed-demo.jpg)

*模拟的宿主页面（`/embed-demo.html`）通过 SDK 驱动视图。*

![由模型文件绘制的工厂](docs/images/factory.jpg)

*由模型文件绘制的工厂（`?domain=factory`）。*

![园区微电网与假设推演](docs/images/microgrid.jpg)

*园区微电网，右侧是假设推演（`?domain=microgrid`）。*
<!-- /screenshots -->

## 换一个业务，就是换一个文件

| | 仓储 | 模型 |
| --- | --- | --- |
| 由什么描述 | `src/domains/warehouse` 里的代码 | 一个 JSON 文件：[docs/MODELS.md](docs/MODELS.md)（英文） |
| 站点 | 内置五个，配置文件里可以再加 | 写在文件里 |
| 如何跟随后端 | [自己的协议](docs/INTEGRATION.md#part-a-backend-contract)，第 1 版 | 网关接收上报、轮询现有 API，或订阅 WebSocket 和 MQTT，并能自动发现会描述自己的设备（[docs/MODELS.md](docs/MODELS.md#connect-it-to-real-systems)），或直接实现第 2 版协议 |
| 试一试 | `/` | `/?domain=factory`、`/?domain=microgrid`、`/?domain=hospital`、`/?domain=city`、`/?domain=home`、`/?domain=bologna` |

需要自己的场景或卡片的业务，可以另写一个代码领域；外壳只通过一个接口访问所有领域，即 `src/domain/types.ts` 里的
`Domain`。

## 作为模块使用

接入方式有三种，另外有一种方式决定一个部署展示什么。

| 接入方式 | 适用场景 | 用到的东西 |
| --- | --- | --- |
| iframe 加 SDK | 想把视图放进自己某个页面的产品 | `sdk/lindworm-embed.js` 里的 `embed(container, options)` 或 `<lindworm-view>` 元素 |
| 宿主 API 与工具 | 由宿主驱动视图，或让 AI 助手来驱动 | `getState()`、`select()`、`command()` 等方法；面向语言模型的 `tools()` 和 `callTool()` |
| MCP 服务器 | 完全没有视图的 AI 助手 | `dist-mcp/mcp.js`，它对接仓储后端或模型的网关 |
| 可移植核心 | 自己的服务端或 worker，Node、Deno、Bun 均可 | `dist-core/lindworm-core.js`：模型、仿真、录制和网关（[docs/MODELS.md](docs/MODELS.md#put-it-into-a-program-of-your-own)） |

**配置。** 一个部署可以在 `index.html` 旁边放一份 `lindworm.config.json`，设置显示的业务、品牌名、登录用户、站点、
初始语言和主题、数据源、受信任的源以及功能开关，无需重新构建。每个面板和每项能力都是一个有名字的功能，可以
单独关掉；关掉 `actions` 后视图就是只读的。URL 只能关闭功能，不能打开功能。

**扩展。** 在同一份配置文件里，部署可以布置自己的仓储站点，加入自己的承运商和产品、更多语言、改写文案、
调整告警阈值；再配一小段脚本，还可以加入告警规则、供 AI 助手使用的工具，以及卡片里自己的段落。不改源码能扩展什么、不能扩展
什么，见 [docs/EXTENDING.md](docs/EXTENDING.md)（英文）。

下面对每一项做简要说明，完整内容见 [docs/INTEGRATION.md](docs/INTEGRATION.md)（英文）。

## 能做什么

以仓储为例；模型领域没有仓库内部、泊位时间轴和运单追踪，其余相同。

- **看场区运转。** 五个站点共用一张城市路网。卡车沿公路驶来，在门岗登记，倒车入位，由叉车一托一托地装卸，然后
  离开。活干完后叉车自己回到充电桩。
- **走进仓库内部。** 场区视图把建筑画成了微缩模型，这样五个站点才放得进一屏。进入室内后，库房按真实比例绘制：
  货架的满载程度跟随站点库存，每个泊位对应一扇门，卡车倒靠在门外，叉车在两者之间作业。室内选中的对象和场区里
  一样带标记，叉车被货架挡住时会透出一个淡色的框。
- **以调度员身份操作。** 关闭或重开泊位、把卡车扣在门岗再放行、让装卸到一半的卡车提前离场、让叉车下线充电。
  按钮会保持忙碌状态，直到状态的所有者给出答复；被拒绝时会弹出提示并说明原因，被接受的操作会体现在场景和动态
  记录里。
- **知道哪里需要关注。** 告警由当前状态推导得出（被扣留或晚点的卡车、停滞的泊位、电量过低、库存偏低、库容将满、
  连接中断），原因消失后自动解除。
- **查看泊位时间轴。** 每个泊位：之前谁来过、现在是谁、大约到几点、接下来预约的是谁。
- **回看过去。** 视图会记住它看到的内容，约半小时。按 `R` 回放，速度可调，可以存成文件在别处打开。模型的网关默认
  保留一天，重启后仍在。
- **看日照。** 知道地理位置的模型，按 `S` 可以看任意一天任意时刻的光影，统计日照时长，还能试放一栋楼，看它挡掉周围地面多少日照
  （[docs/CITIES.md](docs/CITIES.md)，英文）。
- **假设推演。** 按 `W` 改变一个假设（到车量、叉车数、产线速度、日照），从现在往后推算，和一切不变时的数字并排
  显示。这是估算，卡片上会写明依据。
- **在场区里走动。** 全网总览（每个站点带一张实时状态卡）、小地图、全局搜索，以及带透视和真等轴测两种镜头的
  相机。
- **分享视图。** 地址栏始终描述当前视图（站点、选中对象、标签页、镜头、是否在室内），复制链接即可原样打开。
- **无人值守播放。** 巡视模式会依次展示全网和各个站点，直到有人触碰视图。
- 把场景**截图**保存为 PNG，在**浅色 / 深色**主题之间切换，在 **English / 中文 / Italiano** 之间切换。
- **触屏手势。** 单指平移；双指可缩放、转动和平移，两指之间的地面始终跟着手指。

视图自己会做的事：

- **按设备调整开销。** 三档渲染质量在阴影精度、分辨率和帧率之间取舍；默认由一个调节器根据实际的帧耗时在
  三档之间切换。视图不在屏幕上时停止渲染。见 [docs/PERFORMANCE.md](docs/PERFORMANCE.md)（英文）。
- **出问题时说清楚。** 浏览器不支持 WebGL 时显示一段说明，而不是一块空白。场景出错时换成一条提示，并带
  “重试”按钮。图形上下文丢失时盖上“正在恢复 3D 视图…”，等浏览器恢复后继续。
- **尊重“减少动态效果”、键盘操作和对比度。** 系统开启减少动态效果后，相机直接切换而不是滑动，面板和脉冲
  不再做动画，场景里的灯常亮而不闪烁，定位图钉不再上下浮动，巡视时场景不再缓慢转动。键盘焦点始终可见，
  按 `?` 打开快捷键列表，关闭之前焦点不会离开它。两种主题下文字对比度都在 4.5:1 以上（WCAG AA），由一个
  针对样式表的测试检查。

## 快速开始

需要 Node.js 22.12 或更高版本。

```bash
npm install
npm run dev
```

| 地址 | 运行的内容 |
| --- | --- |
| `http://localhost:5173/` | 演示模式：仿真在浏览器里运行 |
| `http://localhost:5173/?domain=factory`、`?domain=microgrid`、`?domain=hospital`、`?domain=city`、`?domain=home` | 五个模型，由各自的公式仿真；加上 `&source=live` 则跟随开发服务器上的网关 |
| `http://localhost:5173/?domain=bologna` | 博洛尼亚市中心，三个停车场实时，没有任何仿真 |
| `http://localhost:5173/?source=live` | 同一个视图，跟随开发服务器挂载在 `/api/v1` 的参考后端 |
| `http://localhost:5173/embed-demo.html` | 一个模拟的宿主页面，通过 SDK 嵌入视图 |

用两个标签页打开实时地址，看到的是同一个场区，因为这时仿真运行在服务器上。

## 操作方式

| 输入 | 动作 |
| --- | --- |
| 拖动、方向键 | 平移 |
| 滚轮；`+` / `-` | 以指针处为中心缩放；以画面中心缩放 |
| 右键拖动、Shift 拖动、`Q` / `E`、旋转按钮 | 转动场景（俯仰角固定）；`Q`、`E` 和按钮围绕选中的对象转动，对象保持不动 |
| 单指；双指 | 平移；捏合缩放、旋转转动 |
| 单击对象 | 选中：显示详情卡片和场景标签，相机滑过去 |
| 双击建筑 | 进入该建筑内部 |
| 双击其他对象 | 拉近到该对象 |
| 单击空地、`Esc` | 取消选中。在室内且没有选中任何对象时，`Esc` 退回场区 |
| 卡车或叉车卡片上的定位箭头按钮、`F` | 跟随它，场区和室内都可以；移动视角即停止跟随 |
| `1`–`9`、`0` | 跳到本部署的第一到第九个站点，或全网总览 |
| `R` | 回看过去，或回到现在 |
| `W` | 假设推演 |
| `H`、主页按钮 | 回到当前站点的默认视角；在室内回到刚进入时的大厅视角，保留选中 |
| `I`、门形按钮、站点卡片上的“进入仓库”按钮 | 进入当前站点的仓库内部，或退回场区 |
| `PageUp`、`PageDown`、左侧的楼层开关 | 显示上一层或下一层；越过最高或最低一层则显示整栋楼 |
| `T`、播放按钮 | 开始或停止巡视。其他任意按键、点击或滚轮操作也会停止巡视 |
| `空格`、速度按钮 | 暂停或继续演示，或以 1×、2×、4× 运行。实时模式下不可用 |
| `M` | 显示或隐藏全网小地图（在上面单击或拖动即可飞过去） |
| `P`、镜头按钮 | 在透视镜头和真等轴测之间切换 |
| `/` | 聚焦搜索框；`↑` `↓` `Enter` 选择结果；第一次按 `Esc` 清空，再按一次退出 |
| `?` | 显示或隐藏一张卡片，列出本部署可用的键盘快捷键。按 `Esc` 或点击卡片外面即可关闭 |
| 相机按钮 | 把场景保存为 PNG |
| 全屏按钮 | 进入或退出全屏 |

可选中的对象：站点、泊位、卡车、叉车、托盘、充电桩和海运集装箱。把鼠标悬停在作业面板的某一行上，场景里对应的
对象会高亮。铃铛图标打开告警和动态记录。在输入框里打字时，或按住 Ctrl、Alt、Cmd 时，快捷键不生效。某项功能被
关掉后，对应的控件就不存在了：例如在 `?ui=compact` 下没有小地图、搜索和巡视按钮，`M` 和 `T` 也不起作用。

## 对接后端

屏幕上的一切都只读取同一个 `world` 对象；唯一能写它的是 `WorldSource`。实时模式下，数据源跟随一个实现了三个
接口的后端：

| 接口 | 用途 |
| --- | --- |
| `GET /api/v1/snapshot` | 完整的业务状态，在连接时和每次重连后获取 |
| `GET /api/v1/stream` | Server-Sent Events：每次变化推送一条完整实体的 JSON 消息，带递增的 `seq` |
| `POST /api/v1/commands` | 调度指令；响应只说明是否被接受，实际变化从事件流里到达 |

后端上报业务状态（哪辆卡车在哪个泊位、完成了多少托、泊位是否关闭），车辆动画由客户端负责，直到画面与上报的状态
一致。知道车辆真实位置的后端也可以上报坐标，车辆就画在那里。

```bash
npm run api      # 只启动参考 API：http://localhost:8787/api/v1
npm run serve    # 参考 API 加上构建好的应用：http://localhost:8787/?source=live
```

对于模型，独立服务器就是网关：`npm run api -- --twin plant.json`，见
[docs/MODELS.md](docs/MODELS.md#connect-it-to-real-systems)（英文）。

要对接其他后端，可以在部署配置里设置 `"source": "live"` 和 `"apiBase"`，或者在构建时设置
`VITE_WORLD_SOURCE=live` 和 `VITE_API_BASE=https://host/api/v1`，或者在地址后加上 `?source=live`。协议细节、
状态码、示例报文以及如何编写其他传输方式，见
[docs/INTEGRATION.md](docs/INTEGRATION.md#part-a-backend-contract)；同一套 API 的 OpenAPI 描述在
[docs/openapi.yaml](docs/openapi.yaml)，有一个测试会拿它和代码核对。

### Docker

镜像会构建应用和参考后端，并用同一个端口提供服务。

```bash
docker build -t lindworm .
docker run --rm -p 8787:8787 lindworm
```

之后应用位于 `http://localhost:8787/?source=live`。不带这个参数时，同一个页面会在浏览器里运行演示。构建时
设置项（`VITE_WORLD_SOURCE`、`VITE_API_BASE`、`VITE_EMBED_ORIGINS`）可以通过 `--build-arg` 传入。部署配置可以
挂载到 `/app/dist/lindworm.config.json`。要指定谁可以把应用放进 iframe，在运行时传入一份 CSP 源列表：
`docker run -e FRAME_ANCESTORS="'self' https://erp.example.com" -p 8787:8787 lindworm`。镜像里不包含 MCP
服务器。

在容器之外，服务器只监听本机。镜像必须监听容器的所有网络接口，所以 `-p 8787:8787` 也会把它暴露到网络上；
用 `-p 127.0.0.1:8787:8787` 可以让它只留在本机。

## 配置

设置来自四层：内置默认值、构建时变量、部署的 `lindworm.config.json`（或者一个
`window.LINDWORM_CONFIG` 对象），以及 URL。后一层覆盖前一层，但 URL 只能在部署允许的范围内收窄。

```json
{
  "$schema": "./lindworm.config.schema.json",
  "brand": { "name": "Acme Yard" },
  "user": { "name": "Li Wei", "role": "Dispatch Lead" },
  "language": "zh",
  "source": "live",
  "features": { "tour": false, "actions": false },
  "sites": { "WH-01": { "name": "Riverside Hub" } },
  "embedOrigins": ["https://erp.example.com"]
}
```

把它保存在 `index.html` 旁边；`public/lindworm.config.example.json` 可以作为起点，
`public/lindworm.config.schema.json` 描述了每一个字段。

- **功能开关。** `topbar`、`search`、`notifications`、`account`、`kpi`、`detail`、`controls`、`minimap`、
  `tracker`、`operations`、`timeline`、`interior`、`tour`、`capture`、`replay`、`whatIf` 和 `actions` 都可以单独关掉。
  `?ui=compact` 和 `?ui=none` 是两个预设，只保留其中少数几项。
- **只读。** 关掉 `actions` 后，操作按钮被隐藏，所有指令（无论来自按钮、宿主 API 还是工具）都直接返回
  `{ ok: false, reason: 'forbidden' }`，不会发出去。这只是视图的一项设置，不是访问控制：权限必须由后端自己
  把关。
- **URL 只能收窄。** `?features=-kpi,-actions` 用来关闭功能。URL 里的任何东西都无法打开被部署配置关掉的功能，
  无法要求比部署配置的 `ui` 预设更多的界面，也无法指定受信任的源。只有在部署配置没有设置 `source` 时，
  `?source=` 才起作用。功能一旦关闭，对所有调用方都是关闭的，包括宿主页面和 AI 助手的工具。
- **减少站点。** `"sites": { "WH-04": { "enabled": false } }` 会把一个站点从部署里去掉：它所在的街区变成
  普通的城市街区，任何地方都不再列出、统计、绘制或接受它。其余站点的编号不变，它们的泊位、叉车和托盘的
  编号也不变。
- **增加站点。** 带 `building` 的条目会布置一个部署自己的站点
  （[docs/INTEGRATION.md](docs/INTEGRATION.md#sites)）。
- **换业务。** `"domain": "model", "model": "./plant.json"` 显示一个模型文件。
- **更多字段。** `quality` 用来固定或放开渲染档位（[docs/PERFORMANCE.md](docs/PERFORMANCE.md)）；
  `catalog`、`languages`、`messages` 和 `alerts` 用来加入承运商、产品、语言、文案和告警阈值
  （[docs/EXTENDING.md](docs/EXTENDING.md)）。

细节见 [docs/INTEGRATION.md](docs/INTEGRATION.md#configuration)。

## 嵌入

视图运行在 iframe 里。SDK 负责创建这个 iframe，并把 `postMessage` 包装成 Promise 和事件。它是一个没有任何
依赖的 ES 模块，构建产物是 `dist/sdk/lindworm-embed.js`（类型声明就在它旁边），所以部署了视图也就同时在 `/sdk/lindworm-embed.js`
提供了这个脚本。

```html
<div id="yard" style="height: 480px"></div>

<script type="module">
  import { embed } from 'https://yard.example.com/sdk/lindworm-embed.js'

  const yard = embed(document.querySelector('#yard'), { src: 'https://yard.example.com/', ui: 'compact', site: 'WH-03' })
  await yard.ready

  const state = await yard.getState() // 紧凑的 JSON 摘要：站点、泊位、卡车、叉车、告警
  yard.on('selection', (ref) => console.log('用户选中了', ref))
  await yard.select({ kind: 'truck', id: state.trucks[0].id })

  const result = await yard.command({ type: 'dock.setClosed', dockId: 'WH-02:Bay 3', closed: true })
  // { ok: true } 或 { ok: false, reason: 'not_found' | 'invalid_state' | 'invalid' | 'forbidden' | 'network' }
</script>
```

加载同一个模块后，也可以直接写标签：

```html
<lindworm-view src="https://yard.example.com/" ui="compact" site="WH-03" style="height: 480px"></lindworm-view>
```

在运行视图的页面自身里，同一套 API 就是 `window.Lindworm`。

需要了解的几点：

- 跨源的宿主页面只有在它的源受信任时才会得到应答：要么列在部署配置的 `embedOrigins` 里，要么在构建时列在
  `VITE_EMBED_ORIGINS` 里。否则 `ready` 会在超时后被拒绝。
- 类型声明随 SDK 一起构建：`dist/sdk/lindworm-embed.d.ts` 以及它引用的 `dist/sdk/types/` 目录。把 SDK
  复制到别处时，请让两者保持在一起。
- 参考服务器会为 `/sdk/` 下的文件发送 CORS 响应头，所以跨源页面可以直接从它那里 import 这个模块。换成
  别的 Web 服务器时，要么给这个路径加上该响应头，要么把 `lindworm-embed.js` 复制到宿主应用里。

`embed-demo.html` 是一个使用 SDK 的模拟宿主应用：它以 `ui: 'compact'` 嵌入视图，可以切换站点、进入仓库、
切换主题和语言，并根据 `getState()` 列出卡车和告警。访问路径是 `/embed-demo.html`。全部选项、方法和事件，
`<lindworm-view>` 的属性，以及底层的 `postMessage` 协议，见
[docs/INTEGRATION.md](docs/INTEGRATION.md#part-b-embedding)。

## 交给 AI 助手使用

Lindworm 本身不带任何 AI 助手，但有两样东西让接入一个助手变得很省事。

**视图里的工具。** `tools()` 把宿主 API 以工具定义的形式返回（名称、描述、JSON Schema，以及取值为 `read`、
`view` 或 `operation` 的 `effect`），`callTool(name, input)` 执行其中一个，返回的结果可以原样交还给模型。
仓储一共十六个：`get_state`、`find`、`select`、`clear_selection`、`go_to_site`、`show_network`、
`enter_building`、`exit_building`、`show_past`、`back_to_now`、`busiest_spots`、`what_if`，以及四个操作类工具 `set_dock_closed`、`set_truck_held`、
`depart_truck_now` 和 `set_forklift_resting`。对于 `effect` 为 `operation` 的工具，宿主应当先征得人的同意
再执行。只读视图不会列出操作类工具；部署也可以加入自己的工具。

**不需要视图的 MCP 服务器。** `server/mcp.ts` 通过标准输入输出把场区提供给任何 MCP 客户端。它对接的是后端
协议，而不是浏览器。

```bash
npm run api          # 在一个终端里启动一个可对接的后端
npm run build:mcp    # 生成 dist-mcp/mcp.js
claude mcp add lindworm -- node /absolute/path/to/dist-mcp/mcp.js
```

它提供的工具是 `get_yard_overview`、`list_trucks`、`find_free_docks` 以及同样的四个操作类工具；加上
`--read-only` 就不提供操作类工具，`--api` 用来指向别的后端。指向模型的网关时
（`--api http://localhost:8787/api/v2/factory`），提供的是 `get_overview`、`list_things` 和 `operate`；客户端支持 MCP Apps 时，还有 `show_map`，在对话里
显示一张实时平面图。

助手循环的示意代码、工具表以及 MCP 的细节，见
[docs/INTEGRATION.md](docs/INTEGRATION.md#tools-for-an-assistant)。

## 脚本

| 脚本 | 作用 |
| --- | --- |
| `npm run dev` | Vite 开发服务器，端口 5173（可用 `PORT` 修改），并在 `/api/v1` 提供参考 API |
| `npm run build` | 类型检查，把应用和演示宿主页面构建到 `dist/`，然后构建 SDK |
| `npm run build:sdk` | 把嵌入 SDK 构建到 `dist/sdk/lindworm-embed.js`，并把类型声明生成到 `dist/sdk/lindworm-embed.d.ts` 和 `dist/sdk/types/` |
| `npm run build:api` | 把独立的参考服务器打包到 `dist-api/` |
| `npm run build:mcp` | 把 MCP 服务器打包到 `dist-mcp/mcp.js` |
| `npm run build:core` | 把孪生核心和网关打包到 `dist-core/lindworm-core.js`，附类型声明，供自己的程序使用 |
| `npm run api` | 构建并只运行参考 API，端口 8787 |
| `npm run serve` | 构建应用和 API，并从 8787 端口同时提供 |
| `npm run plan -- <文件>` | 把地图（GeoJSON）或图纸（DXF）转成模型文件的一部分，见 [MODELS.md](docs/MODELS.md#from-a-map-or-a-drawing) |
| `npm run mcp` | 构建并在标准输入输出上运行 MCP 服务器，用于手动试用 |
| `npm run typecheck` | 对应用、SDK、服务器和配置文件执行 `tsc -b` |
| `npm run lint` | oxlint |
| `npm test` | 运行一次 Vitest |
| `npm run test:watch` | 以监听模式运行 Vitest |
| `npm run check` | 依次执行类型检查、lint、测试、构建和下载体积检查 |
| `npm run preview` | 用 Vite 的预览服务器提供构建产物（不含 API） |

独立服务器支持 `--port`（或 `PORT`，默认 8787）、`--host`（或 `LINDWORM_HOST`，默认 `127.0.0.1`，只有本机
能访问；设为 `0.0.0.0` 才接受其他机器）、`--allowed-hosts`（或 `ALLOWED_HOSTS`，除 `localhost` 和 IP 地址外还接受的主机名，
例如放在反向代理后面时的公开域名）、`--static`（或 `STATIC_DIR`）、`--twin`（或 `LINDWORM_TWINS`，内置模型、模型文件或网关设置）、
`--data`（或 `LINDWORM_DATA`，网关保存上报记录的目录）、`--plugin`（或 `LINDWORM_PLUGINS`，增加数据源种类的模块）、`--frame-ancestors`（或 `FRAME_ANCESTORS`，
一份 CSP 源列表，指定谁可以把应用放进 iframe；默认不发送）和 `CORS_ORIGIN`（默认 `*`：任何页面都可以读取
API；也可以是一份源列表，列出的源还可以发送命令）。来自其他源的页面发出的命令会被拒绝，除非该源在列表中。
MCP 服务器支持 `--api`（或 `LINDWORM_API`，默认 `http://localhost:8787/api/v1`）和 `--read-only`（或
`LINDWORM_READ_ONLY=1`）。

## 目录结构

```
src/
  twin/           模型孪生的核心，纯 TypeScript，不含任何界面代码：公式语言、模型文件及其检查、状态、上报与指令、
                  外部 JSON 的映射、录制、规则、趋势、推演
  domain/         外壳与业务之间的接口（Domain），以及当前显示的是哪个业务
  domains/
    warehouse/    仓储，用代码写成：站点与布局（data/）、world 与仿真（sim/）、协议（protocol/）、参考后端
                  （backend/）、场景与库房内部（scene/）、卡片与列表（panels/）
    model/        由模型文件描述的任意业务：场景、卡片和列表都按文件绘制；内置模型在 models/
  app/            配置（config.ts）、扩展点（extensions.ts）、布局规则、视图与 URL 之间的编解码
  components/ui/  外壳的面板：顶栏与搜索、KPI 卡片、详情面板、作业面板、通知、相机控件、小地图、回放条、
                  推演卡片、手机底部面板，以及场景无法绘制时的替代内容
  embed/          宿主 API：类型（api.ts）、基于 window.Lindworm 和 postMessage 的实现（bridge.ts）、
                  工具（tools.ts、toolSpec.ts）
  hooks/          巡视模式、界面缩放、布局
  i18n/           t()、中文和意大利文词典
  scene/          外壳的 3D 部分：画布与帧循环、相机、建模工具、材质、名称牌、渲染档位
  store/          界面状态与回放
sdk/              嵌入 SDK：embed()、LindwormClient、<lindworm-view> 元素
server/           参考 API、模型孪生的网关（twin.ts、twins.ts、journal.ts）及其数据源（sources.ts）、
                  两者合一的可移植模块（portable.ts）、独立服务器、MCP 服务器（mcp*.ts）
public/           原样提供的文件：图标、部署配置示例、配置与模型的 JSON Schema
embed-demo.html   一个模拟的宿主页面，通过 SDK 嵌入视图
e2e/              在真实浏览器里运行的检查
examples/         可以直接拿来改的孪生，含运行所需的全部文件：用 Wyvern 传感器节点测量的家、跟踪人和叉车的厂房
docs/             下列文档、OpenAPI 描述、截图
```

| 文档（均为英文） | 内容 |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 各部分如何配合 |
| [docs/MODELS.md](docs/MODELS.md) | 用文件描述另一个业务，并接上真实系统 |
| [docs/INTEGRATION.md](docs/INTEGRATION.md) | 后端协议、配置、嵌入、工具、MCP 服务器 |
| [docs/EXTENDING.md](docs/EXTENDING.md) | 不改源码时部署能加入什么，不能加入什么 |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | 一帧的开销、渲染档位、测过什么以及怎么自己测 |
| [docs/CITIES.md](docs/CITIES.md) | 对城市能做什么，市政自用还缺什么 |
| [docs/HANDOVER.md](docs/HANDOVER.md) | 项目现状、还没验证的、接下来做什么和理由 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 已知缺陷、待定问题和还没做的想法 |
| [docs/openapi.yaml](docs/openapi.yaml) | 参考 API 的 OpenAPI 3.1 描述 |

## 现状

版本 0.1.10，见 [CHANGELOG.md](CHANGELOG.md)。演示模式和对接参考后端两种方式都已完整可用。目前还做不到的：

- 里面没有任何真实内容。仓库、工厂、微电网、医院、城区和住宅都是虚构的，还没有接过真实的工厂、仓库或业务系统；网关只对着替身测试过。
  最接近真实设备的是 [examples/wyvern](examples/wyvern/README.zh-CN.md)：[Wyvern](https://github.com/Kukutx/Wyvern) 传感器节点的
  固件在电脑上运行，读数是编的，经过真实的 MQTT 服务器上报。[examples/tracking](examples/tracking/README.zh-CN.md)
  用一套摄像头跟踪系统公开的输出运行过，它拍的是仿真仓库。
- 参考后端是一个仿真，没有持久化。它和网关都不做身份认证。
- 假设推演用的是演示自己的规则，数字没有对照真实作业校准过。
- 仓储站点是虚构城市里占一个街区的四种建筑之一，不是真实的平面图。场区里的托盘和海运集装箱由本地生成，并非后端
  上报。
- 在室内，叉车服务哪辆卡车、是否在充电，来自实时的 world；它在卡车所在的门和货架之间行驶的路线由视图自行
  演绎，仅作示意。
- 仓储的实时模式下，泊位时间轴和可回放的内容从视图连接的那一刻开始。演示模式会回填一个合理的上午。
- 没有身份认证和角色。顶栏里显示的用户只是来自配置的一个标签，只读模式是视图的一项设置而不是
  权限。
- 手机布局只在桌面浏览器的手机和平板模拟（312 到 1023 像素宽，竖放和横放）里检查过，还没有在真机上试过；
  浏览器自身的地址栏和屏幕键盘在真机上的表现尚未验证。
- 一个页面里只有一个 world，所以一个 iframe 对应一个视图。同一个宿主页面上要放两个视图，就用两个 iframe。
- MCP 服务器有单元测试覆盖，并且已经通过标准输入输出对着参考后端实际驱动过；但还没有在 Claude Desktop、
  Claude Code 或 Codex 的对话里实际用过。
- 帧耗时只在一台集成显卡的机器上测过一次，而且是在合并建筑网格、加入渲染档位之前；此后没有重新测过，
  也没有在其他硬件上测过。具体数字以及如何在自己的机器上测量（`?stats`、`__wt.bench()`）见
  [docs/PERFORMANCE.md](docs/PERFORMANCE.md)。
- 在 WH-01 的默认视角下，正面车位门上方的指示灯刚好在坡屋顶的屋檐下面，只露出一条边（其余四个站点的灯都
  完整可见）；车位标签显示同样的状态。灯放到门旁边会被相邻车位的挂车挡住，所以在找到不会被遮挡的位置之前
  保持原样。
- 浏览器控制台每次加载都会出现 `THREE.Clock` 的弃用警告。它来自 @react-three/fiber（9.8.2 仍在使用），
  不是本项目的代码。

已知缺陷、待定问题和还没做的想法见 [docs/ROADMAP.md](docs/ROADMAP.md)（英文）。

## 参与贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。变更记录在 [CHANGELOG.md](CHANGELOG.md)，安全说明在
[SECURITY.md](SECURITY.md)。

## 许可证

[MIT](LICENSE)。Copyright (c) 2026 Kukutx。

`public/towns/` 里的地图和博洛尼亚模型里的地点来自 OpenStreetMap，适用 [ODbL](public/towns/README.md)。
