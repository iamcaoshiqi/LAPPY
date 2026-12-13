# Lappy 首页、专注与干员图鉴开发计划

> **执行方式**　后续开工时使用 `superpowers:executing-plans`，或按任务使用 `superpowers:subagent-driven-development`。每项完成后勾选 `- [ ]`，本次仅交付计划。

**目标**　打开首页先看到陪伴自己的干员，能快速切换预览、处理提醒、开始专注，也能用画册欣赏立绘或用蜂巢快速找人。

**架构**　保留现有 Electron 主进程和本地数据。渲染层负责布局和动效，桌宠以主进程回传为准，提醒沿用现有服务，所有专注界面共用同一个计时器。

**技术栈**　Electron 42、原生 JavaScript、CSS、Node Test、Playwright 的 Electron 测试接口。延续项目脚本加载方式，不新增运行时框架。

**设计依据**　2026-12-13 确认的四项范围及下文的状态表。以 Lappy 0.1.34（`8cdcecf`）为起点，对照[立绘构图](../../artwork-layout-2026-12-02.md)、[提醒](../../reminder-ui-2026-12-03.md)、[时间轴](../../focus-timeline-2026-12-04.md)和[专注详情](../../focus-detail-2026-12-05.md)。文中标为「建议」的是待实际体验校准的决定。

## 交付顺序

| 阶段 | 用户能看到什么 | 验收重点 |
| --- | --- | --- |
| 一 · 首页与提醒 | 大立绘、台词下方操作、可收起的今日提醒 | 面板展开不遮脸，内容变化时立绘不跳 |
| 二 · 悬浮 Dock | 四个固定头像，悬停放大，点按预览 | 勾只表示桌宠，快捷位和用户记录不丢 |
| 三 · 专注 | 常规、横向展开、沉浸三种布局 | 切换时计时连续，暂停与结束没有歧义 |
| 四 · 全部干员 | 四列玻璃画册与蜂巢头像 | 查找、筛选、查看详情、返回都不会误换桌宠 |

每阶段交付可单独试用的开发预览。先做前两阶段，确定首页空间和状态标记，再做时间轴展开，最后把相同的交互规则带到图鉴。优先在 Mac 上验收，同步检查 Windows 小窗布局。安装包、签名、发布和应用内更新另立计划。

## 全局约束

- 延续临光的暖白与香槟金、夜半的炭灰与冰蓝。复用 `src/appearance.css`，保留跟随系统、切换主题和折叠侧栏。没有额外装饰标题。
- 以 1020 × 740 默认窗口为设计起点，验收按实际内容区计算。使用项目原有 27 个干员与时装条目的立绘、头像和 108 个动作。草图用来对照构图和层级，图中重绘的角色、临时日期、错字和刻度偏差不进入产品。
- 从首页和图鉴点击「设为桌宠」才会应用选择。预览、悬停、看详情、换布局都不能改变桌宠。用条目 ID 区分同名时装。
- 保留快捷位、选择、提醒、计时和目标的既有存储及迁移规则。保留提醒页、专注详情页和动作预览。主面板关闭后提醒仍须送达。
- 鼠标、触控板和键盘都能完成主要流程。开启减少动态效果时关闭磁吸、倾斜、惯性和大幅位移，保留状态提示。切页或隐藏窗口后停止不可见的逐帧动画。

## 优先防止的五类问题

| 情况 | 预期 | 对应任务 |
| --- | --- | --- |
| 快速切换 A → B → A，B 的图片最后加载 | 保持 A 的画面和构图，旧请求不能覆盖 | 1 |
| 手动收起后收到提醒刷新，或保存失败 | 不擅自展开、不误报完成，恢复可重试的记录 | 2 |
| 预览黍时，拉普兰德仍在桌面，随后关闭桌宠 | 预览不变，勾随真实桌宠消失 | 3 |
| 结束弹窗打开时自然到点，或睡眠后恢复 | 只结算一次，弹窗和动画不再改写结果 | 4 |
| 头像移动、拖拽松手或筛选成一人 | 目标不逃离指针，不误开详情，结果仍可选 | 6 |

## 一　以立绘为主的首页与可收起提醒

### 任务 1　重排首页，稳定每位干员的构图

单行问候下突出中文名，英文名、时装名和台词随选择更新。「设为桌宠」和「查看详情」并排放在台词下方，释放底部整行。本步只移动按钮，任务 3 再接入真实桌宠状态。首页下方先保留快速选择和计时器的两个位置，统一底边。

**文件**　修改 `src/renderer/index.html`、`workbench.css`、`workbench.js`、`artwork-layout.js` 和 `src/data/artwork-layout.json`。下文未写目录的界面文件均在 `src/renderer/`。

- [x] 扩展 `scripts/check-artwork-layout.cjs` 的 `checkQuickSwitches`。延迟 B 解码，从拉普兰德开始，在页面内检查 `art.dataset.artwork === 'lappland'`，待 A → B → A 完成后再次检查。新增 `#home-show-pet` 位于 `.home-heading` 内的断言及首页人物安全区与遮挡检查，保留详情页原断言。
- [x] 运行 `node scripts/check-artwork-layout.cjs --quick`，确认新布局断言能识别旧版底部按钮或过小的主角构图。
- [x] 在 `artwork-layout.js` 中新增 `getHomeArtBounds(view: HTMLElement) → {x, y, width, height}`，按文字区、提醒最大可用宽度和下沿控制区预留脸部空间。底图延伸到玻璃下方，按条目微调 `home.focus`、缩放和位置，保持原图宽高比与详情页参数。用原图边缘透色营造环境光，第一版不做持续鼠标视差。
- [x] 延续 `renderArtwork(element, operator)` 的解码与过期请求保护。建议用 300–500 ms 交叉淡入，旧图保留自己的构图，最后一次选择生效。解码失败保留占位与资源提示，特殊全景和谬因天空层也要过渡完整。
- [x] 运行 `node scripts/check-artwork-layout.cjs`。27 个条目在临光和夜半下均需检查，重点看拉普兰德、黍、塔露拉、谬因、凯尔希·思衡托及长台词。检查标题与台词可读、脸部无遮挡、缩放无拉伸、切换无空白帧。通过后单独提交首页构图改动。

### 任务 2　让今日提醒按需展开

| 情况 | 首页表现 |
| --- | --- |
| 无提醒 | 单行「今日暂无提醒」，保留新增入口 |
| 有待办 | 默认展开，显示最多 3 条完整事项、时间与勾选框。空间不足时减少整行数量，保留「查看全部」 |
| 手动收起 | 显示「今日提醒 · 还剩 N 项」，点击标题重新展开。加号独立响应 |
| 全部完成 | 保留完成反馈，随后收成「今日提醒已全部完成」 |
| 仅剩被隐藏的到期事项 | 显示「其余到期提醒已隐藏」，允许进提醒页查看 |

**建议**　手动收起在当日当前应用会话内有效，换干员、切页和定时刷新都保留，跨天重算。点加号从首页打开轻量新增浮层，复用原表单与时间选择器，成功后回到首页，手动折叠时只更新数量。已有未保存编辑时优先保留草稿，引导返回原编辑页。

- [x] 在 `scripts/check-reminder-ui.cjs` 增加 0、1、3、4 条、长标题和全部完成场景。手动收起并刷新后检查 `assert.equal(await toggle.getAttribute('aria-expanded'), 'false')`，再展开并模拟勾选保存失败，确认勾选回滚且待办数不变。核对提醒展开前后立绘位置。
- [x] 执行 `node scripts/check-reminder-ui.cjs`，确认旧版缺少收起与新增入口。
- [x] 修改 `index.html`、`workbench.js`、`renderer.js`、`workbench.css`、`pages.css`。在 `renderWorkbenchReminders()` 内使用 `ReminderModel.todaySummary`、现有到期过滤与 `setReminderCompleted(id)`。标题按钮用 `aria-expanded` 关联列表，收起时焦点回标题。新增入口复用 `#reminder-form`、`saveReminders` 和现有校验，避免第二套存储或重复绑定。
- [x] 运行 `node scripts/check-reminder-ui.cjs`、`node scripts/check-reminder-pickers.cjs`、`node scripts/check-reminder-delivery.cjs`。折叠不影响投递，跨日、草稿、取消、保存失败及键盘回焦均正确。单独提交提醒交互。

## 二　悬浮 Dock 与真实桌宠状态

### 任务 3　四个快捷位，一套选择规则

| 用户动作 | 立绘与快捷位 | 桌宠 |
| --- | --- | --- |
| 悬停或键盘聚焦 | 显示姓名和时装名，悬停头像及邻居轻微放大 | 不变 |
| 单击快捷头像 | 原位预览，主题色环移到选中项 | 不变 |
| 点末尾网格图标 | 打开可搜索的快捷选择器，说明正在替换谁。选中后只替换当前位，取消不写入 | 不变 |
| 点「设为桌宠」 | 成功后显示「✓ 当前桌宠」，查看详情仍可用 | 勾标记真实桌宠，失败可重试 |
| 在其他入口更换或关闭桌宠 | 不移动四个位置，不强制切预览 | 更新或清除勾。当前桌宠不在四个快捷位时不显示勾 |

**文件**　`index.html`、`workbench.js`、`workbench.css`、`renderer.js`、`pages.css`。复用 `operator-selection.js` 的 `updateHomeQuickChoices`。继续默认取目录前四项，草图中的四人仅示例。图鉴中的蜂巢与 Dock 的更换浮层各自服务原有入口。

**兼容规则**　即使选中另一快捷位已有的干员，也只替换当前位。允许重复，不自动去重或重排。

- [x] 修改 `scripts/check-home-picker.cjs` 和 `scripts/check-focus-timeline.cjs`，将旧的整块快速选择面板断言替换成 `assert.ok(Math.abs(dock.bottom - timer.bottom) <= 1)`。增加预览与桌宠分离场景，检查 `assert.equal(checkedPetId, 'lappland')`、`assert.equal(previewId, 'shu')`，关闭后检查勾数为 0。
- [x] 运行 `node scripts/check-home-picker.cjs`，确认旧版把预览当作勾选的行为被捕获。
- [x] 以 `homeOperatorId` 表示预览，`appliedOperatorId` 表示实际桌宠。从首次加载和 `onPetSelection` 通知调用 `syncHomePetState(previewId: string, appliedId: string | null) → void`，仅更新勾、状态按钮和辅助读屏文本，遇到重复条目时勾优先落在当前位，否则仅标首个匹配项。桌宠已应用时保留查看详情及从详情设置其他动作的入口，防止重复应用及异步回调覆盖后来选择。
- [x] 用同一底部布局对齐侧栏、Dock 与专注面板。固定四个按钮的点击区域，仅变换头像内层。建议悬停主头像放大至 1.25 倍，邻居至 1.08 倍，离开复位。保留方向键、Home、End、Esc 和焦点返回。小窗选择器建议三列，长时装名可换行。
- [x] 运行 `node --test tests/operator-selection.test.js`、`node scripts/check-home-picker.cjs`、`node scripts/check-focus-timeline.cjs`。核对旧存档、四个位置、重复选择只改当前位、连续切换、详情页应用及侧栏折叠后的底边误差。通过后提交 Dock 与状态同步。

## 三　专注的三种界面

### 任务 4　一个计时器，三种布局

| 界面 | 显示内容 | 进入与离开 |
| --- | --- | --- |
| 常规 | Dock 和右侧计时卡底边对齐。运行时保留倒计时、暂停及结束 | 默认进入。新一轮开始自动展开，已收起时点「展开」继续查看 |
| 展开 | Dock 和干员操作淡出，时间轴横贯侧栏右侧的主区，保留立绘、侧栏和提醒。倒计时与指针居中 | 「收起」回常规，「沉浸」进入沉浸。保留专注详情入口 |
| 沉浸 | 隐去侧栏、主题、提醒、干员文字及 Dock。保留立绘、大号倒计时、全宽时间尺和控制 | 手动进入。「退出沉浸」或 Esc 回展开。建议只占满应用内容区，保持系统窗口尺寸和原侧栏偏好 |

**状态约定**　计时仍由 `ready / running / paused / finished` 决定。新增的 `compact / expanded / immersive` 只控制展示，不写入计时记录。

- 开始时 Dock 下沉淡出，卡片向左延展，边界融入底部渐变，数字和指针一同移到主区中心，立绘稳定。建议 500–650 ms，允许中途收起。指针固定，刻度从右向左流动。25 分钟剩余 14:32 时对应已用 10:28。
- 暂停留在原布局并冻结刻度，继续后保持用户选择。沉浸中建议指针静止 3 秒淡出控制，移动或键盘操作立即恢复，焦点在按钮上时不隐藏。
- 保留滑动结束确认和键盘等价操作。弹窗优先处理 Esc，取消后回原布局。确认结束按实际用时入账，自然完成沿用完成提示，两者都回常规。退出沉浸、收起和切页均不结算。
- 建议从详情页开始时保留详情，回首页显示展开。离开首页再返回保留本轮常规或展开选择，沉浸不跨页。重启恢复有效计时，运行或暂停默认回展开，结束回常规。保持现有时长、每日目标、历史非标准时长与今日累计规则。

**文件**　新增 `src/renderer/focus-layout.js` 和 `tests/focus-layout.test.js`，在 `index.html` 中于 `workbench.js` 前加载。修改 `workbench.js`、`workbench.css`、`renderer.js` 的视图切换。复用 `focus-timer.js`、`focus-timeline.js`、`focus-duration-picker.js`。

- [x] 为 `nextFocusLayout(mode, event) → mode` 写纯函数测试。断言 `nextFocusLayout('compact','start') === 'expanded'`、`nextFocusLayout('compact','resume') === 'compact'`、`nextFocusLayout('immersive','exit') === 'expanded'`、`nextFocusLayout('immersive','finish') === 'compact'`。覆盖上表其余路径。
- [x] 运行 `node --test tests/focus-layout.test.js`，确认新模块尚不可用。扩展 `scripts/check-focus-timeline.cjs`，在固定时钟下断言 `assert.equal(timer.deadline, before)`，结束确认期间自然到点只入账一次。
- [x] 以 `#home-view[data-focus-layout]` 驱动布局，复用同一组首页计时控件，保留详情现有时间尺。检查详情页通过 `#focus-start` 转发的操作，区分开始和继续。只在事件发生时改变布局，避免每秒刷新把手动收起重新展开。隐藏区域移出键盘导航，返回时恢复焦点。确保滑动弹窗、完成提示在沉浸层上方。
- [x] 运行 `node --test tests/focus-layout.test.js tests/focus-timer.test.js tests/focus-timeline.test.js`、`node scripts/check-focus-timeline.cjs` 和 `node scripts/check-focus-detail.cjs`。验收快速连续切换、重载、休眠恢复、窗口隐藏、减少动态效果和两入口的结束确认。通过后提交专注布局与切换。

## 四　全部干员的两种浏览方式

两种视图保留「卡片 / 头像」切换、搜索和职业筛选。点击或按 Enter 进入同一详情页，保留动作预览与「设为桌宠」。返回列表恢复原视图、关键词、职业、浏览位置和焦点。空结果可一键清空筛选。首页快捷位不随浏览变化。

交互参考　[卡片按压后翘起](https://bencho.dev/blocks/tilt) 与 [头像放大、邻居让位](https://bencho.dev/blocks/magnet-select)。仅借鉴手感，用现有原生渲染层实现。

### 任务 5　四列玻璃画册

**文件**　`index.html`、`pages.css`、`renderer.js`。沿用 `renderOperatorGrid()` 与 `showOperatorDetail(id, actionId)`。移除标题上下的辅助文案，职业筛选采用文字和选中下划线。

- [x] 扩展 `scripts/check-immersive-catalog.cjs`，保留 `assert.equal(firstRow.length, 4)` 和 3:4 比例，替换旧的双主题强制白字断言。新增 `assert.deepEqual(hitBoxAfter, hitBoxBefore)`，检查悬停仅内层移动、点击进入正确详情、返回定位。
- [x] 运行 `node scripts/check-immersive-catalog.cjs`，确认临光浅色磨砂、悬停及返回定位断言可以识别旧表现。
- [x] 卡片保留四列竖构图，使用原立绘焦点，小圆角、细高光和下部渐进磨砂。临光浅底深字，夜半深底浅字。干员名用宋体，时装名单列，长名称不截掉关键字。背景只取低强度色彩，避免光标移动时全屏闪变。
- [x] 在 `renderer.js` 中为列表容器一次性绑定 `bindAlbumTilt(grid: HTMLElement) → void`。以静止按钮计算相对坐标，卡面整体轻抬，指针所在角下沉，反光随动。建议最大倾角 6°–8°、放大不超过 1.03、抬升 4–6 px、回正 300–400 ms。按下轻压，移出、失焦、切页及换视图时复位；键盘仅显示焦点。
- [x] 运行 `node scripts/check-immersive-catalog.cjs` 和 `node scripts/check-detail-preview.cjs`。检查四角悬停、快速划过、双主题字色、长时装名、同名不同条目和返回位置。通过后单独提交画册。

### 任务 6　蜂巢头像

**文件**　新增 `src/renderer/avatar-honeycomb.js`、`tests/avatar-honeycomb.test.js`。修改 `index.html`、`renderer.js`、`pages.css` 和 `scripts/check-immersive-catalog.cjs`，复用同一份筛选结果和按钮。

- [x] 测试 `layoutHoneycomb(count, width, height) → Array<{x, y, diameter}>`。输入 0、1、3、7、27、54 项，检查 `assert.equal(points.length, count)`、非空结果坐标唯一、原始圆不重叠、单个结果居中，以及默认尺寸 27 项均可见。54 为模拟数据。
- [x] 运行 `node --test tests/avatar-honeycomb.test.js`，确认缺少布局实现。给 Electron 检查加入拖动后 `assert.equal(await detail.isVisible(), false)` 和松手后单击正常进入详情。
- [x] 移除头像外框，按交错行排列。27 项先试 5 / 6 / 5 / 6 / 5，直径建议 68–80 px，聚焦约 96–112 px，按真实可用高度收敛。仅周围一圈轻微让位，边缘减弱；固定底层命中区，悬停不重排。下方预留一行姓名与时装名，当前桌宠始终有勾。优先保证可点击和姓名清楚，空间不足允许平移。
- [x] 建议指针移动超过 6 CSS px 判为拖动，松手不触发选择。内容溢出时支持有边界的拖动、触控板滚动及短惯性，全部可见时不漂移。重筛后停止惯性、重新居中。方向键移到相邻头像，目标自动进入可见区，Enter / Space 打开详情，Tab 可离开。
- [x] 运行 `node --test tests/avatar-honeycomb.test.js`、`node scripts/check-immersive-catalog.cjs`。验证快速穿过头像、边缘放大、拖动取消、筛到一人或零人、重置、缩放及切回卡片后无残留位移。通过后单独提交蜂巢。

## 联合验收与交付

**准备**　各任务先补断言、确认旧版失败原因，再实现并验证。命令在仓库根目录执行，用隔离数据。当前项目未直接声明 Playwright，沿用脚本支持的 `PLAYWRIGHT_MODULE` 指向可用的 Playwright 包。先用 `node -e "console.log(Boolean(require(process.env.PLAYWRIGHT_MODULE || 'playwright')._electron))"` 确认返回 `true`。保留已有未提交改动，按任务只暂存相关差异。

| 检查范围 | 完成标准 |
| --- | --- |
| 真实素材 | 当前 27 项在两套主题各过一遍。按实际 1020 × 708、1200 × 800、1487 × 1018 内容区检查，侧栏展开和收起都有样例。文字、脸和按钮无遮挡 |
| 对齐与动效 | 常规态 Dock 与专注板底边误差 ≤ 1 CSS px，悬浮只变头像。指针和倒计时中心一致。切换前后无闪白、残留框、重复动画或计时重置 |
| 连贯操作 | 拉普兰德在桌面 → Dock 预览黍 → 展开提醒 → 开始专注 → 沉浸 → 退出并收起 → 图鉴筛选查看时装 → 返回首页。桌宠保持拉普兰德，计时不中断，明确应用后才换勾 |
| 无障碍与性能 | 只用键盘可以完成主要流程。环、勾、键盘焦点可区分，姓名和时装可读，状态提示不每秒重复朗读。空闲、隐藏后无多余逐帧循环，减少动态效果时无大幅位移 |
| 平台 | Mac 开发版先验收。Windows 模拟 1004 × 543、784 × 556、666 × 460 缩放，再在 Windows 实机检查显示缩放、触控板、文字及磨砂流畅度。模拟与实机结果分开记录 |

- [x] 合并各阶段改动后运行 `npm test`、`git diff --check`。按变更执行 `node scripts/check-workbench.cjs`、`node scripts/check-frosted-panels.cjs`、`node scripts/check-windows-layout.cjs`。把旧布局专属断言改为对应新标准，保留数据和交互回归；若某项基线已失败，分别记录原因。
- [x] 用临时配置保存双主题关键截图，录下 Dock 切人、三态往返、倾斜和蜂巢拖动。按上表记录通过、失败、未测。优先解决错换桌宠、错计时、漏提醒、数据丢失和操作不可达，再微调动效参数。
- [x] 交付开发预览、验收记录和未决项。Mac 体验确认后，按既有流程从届时的 main 开展 Windows 适配；不在本轮改版本号或发布。
