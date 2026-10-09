# WareTrack

[English](README.md)

WareTrack 是一个仓储作业的 3D 视图：五个站点连成一片连续的场区，卡车、叉车、装卸泊位和库存随背后的业务状态
实时变化。它既可以跑内置的演示仿真，也可以通过一份很小的 HTTP 协议跟随物流后端；还可以嵌入到别的产品里，由宿主
页面通过一套 API 来驱动。技术栈是 React 19、TypeScript、React Three Fiber、three.js、Tailwind CSS v4、Zustand
和 Vite。场景里的所有物体都是程序化生成的几何体，没有任何模型文件。

<!-- screenshots -->
## 截图

图片放在 `docs/images/` 目录下，目前还没有提交。
<!-- /screenshots -->

## 能做什么

- **看场区运转。** 五个站点共用一张城市路网。卡车沿公路驶来，在门岗登记，倒车入位，由叉车一托一托地装卸，然后
  离开。活干完后叉车自己回到充电桩。
- **走进仓库内部。** 场区视图把建筑画成了微缩模型，这样五个站点才放得进一屏。进入室内后，库房按真实比例绘制：
  货架的满载程度跟随站点库存，每个泊位对应一扇门，卡车倒靠在门外，叉车在两者之间作业。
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

用两个标签页打开实时地址，看到的是同一个场区，因为这时仿真运行在服务器上。

## 操作方式

| 输入 | 动作 |
| --- | --- |
| 拖动、方向键 | 平移 |
| 滚轮、`+` / `-` | 缩放 |
| 右键拖动、Shift 拖动、`Q` / `E`、旋转按钮 | 转动场景（俯仰角固定） |
| 单指；双指 | 平移；捏合缩放、旋转转动 |
| 单击对象 | 选中：显示详情卡片和场景标签，相机滑过去 |
| 双击建筑 | 进入该建筑内部 |
| 双击其他对象 | 拉近到该对象 |
| 单击空地、`Esc` | 取消选中。在室内且没有选中任何对象时，`Esc` 退回场区 |
| 卡车或叉车卡片上的箭头按钮、`F` | 跟随它（仅场区内） |
| `1`–`5`、`0` | 跳到某个站点，或全网总览 |
| `H`、主页按钮 | 回到当前站点的默认视角 |
| `I`、门形按钮、站点卡片上的“进入仓库”按钮 | 进入当前站点的仓库内部，或退回场区 |
| `T`、播放按钮 | 开始或停止巡视。其他任意按键、点击或滚轮操作也会停止巡视 |
| `空格`、速度按钮 | 暂停或继续演示，或以 1×、2×、4× 运行。实时模式下不可用 |
| `M` | 显示或隐藏全网小地图（在上面单击或拖动即可飞过去） |
| `P`、镜头按钮 | 在透视镜头和真等轴测之间切换 |
| `/` | 聚焦搜索框；`↑` `↓` `Enter` 选择结果，`Esc` 退出 |
| 相机按钮 | 把场景保存为 PNG |
| 全屏按钮 | 进入或退出全屏 |

可选中的对象：站点、泊位、卡车、叉车、托盘、充电桩和海运集装箱。把鼠标悬停在作业面板的某一行上，场景里对应的
对象会高亮。铃铛图标打开告警和动态记录。在输入框里打字时，或按住 Ctrl、Alt、Cmd 时，快捷键不生效。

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

要对接其他后端，在构建时设置 `VITE_WORLD_SOURCE=live` 和 `VITE_API_BASE=https://host/api/v1`，或者在地址后
加上 `?source=live`。协议细节、状态码、示例报文以及如何编写其他传输方式，见
[docs/INTEGRATION.md](docs/INTEGRATION.md)（英文）；同一套 API 的 OpenAPI 描述在
[docs/openapi.yaml](docs/openapi.yaml)。

### Docker

镜像会构建应用和参考后端，并用同一个端口提供服务。

```bash
docker build -t waretrack .
docker run --rm -p 8787:8787 waretrack
```

之后应用位于 `http://localhost:8787/?source=live`。不带这个参数时，同一个页面会在浏览器里运行演示。构建时
设置项（`VITE_WORLD_SOURCE`、`VITE_API_BASE`、`VITE_EMBED_ORIGINS`）可以通过 `--build-arg` 传入。

## 嵌入

`?ui=compact` 只绘制场景、详情卡片和相机控件；`?ui=none` 只绘制场景。宿主页面通过同一套 API 驱动视图，可以
直接调用，也可以走 `postMessage`。

在用 iframe 嵌入视图的页面里：

```html
<iframe id="yard" src="https://waretrack.example.com/?ui=compact&site=WH-03"></iframe>
<script>
  const origin = 'https://waretrack.example.com'
  const frame = document.getElementById('yard')
  let id = 0
  const call = (method, ...params) => frame.contentWindow.postMessage({ waretrack: 1, id: ++id, method, params }, origin)

  window.addEventListener('message', (e) => {
    if (e.origin !== origin || e.data?.waretrack !== 1) return
    if (e.data.event === 'ready') call('getState')
    else if (e.data.event) console.log(e.data.event, e.data.data) // selection、site、alerts
    else console.log(e.data.id, e.data.ok ? e.data.result : e.data.error)
  })
</script>
```

在同一个页面里：

```js
const wt = window.WareTrack
const state = wt.getState() // 紧凑的 JSON 摘要：站点、泊位、卡车、叉车、告警
wt.select({ kind: 'truck', id: state.trucks[0].id })
const result = await wt.command({ type: 'dock.setClosed', dockId: 'WH-02:Bay 3', closed: true })
// { ok: true } 或 { ok: false, reason: 'not_found' | 'invalid_state' | 'invalid' | 'network' }
```

跨源的宿主页面只有在构建视图时被列入 `VITE_EMBED_ORIGINS` 才会得到应答。只有恰好列出一个源时，`ready` 事件
才会发给跨源的父页面；通用的握手方式、全部方法、事件和深链接参数见
[docs/INTEGRATION.md](docs/INTEGRATION.md#part-b-embedding)。

应用自带一个完整示例：`public/embed-demo.html` 是一个模拟的宿主应用，访问路径是 `/embed-demo.html`（开发时为
`http://localhost:5173/embed-demo.html`）。它用 `?ui=compact` 嵌入视图，通过 `postMessage` 驱动它（切换站点、
全网总览、选中对象、进入仓库、主题、语言），并根据 `getState()` 列出卡车和告警。

## 脚本

| 脚本 | 作用 |
| --- | --- |
| `npm run dev` | Vite 开发服务器，端口 5173（可用 `PORT` 修改），并在 `/api/v1` 提供参考 API |
| `npm run build` | 类型检查后把应用构建到 `dist/` |
| `npm run build:api` | 把独立的参考服务器打包到 `dist-api/` |
| `npm run api` | 构建并只运行参考 API，端口 8787 |
| `npm run serve` | 构建两者，并从 8787 端口同时提供应用和 API |
| `npm run typecheck` | 对应用、服务器和配置文件执行 `tsc -b` |
| `npm run lint` | oxlint |
| `npm test` | 运行一次 Vitest |
| `npm run test:watch` | 以监听模式运行 Vitest |
| `npm run check` | 依次执行类型检查、lint、测试和构建 |
| `npm run preview` | 用 Vite 的预览服务器提供构建产物（不含 API） |

独立服务器支持 `--port`（或 `PORT`，默认 8787）、`--static`（或 `STATIC_DIR`）和 `CORS_ORIGIN`（默认 `*`）。

## 目录结构

```
src/
  app/            启动配置（来自 URL 和构建时设置），以及视图与 URL 之间的编解码
  backend/        参考后端的逻辑：把仿真发布为协议消息
  components/
    ui/           各个面板：顶栏与搜索、KPI 卡片、详情面板、作业面板与泊位时间轴、通知、相机控件、
                  小地图、运单追踪、轻提示、帧率读数
    warehouse/    各类实体的详情卡片
  data/           客户端主数据：站点及其场区布局、承运商、产品
  embed/          宿主 API：window.WareTrack 和 postMessage 协议
  hooks/          巡视模式和界面缩放
  i18n/           t() 和中文词典
  protocol/       后端协议：快照、流消息、指令、Feed 接口
  scene/          3D 部分：画布与帧循环、相机、程序化建模工具与模型、建筑、材质与贴花、叠加层
    interior/     真实比例的库房：平面布置和场景
  sim/            world：状态、仿真、数据源与 feed、指令、告警、泊位历史、文案
  store/          Zustand 界面状态
  types/          领域类型
server/           协议的 HTTP 实现：路由、Vite 开发插件、独立的 Node 服务器及其静态文件解析
public/           原样提供的文件：图标，以及 embed-demo.html（演示嵌入 API 的模拟宿主页面）
docs/             架构说明、集成指南、OpenAPI 描述
```

各部分如何配合，见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)（英文）。

## 现状

版本 0.1.0。演示模式和对接参考后端两种方式都已完整可用。目前还做不到的：

- 参考后端是一个仿真，没有身份认证，没有持久化，也没有真实数据。
- 站点的几何信息（门、泊位、充电桩）是客户端数据，位于 `src/data/sites.ts`，协议暂时不传输这部分。场区里的
  托盘和海运集装箱由本地生成，并非后端上报。
- 在室内，叉车服务哪辆卡车、是否在充电，来自实时的 world；它在卡车所在的门和货架之间行驶的路线由视图自行
  演绎，仅作示意。
- 实时模式下，泊位时间轴的历史从视图连接的那一刻开始。演示模式会回填一个合理的上午。
- 在两条时钟消息之间，客户端按“每 5 秒真实时间等于 1 分钟仿真时间”推进
  （`src/sim/world.ts` 中的 `SECONDS_PER_SIM_MINUTE`）。
- 没有历史回放，没有身份认证和角色；顶栏里的登录用户只是占位。移动端布局比较基础。
- 尚未在不同机器上做过帧率基准测试。在地址后加上 `?stats` 可以看到帧率、帧时间、绘制调用数和三角形数。

## 参与贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。变更记录在 [CHANGELOG.md](CHANGELOG.md)，安全说明在
[SECURITY.md](SECURITY.md)。

## 许可证

[MIT](LICENSE)。Copyright (c) 2026 Kukutx。
