# WareTrack

[English](README.md)

**[打开在线演示](https://kukutx.github.io/WareTrack/)** · [同一视图嵌在另一个产品的页面里](https://kukutx.github.io/WareTrack/embed-demo.html)

WareTrack 是一个仓储作业的 3D 视图：五个站点连成一片连续的场区，卡车、叉车、装卸泊位和库存随背后的业务状态
实时变化。它既可以跑内置的演示仿真，也可以通过一份很小的 HTTP 协议跟随物流后端。它被打包成一个模块：可以按
部署进行配置，通过 SDK 嵌入别的产品，由宿主 API 驱动，也可以作为一组工具交给 AI 助手使用。技术栈是 React 19、
TypeScript、React Three Fiber、three.js、Tailwind CSS v4、Zustand 和 Vite。场景里的所有物体都是程序化生成的
几何体，没有任何模型文件。

<!-- screenshots -->
![场区视图，打开了泊位时间轴](docs/images/yard.jpg)

*场区视图，打开了泊位时间轴。*

![Northgate DC 内部](docs/images/interior.jpg)

*Northgate DC 内部，按真实比例绘制。*

![深色主题下的全网总览](docs/images/network-dark.jpg)

*深色主题下的全网总览。*

![模拟的宿主页面](docs/images/embed-demo.jpg)

*模拟的宿主页面（`/embed-demo.html`）通过 SDK 驱动视图。*
<!-- /screenshots -->

## 作为模块使用

接入方式有三种，另外有一种方式决定一个部署展示什么。

| 接入方式 | 适用场景 | 用到的东西 |
| --- | --- | --- |
| iframe 加 SDK | 想把视图放进自己某个页面的产品 | `sdk/waretrack-embed.js` 里的 `embed(container, options)` 或 `<ware-track>` 元素 |
| 宿主 API 与工具 | 由宿主驱动视图，或让 AI 助手来驱动 | `getState()`、`select()`、`command()` 等方法；面向语言模型的 `tools()` 和 `callTool()` |
| MCP 服务器 | 完全没有视图的 AI 助手 | `dist-mcp/mcp.js`，它对接的是后端协议 |

**配置。** 一个部署可以在 `index.html` 旁边放一份 `waretrack.config.json`，设置品牌名、登录用户、站点名称、
初始语言和主题、数据源、受信任的源以及功能开关，无需重新构建。每个面板和每项能力都是一个有名字的功能，可以
单独关掉；关掉 `actions` 后视图就是只读的。URL 只能关闭功能，不能打开功能。

**扩展。** 在同一份配置文件里，部署可以关掉自己没有的站点，加入自己的承运商和产品、更多语言、改写文案、
调整告警阈值；再配一小段脚本，还可以加入告警规则和供 AI 助手使用的工具。不改源码能扩展什么、不能扩展
什么，见 [docs/EXTENDING.md](docs/EXTENDING.md)（英文）。

下面对每一项做简要说明，完整内容见 [docs/INTEGRATION.md](docs/INTEGRATION.md)（英文）。

## 能做什么

- **看场区运转。** 五个站点共用一张城市路网。卡车沿公路驶来，在门岗登记，倒车入位，由叉车一托一托地装卸，然后
  离开。活干完后叉车自己回到充电桩。
- **走进仓库内部。** 场区视图把建筑画成了微缩模型，这样五个站点才放得进一屏。进入室内后，库房按真实比例绘制：
  货架的满载程度跟随站点库存，每个泊位对应一扇门，卡车倒靠在门外，叉车在两者之间作业。室内选中的对象和场区里
  一样带标记，叉车被货架挡住时会透出一个淡色的框。
- **以调度员身份操作。** 关闭或重开泊位、把卡车扣在门岗再放行、让装卸到一半的卡车提前离场、让叉车下线充电。
  按钮会保持忙碌状态，直到状态的所有者给出答复；被拒绝时会弹出提示并说明原因，被接受的操作会体现在场景和动态
  记录里。
- **知道哪里需要关注。** 告警由当前状态推导得出（被扣留的卡车、停滞的泊位、电量过低、库存偏低、库容将满、
  连接中断），原因消失后自动解除。
- **查看泊位时间轴。** 每个泊位：之前谁来过、现在是谁、大约到几点、接下来预约的是谁。
- **在场区里走动。** 全网总览（每个站点带一张实时状态卡）、小地图、全局搜索，以及带透视和真等轴测两种镜头的
  相机。
- **分享视图。** 地址栏始终描述当前视图（站点、选中对象、标签页、镜头、是否在室内），复制链接即可原样打开。
- **无人值守播放。** 巡视模式会依次展示全网和各个站点，直到有人触碰视图。
- 把场景**截图**保存为 PNG，在**浅色 / 深色**主题之间切换，在 **English / 中文**之间切换。
- **触屏手势。** 单指平移；双指捏合缩放、旋转转动场景。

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
| `http://localhost:5173/?source=live` | 同一个视图，跟随开发服务器挂载在 `/api/v1` 的参考后端 |
| `http://localhost:5173/embed-demo.html` | 一个模拟的宿主页面，通过 SDK 嵌入视图 |

用两个标签页打开实时地址，看到的是同一个场区，因为这时仿真运行在服务器上。

## 操作方式

| 输入 | 动作 |
| --- | --- |
| 拖动、方向键 | 平移 |
| 滚轮、`+` / `-` | 缩放 |
| 右键拖动、Shift 拖动、`Q` / `E`、旋转按钮 | 转动场景（俯仰角固定）；`Q`、`E` 和按钮围绕选中的对象转动，对象保持不动 |
| 单指；双指 | 平移；捏合缩放、旋转转动 |
| 单击对象 | 选中：显示详情卡片和场景标签，相机滑过去 |
| 双击建筑 | 进入该建筑内部 |
| 双击其他对象 | 拉近到该对象 |
| 单击空地、`Esc` | 取消选中。在室内且没有选中任何对象时，`Esc` 退回场区 |
| 卡车或叉车卡片上的定位箭头按钮、`F` | 跟随它，场区和室内都可以；移动视角即停止跟随 |
| `1`–`5`、`0` | 跳到本部署的第一到第五个站点，或全网总览 |
| `H`、主页按钮 | 回到当前站点的默认视角；在室内回到刚进入时的大厅视角，保留选中 |
| `I`、门形按钮、站点卡片上的“进入仓库”按钮 | 进入当前站点的仓库内部，或退回场区 |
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

后端只上报业务状态（哪辆卡车在哪个泊位、完成了多少托、泊位是否关闭），从不发送坐标；车辆动画由客户端负责，
直到画面与上报的状态一致。

```bash
npm run api      # 只启动参考 API：http://localhost:8787/api/v1
npm run serve    # 参考 API 加上构建好的应用：http://localhost:8787/?source=live
```

要对接其他后端，可以在部署配置里设置 `"source": "live"` 和 `"apiBase"`，或者在构建时设置
`VITE_WORLD_SOURCE=live` 和 `VITE_API_BASE=https://host/api/v1`，或者在地址后加上 `?source=live`。协议细节、
状态码、示例报文以及如何编写其他传输方式，见
[docs/INTEGRATION.md](docs/INTEGRATION.md#part-a-backend-contract)；同一套 API 的 OpenAPI 描述在
[docs/openapi.yaml](docs/openapi.yaml)，有一个测试会拿它和代码核对。

### Docker

镜像会构建应用和参考后端，并用同一个端口提供服务。

```bash
docker build -t waretrack .
docker run --rm -p 8787:8787 waretrack
```

之后应用位于 `http://localhost:8787/?source=live`。不带这个参数时，同一个页面会在浏览器里运行演示。构建时
设置项（`VITE_WORLD_SOURCE`、`VITE_API_BASE`、`VITE_EMBED_ORIGINS`）可以通过 `--build-arg` 传入。部署配置可以
挂载到 `/app/dist/waretrack.config.json`。要指定谁可以把应用放进 iframe，在运行时传入一份 CSP 源列表：
`docker run -e FRAME_ANCESTORS="'self' https://erp.example.com" -p 8787:8787 waretrack`。镜像里不包含 MCP
服务器。

在容器之外，服务器只监听本机。镜像必须监听容器的所有网络接口，所以 `-p 8787:8787` 也会把它暴露到网络上；
用 `-p 127.0.0.1:8787:8787` 可以让它只留在本机。

## 配置

设置来自四层：内置默认值、构建时变量、部署的 `waretrack.config.json`（或者一个
`window.WARETRACK_CONFIG` 对象），以及 URL。后一层覆盖前一层，但 URL 只能在部署允许的范围内收窄。

```json
{
  "$schema": "./waretrack.config.schema.json",
  "brand": { "name": "Acme Yard" },
  "user": { "name": "Li Wei", "role": "Dispatch Lead" },
  "language": "zh",
  "source": "live",
  "features": { "tour": false, "actions": false },
  "sites": { "WH-01": { "name": "Riverside Hub" } },
  "embedOrigins": ["https://erp.example.com"]
}
```

把它保存在 `index.html` 旁边；`public/waretrack.config.example.json` 可以作为起点，
`public/waretrack.config.schema.json` 描述了每一个字段。

- **功能开关。** `topbar`、`search`、`notifications`、`account`、`kpi`、`detail`、`controls`、`minimap`、
  `tracker`、`operations`、`timeline`、`interior`、`tour`、`capture` 和 `actions` 都可以单独关掉。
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
- **更多字段。** `quality` 用来固定或放开渲染档位（[docs/PERFORMANCE.md](docs/PERFORMANCE.md)）；
  `catalog`、`languages`、`messages` 和 `alerts` 用来加入承运商、产品、语言、文案和告警阈值
  （[docs/EXTENDING.md](docs/EXTENDING.md)）。

细节见 [docs/INTEGRATION.md](docs/INTEGRATION.md#configuration)。

## 嵌入

视图运行在 iframe 里。SDK 负责创建这个 iframe，并把 `postMessage` 包装成 Promise 和事件。它是一个没有任何
依赖的 ES 模块，构建产物是 `dist/sdk/waretrack-embed.js`（类型声明就在它旁边），所以部署了视图也就同时在 `/sdk/waretrack-embed.js`
提供了这个脚本。

```html
<div id="yard" style="height: 480px"></div>

<script type="module">
  import { embed } from 'https://yard.example.com/sdk/waretrack-embed.js'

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
<ware-track src="https://yard.example.com/" ui="compact" site="WH-03" style="height: 480px"></ware-track>
```

在运行视图的页面自身里，同一套 API 就是 `window.WareTrack`。

需要了解的几点：

- 跨源的宿主页面只有在它的源受信任时才会得到应答：要么列在部署配置的 `embedOrigins` 里，要么在构建时列在
  `VITE_EMBED_ORIGINS` 里。否则 `ready` 会在超时后被拒绝。
- 类型声明随 SDK 一起构建：`dist/sdk/waretrack-embed.d.ts` 以及它引用的 `dist/sdk/types/` 目录。把 SDK
  复制到别处时，请让两者保持在一起。
- 参考服务器会为 `/sdk/` 下的文件发送 CORS 响应头，所以跨源页面可以直接从它那里 import 这个模块。换成
  别的 Web 服务器时，要么给这个路径加上该响应头，要么把 `waretrack-embed.js` 复制到宿主应用里。

`embed-demo.html` 是一个使用 SDK 的模拟宿主应用：它以 `ui: 'compact'` 嵌入视图，可以切换站点、进入仓库、
切换主题和语言，并根据 `getState()` 列出卡车和告警。访问路径是 `/embed-demo.html`。全部选项、方法和事件，
`<ware-track>` 的属性，以及底层的 `postMessage` 协议，见
[docs/INTEGRATION.md](docs/INTEGRATION.md#part-b-embedding)。

## 交给 AI 助手使用

WareTrack 本身不带任何 AI 助手，但有两样东西让接入一个助手变得很省事。

**视图里的工具。** `tools()` 把宿主 API 以工具定义的形式返回（名称、描述、JSON Schema，以及取值为 `read`、
`view` 或 `operation` 的 `effect`），`callTool(name, input)` 执行其中一个，返回的结果可以原样交还给模型。
一共十二个：`get_state`、`find`、`select`、`clear_selection`、`go_to_site`、`show_network`、
`enter_building`、`exit_building`，以及四个操作类工具 `set_dock_closed`、`set_truck_held`、
`depart_truck_now` 和 `set_forklift_resting`。对于 `effect` 为 `operation` 的工具，宿主应当先征得人的同意
再执行。只读视图不会列出操作类工具；部署也可以加入自己的工具。

**不需要视图的 MCP 服务器。** `server/mcp.ts` 通过标准输入输出把场区提供给任何 MCP 客户端。它对接的是后端
协议，而不是浏览器。

```bash
npm run api          # 在一个终端里启动一个可对接的后端
npm run build:mcp    # 生成 dist-mcp/mcp.js
claude mcp add waretrack -- node /absolute/path/to/dist-mcp/mcp.js
```

它提供的工具是 `get_yard_overview`、`list_trucks`、`find_free_docks` 以及同样的四个操作类工具；加上
`--read-only` 就不提供操作类工具，`--api` 用来指向别的后端。

助手循环的示意代码、工具表以及 MCP 的细节，见
[docs/INTEGRATION.md](docs/INTEGRATION.md#tools-for-an-assistant)。

## 脚本

| 脚本 | 作用 |
| --- | --- |
| `npm run dev` | Vite 开发服务器，端口 5173（可用 `PORT` 修改），并在 `/api/v1` 提供参考 API |
| `npm run build` | 类型检查，把应用和演示宿主页面构建到 `dist/`，然后构建 SDK |
| `npm run build:sdk` | 把嵌入 SDK 构建到 `dist/sdk/waretrack-embed.js`，并把类型声明生成到 `dist/sdk/waretrack-embed.d.ts` 和 `dist/sdk/types/` |
| `npm run build:api` | 把独立的参考服务器打包到 `dist-api/` |
| `npm run build:mcp` | 把 MCP 服务器打包到 `dist-mcp/mcp.js` |
| `npm run api` | 构建并只运行参考 API，端口 8787 |
| `npm run serve` | 构建应用和 API，并从 8787 端口同时提供 |
| `npm run mcp` | 构建并在标准输入输出上运行 MCP 服务器，用于手动试用 |
| `npm run typecheck` | 对应用、SDK、服务器和配置文件执行 `tsc -b` |
| `npm run lint` | oxlint |
| `npm test` | 运行一次 Vitest |
| `npm run test:watch` | 以监听模式运行 Vitest |
| `npm run check` | 依次执行类型检查、lint、测试和构建 |
| `npm run preview` | 用 Vite 的预览服务器提供构建产物（不含 API） |

独立服务器支持 `--port`（或 `PORT`，默认 8787）、`--host`（或 `WARETRACK_HOST`，默认 `127.0.0.1`，只有本机
能访问；设为 `0.0.0.0` 才接受其他机器）、`--allowed-hosts`（或 `ALLOWED_HOSTS`，除 `localhost` 和 IP 地址外还接受的主机名，
例如放在反向代理后面时的公开域名）、`--static`（或 `STATIC_DIR`）、`--frame-ancestors`（或 `FRAME_ANCESTORS`，
一份 CSP 源列表，指定谁可以把应用放进 iframe；默认不发送）和 `CORS_ORIGIN`（默认 `*`：任何页面都可以读取
API；也可以是一份源列表，列出的源还可以发送命令）。来自其他源的页面发出的命令会被拒绝，除非该源在列表中。
MCP 服务器支持 `--api`（或 `WARETRACK_API`，默认 `http://localhost:8787/api/v1`）和 `--read-only`（或
`WARETRACK_READ_ONLY=1`）。

## 目录结构

```
src/
  app/            配置（config.ts：默认值、构建、部署配置、URL）、扩展点（extensions.ts）、
                  “减少动态效果”偏好（motion.ts），以及视图与 URL 之间的编解码
  backend/        参考后端的逻辑：把仿真发布为协议消息
  components/
    ui/           各个面板：顶栏与搜索、KPI 卡片、详情面板、作业面板与泊位时间轴、通知、相机控件、
                  小地图、运单追踪、轻提示、帧率读数、快捷键卡片，以及在场景无法绘制时顶替它的
                  SceneGuard.tsx
    warehouse/    各类实体的详情卡片
  data/           客户端主数据：站点及其场区布局、承运商、产品
  embed/          宿主 API：类型（api.ts）、基于 window.WareTrack 和 postMessage 的实现（bridge.ts），
                  以及它的工具（tools.ts）
  hooks/          巡视模式和界面缩放
  i18n/           t() 和中文词典
  protocol/       后端协议（contract.ts：快照、流消息、指令、Feed），以及视图和 MCP 服务器共用的
                  操作类工具（tools.ts）
  scene/          3D 部分：画布与帧循环、相机、程序化建模工具与模型、建筑、材质与贴花、叠加层、
                  渲染档位及其调节器（quality.ts）
    interior/     真实比例的库房：平面布置和场景
  sim/            world：状态、仿真、数据源与 feed、指令、告警、泊位历史、搜索（search.ts）、文案
  store/          Zustand 界面状态
  types/          领域类型
sdk/              嵌入 SDK：embed()、WareTrackClient、<ware-track> 元素
tsconfig.sdk.json SDK 类型声明的构建配置
server/           协议的 HTTP 实现（路由、Vite 开发插件、独立的 Node 服务器及其静态文件解析），
                  以及 MCP 服务器（mcpCore.ts、mcp.ts）
public/           原样提供的文件：图标、部署配置示例及其 JSON Schema
embed-demo.html   一个模拟的宿主页面，通过 SDK 嵌入视图
docs/             架构说明、集成指南、扩展说明、性能说明、未来计划、OpenAPI 描述、截图
```

| 文档（均为英文） | 内容 |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 各部分如何配合 |
| [docs/INTEGRATION.md](docs/INTEGRATION.md) | 后端协议、配置、嵌入、工具、MCP 服务器 |
| [docs/EXTENDING.md](docs/EXTENDING.md) | 不改源码时部署能加入什么，不能加入什么 |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | 一帧的开销、渲染档位、测过什么以及怎么自己测 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 已知缺陷、待定问题和还没做的想法 |
| [docs/openapi.yaml](docs/openapi.yaml) | 参考 API 的 OpenAPI 3.1 描述 |

## 现状

版本 0.1.9，见 [CHANGELOG.md](CHANGELOG.md)。演示模式和对接参考后端两种方式都已完整可用。目前还做不到的：

- 参考后端是一个仿真，没有身份认证，没有持久化，也没有真实数据。
- 构建产物认识五个站点。部署可以给它们改名、关掉其中几个，但不能新增、移动或重新布局：站点的几何信息
  （门、泊位、充电桩）和建筑样式是写在 `src/data/sites.ts` 和 `src/scene/buildings.ts` 里的代码，协议也不
  传输这部分。场区里的托盘和海运集装箱由本地生成，并非后端上报。
- 在室内，叉车服务哪辆卡车、是否在充电，来自实时的 world；它在卡车所在的门和货架之间行驶的路线由视图自行
  演绎，仅作示意。
- 实时模式下，泊位时间轴的历史从视图连接的那一刻开始。演示模式会回填一个合理的上午。
- 在两条时钟消息之间，客户端按“每 5 秒真实时间等于 1 分钟仿真时间”推进
  （`src/sim/world.ts` 中的 `SECONDS_PER_SIM_MINUTE`）。
- 没有历史回放，没有身份认证和角色。顶栏里显示的用户只是来自配置的一个标签，只读模式是视图的一项设置而不是
  权限。
- 手机布局只在桌面浏览器的手机和平板模拟（312 到 1023 像素宽，竖放和横放）里检查过，还没有在真机上试过；
  浏览器自身的地址栏和屏幕键盘在真机上的表现尚未验证。
- 一个页面里只有一个 world，所以一个 iframe 对应一个视图。同一个宿主页面上要放两个视图，就用两个 iframe。
- MCP 服务器有单元测试覆盖，并且已经通过标准输入输出对着参考后端实际驱动过；但还没有在 Claude Desktop、
  Claude Code 或 Codex 里试过。
- Docker 镜像和 CI 工作流都还没有实际运行过。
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
