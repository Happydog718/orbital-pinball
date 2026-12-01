# 现代 Web 版《三维弹球》工程开发规范与分阶段执行手册（方案 A）

> **文档定位**：本文件为可直接交付给开发者或 AI 编程助手（如 GPT）执行的**工程级实施规范**。严格采用**零构建工具、零 `npm install`、浏览器原生 ES Modules + 本地离线 Three.js + Node 自动化物理测试**的方案，从头重写一款现代化真 3D 太空主题弹球游戏（致敬经典《三维弹球：太空军校生》）。

---

## 0. 执行铁律（Coding Agent 必读）

任何执行本规范的代码编写工作必须遵守以下硬性约束：

1. **禁止引入构建工具与在线 CDN 依赖**：不使用 Vite/Webpack/npm，所有第三方前端库（Three.js 及其 addons）必须锁定具体版本并存放在本地 `vendor/` 目录，通过 `index.html` 的 `<script type="importmap">` 加载，确保**彻底断网可运行**。
2. **渲染与物理单一数据源（Single Source of Truth）**：所有墙体、弧线导轨、挡板、弹柱、斜坡、目标靶、触发器的几何位置与尺寸必须唯一定义在 `js/config/tableLayout.js` 中，物理层和 Three.js 渲染层均从该配置动态构建，**严禁在渲染层和物理层分别硬编码坐标**。
3. **物理与逻辑层严格无头解耦**：`js/physics/`、`js/game/` 与 `js/input/inputQueue.js` 目录下的所有模块**严禁 `import` Three.js，严禁访问 `window` / `document` / `performance`**。必须保证纯 JS 逻辑与真实输入分发队列可直接由本机 `node`（v24）导入并执行确定性单元测试。
4. **分阶段交付与门禁验收**：必须严格按 `Phase 1 → Phase 5` 顺序推进。每个 Phase 结束后，必须跑通该阶段的全部**自动化测试命令**与**手动/离线验收清单**，确认达标后再进入下一 Phase，不得跳步或提前堆砌后续阶段特性。
5. **每次改动物理必跑回归**：凡修改 `js/physics/` 或 `js/config/tableLayout.js`，必须执行 `node --test tests/physics.test.mjs` 并确保全部用例通过。

---

## 1. 本地运行环境与工具约定

已确认本机（macOS）具备以下环境，无需额外安装任何软件包：

- **本地静态服务**：系统自带 `python3`（3.9.6）
  ```bash
  python3 -m http.server 8000
  ```
  浏览器访问 `http://localhost:8000` 进行预览和交互测试。
- **自动化测试运行时**：已配置到 `PATH` 的 `node`（v24.22.3，支持原生 ESM 与内置 `node:test` / `node:assert/strict`）
  ```bash
  node --test tests/physics.test.mjs
  ```
- **固定离线依赖版本**：Three.js 固定采用 **`0.170.0`**（或开发开始时指定的单一明确版本，全项目保持一致，禁止混用不同版本的 `three.module.min.js` 与 `addons/`）。

---

## 2. 全局坐标系、单位与核心接口契约

为避免 2D 物理、3D 渲染与角度方向产生歧义，全项目强制统一以下约定：

### 2.1 坐标系与物理单位
- **映射关系**：物理平面 `(x, z)` 与 Three.js 的水平面 `(x, z)` **1:1 严格对应**；Three.js 的 `+y` 为垂直于台面向上的高度。
- **方向约定**：
  - `x` 轴：`-x` 为球台左侧，`+x` 为球台右侧（发射道位于最右侧）。
  - `z` 轴：`-z` 为球台顶部（远端），`+z` 为球台底部（玩家与排水口方向）。
  - **重力方向**：模拟实体机台约 `7°` 倾角，台面重力沿 `+z` 方向，基准加速度 `GRAVITY_Z = 14.0`（单位/秒²，可在 `tableLayout.js` 集中调优）。
- **标准台面尺寸（世界单位）**：
  - 主台面宽度：`x ∈ [-5.0, 5.0]`（含最右侧发射道 `x ∈ [4.1, 4.85]`）
  - 主台面长度：`z ∈ [-9.0, 9.0]`（排水口判定线 `z > 8.95`）
  - 钢球标准半径：`BALL_RADIUS = 0.28`
- **挡板角度约定**：
  - 角度 `angle` 以 `+x` 方向为 `0` 弧度，在 XZ 平面中沿从 `+x` 转向 `+z` 为正（即 Three.js 绕 `Y` 轴旋转时注意符号统一，渲染层统一通过 `mesh.rotation.y = -flipper.angle` 映射，确保与物理线段端点 `end = pivot + L * (cos(angle), sin(angle))` 完全重合）。
  - 左挡板支点在左侧、向右下垂（休止角约 `+0.48 rad`，抬起角约 `-0.52 rad`）；
  - 右挡板支点在右侧、向左下垂（休止角约 `π - 0.48 rad`，抬起角约 `π + 0.52 rad`）。

### 2.2 固定时间步与子步参数
- **外层固定逻辑步长**：`FIXED_DT = 1 / 60` 秒；渲染层 `requestAnimationFrame` 的 `frameDt` 必须钳位在 `Math.min(frameDt, 0.05)` 以防止切标签页造成时间雪崩。
- **物理子步切分**：每个 `FIXED_DT` 切分为 `SUBSTEPS = 16`（等效 `960 Hz`，`SUB_DT = 1 / 960 ≈ 0.0010417 s`）。
- **防穿模速度与扫掠硬约束**：
  - 钢球最大线速度：`MAX_BALL_SPEED = 42.0`（单子步最大位移 `0.04375 < 0.16 * BALL_RADIUS`）。
  - 挡板最大角速度：`MAX_FLIPPER_OMEGA = 22.0 rad/s`，挡板有效长度 `L ≈ 1.45`（单子步尖端最大扫掠弧长 `0.0332 < 0.12 * BALL_RADIUS`）。

### 2.3 核心数据结构契约

```js
// BallState（物理球状态）
{
  id: 1,
  x: 4.48,
  z: 7.4,
  y: 0.28,           // 3D 显示高度（layer=0 时恒为 radius；layer=1 时由斜坡高度函数决定）
  vx: 0,
  vz: 0,
  radius: 0.28,
  layer: 0,          // 0 = 主台面，1 = 高架斜坡
  active: true,
  capturedBy: null,  // 如虫洞 id，捕获期间跳过常规积分
  captureTimer: 0,
  rampId: null,      // 当前所在斜坡 id
  rampT: 0           // 沿斜坡归一化进度 [0, 1]
}

// InputEvent（带时间戳的原始按键事件，由 DOM controls.js 或测试脚本写入 InputQueue）
{
  time: 1.012,       // 相对于模拟起点的秒数（单调递增）
  action: 'leftFlipper' | 'rightFlipper' | 'plunger' | 'nudgeLeft' | 'nudgeRight' | 'nudgeUp',
  pressed: true      // true = 按下，false = 松开
}

// InputSnapshot（由 InputQueue 按每个 FIXED_DT 依次消费 InputEvent 后生成的单步快照）
{
  leftFlipper: false,
  rightFlipper: false,
  plungerHeld: false,
  plungerReleased: false, // 本固定步是否发生松开发射边沿（防止一帧内快按快松丢发射）
  nudgeX: 0,              // -1 | 0 | 1（单步脉冲）
  nudgeZ: 0               // -1 | 0（向上轻推机台脉冲）
}

// PhysicsEvent（物理层向游戏逻辑、特效、音效广播的标准事件）
{
  type: 'bumper' | 'wall' | 'flipper' | 'slingshot' | 'target' | 'rollover'
      | 'ramp_enter' | 'ramp_exit' | 'ramp_rollback' | 'wormhole_enter'
      | 'wormhole_eject' | 'plunger_launch' | 'drain' | 'nudge' | 'ball_ball',
  phase: 'enter' | 'hit' | 'exit', // 传感器类严格区分 enter/exit；碰撞类用 hit（含防重入冷却）
  time: 12.34,
  ballId: 1,
  entityId: 'bumper_1',
  x: 0.0,
  z: -2.0,
  nx: 0.0,
  nz: 1.0,
  impactSpeed: 14.5,
  meta: {}
}
```

### 2.4 时间戳输入分发与防丢键机制（`js/input/inputQueue.js`）
- **问题根源**：在 `30fps` 等较低渲染帧率下，一次 `requestAnimationFrame` 可能连续推进 `2` 个 `FIXED_DT` 物理步；若仅在渲染帧读取布尔按键状态，玩家在两帧之间快速“按下又松开”的短促挥板或点按发球动作会彻底丢失。
- **实现规则**：
  1. `controls.js` 仅监听 `keydown` / `keyup` 并记录高精度时间戳 `time`，将 `InputEvent` 推入无头模块 `InputQueue`；
  2. `world.advanceFrame(frameDt, inputQueue)`（`main.js` 与 `tests/physics.test.mjs` 共用同一套外层累加器）每推进一个固定物理步 `[simTime, simTime + FIXED_DT)`，就从 `InputQueue` 消费所有 `event.time <= simTime + FIXED_DT` 的事件；
  3. **最小脉宽保底（防吞键）**：若同一动作在单个 `FIXED_DT` 窗口内同时出现 `pressed: true` 与 `pressed: false`，本步必须保证 `pressed = true` 生效（若为 `plunger` 则在本步先蓄力并标记松开触发或延至下一步初释放），松开状态自动延迟到紧邻的下一个 `FIXED_DT` 步生效，确保任意极短快按都不会消失。

---

## 3. 目标项目目录结构（按阶段标注）

每个文件后标注首次创建的阶段（`[P1]` ~ `[P5]`），**不要在早期阶段提前建空文件**：

```text
弹力球/
├── 现代Web三维弹球_方案A规划.md          # 本开发规划文档
├── index.html                           # [P1] 页面入口、importmap、Canvas 与 HUD 容器
├── css/
│   └── style.css                        # [P1] 基础布局；[P3] 升级为太空指挥台与点阵屏样式
├── vendor/
│   └── three/                           # [P1] 离线 Three.js 核心；[P3] 补齐后期处理 addons
│       ├── three.module.min.js          # [P1] Three.js 0.170.0 核心 ESM
│       └── addons/                      # [P3] EffectComposer / RenderPass / UnrealBloomPass / ShaderPass / CopyShader / LuminosityHighPassShader
├── tests/
│   └── physics.test.mjs                 # [P1] 自动化物理与跨帧率确定性回归测试；[P2/P5] 持续扩充
└── js/
    ├── main.js                          # [P1] 应用启动、固定步长主循环、事件分发调度
    ├── config/
    │   └── tableLayout.js               # [P1] MVP 台面几何；[P2] 扩充完整太空球台与斜坡数据
    ├── physics/
    │   ├── vector.js                    # [P1] 2D 向量、点到线段最近点、角度工具
    │   ├── collision.js                 # [P1] 圆 vs 线段 / 圆弧 / 圆形弹柱 / 旋转胶囊体挡板（含扫掠法线）
    │   ├── flipper.js                   # [P1] 挡板角速度、行程限位与接触点动量传递
    │   ├── plunger.js                   # [P1] 弹簧蓄力发射与单向止回门
    │   ├── world.js                     # [P1] 固定子步积分、事件队列、排水判定；[P2] 斜坡/虫洞；[P5] 球-球碰撞
    │   ├── ramp.js                      # [P2] 2.5D 高架斜坡层切换、上坡减速与失速回滚
    │   └── nudge.js                     # [P2] 摇台冲量、衰减计数与 TILT 倾斜锁定
    ├── game/
    │   ├── gameState.js                 # [P1] 球数、待发/进行/排水重置状态；[P2] TILT/救球；[P5] 多球管理
    │   ├── scoring.js                   # [P4] 分数、倍率、连击与 localStorage Top 10 排行榜
    │   ├── ranks.js                     # [P4] 9 级太空军衔表与晋升逻辑
    │   └── missions.js                  # [P4] 任务状态机（演习、补油、虫洞、超空间、突袭）
    ├── render/
    │   ├── scene.js                     # [P1] 场景/基础相机/灯光；[P3] Bloom 与 3 视角切换
    │   ├── tableMesh.js                 # [P1] 由 tableLayout 自动构建 3D 台面/墙/挡板/弹柱；[P2/P3] 机关与 PBR 升级
    │   ├── ballMesh.js                  # [P1] 金属球渲染（支持多球池）；[P3] 高速光效拖尾
    │   └── effects.js                   # [P3] 撞击粒子火花、弹柱脉冲光环、镜头微震动
    ├── input/
    │   ├── inputQueue.js                # [P1] 无头时间戳输入队列与固定步消费（防低帧率丢键，供测试共用）
    │   └── controls.js                  # [P1] 浏览器键盘监听，将按键时间戳事件写入 inputQueue
    ├── audio/
    │   └── soundEngine.js               # [P4] Web Audio API 科幻合成器音效库
    └── ui/
        └── hud.js                       # [P1] 极简调试/状态条；[P3/P4] 右侧太空指挥台 HUD 与点阵屏
```

---

## 4. 分阶段开发实施计划

---

### Phase 1：离线底座 + 高精度物理 MVP + 极简 3D 试玩闭环

#### 1.1 阶段目标（严格收紧完成线）
完成一个**离线可玩、物理可靠、测试全绿**的最小闭环：
> **“一颗钢球从发射道蓄力发射 → 经过单向门进入主台面 → 由双挡板稳定接停与瞄准抽射 → 撞击 1 个电磁弹柱与 1 个可瞄准目标 → 落入底部排水口 → 自动重置并开始下一球。”**

#### 1.2 涉及文件
- 新建：`vendor/three/three.module.min.js`、`index.html`、`css/style.css`
- 新建：`js/config/tableLayout.js`、`js/physics/vector.js`、`js/physics/collision.js`、`js/physics/flipper.js`、`js/physics/plunger.js`、`js/physics/world.js`
- 新建：`js/game/gameState.js`、`js/input/inputQueue.js`、`js/input/controls.js`、`js/render/scene.js`、`js/render/tableMesh.js`、`js/render/ballMesh.js`、`js/ui/hud.js`、`js/main.js`
- 新建：`tests/physics.test.mjs`

#### 1.3 具体实现做法
1. **离线 Three.js 准备**：
   - 下载固定版本 Three.js（`0.170.0`）的 `three.module.min.js` 至 `vendor/three/three.module.min.js`。
   - 在 `index.html` 配置本地 `importmap`：
     ```html
     <script type="importmap">
     {
       "imports": {
         "three": "./vendor/three/three.module.min.js"
       }
     }
     </script>
     ```
2. **数据驱动的 MVP 台面配置（`js/config/tableLayout.js`）**：
   - 顶部的半圆拱顶（用多段平滑折线或圆弧段描述，引导发射出的球顺滑滑入主台面左上方）。
   - 外框边界墙 + 发射道内隔墙 + 顶部单向止回门（`oneWayGate`：仅允许 `vz < 0` 或法向同侧穿过，反向按实体墙阻挡）。
   - 底部左右倾斜引流护板（Inlane Guides），平滑衔接左右双挡板支点，确保球滚下挡板时无台阶卡顿。
   - 1 个中上部电磁弹柱（`bumper_1`，固定最小弹射速度 `minBounceSpeed = 16.0`）。
   - 1 个位于中左或中上的可瞄准立靶（`target_1`，击中后高亮闪烁并计分，用于验收“玩家能否有意识瞄准”）。
   - 发射道底部的蓄力弹簧（`plunger`）与底部排水线（`drainZ = 8.95`）。
3. **高精度防穿模物理引擎（`js/physics/`）**：
   - **子步推进**：`world.stepFixed(input)` 内循环 `SUBSTEPS = 16` 次，每步顺序：更新挡板角度 → 更新弹簧 → 积分球位移与重力 → 检测挡板碰撞 → 检测墙体/单向门/弹柱/目标碰撞 → 钳位最大球速 → 排水检测。
   - **旋转挡板胶囊体碰撞与扫掠防穿底（核心）**：
     - 将挡板建模为半径渐变的胶囊体（支点半径 `r0 = 0.24`，尖端半径 `r1 = 0.14`，也可首版用均匀半径 `0.18` 或分段插值半径 `r(t) = lerp(r0, r1, t)`）。
     - 求球心到挡板中心线段 `[pivot, tip]` 的最近点 `C`（参数 `t ∈ [0, 1]`）。
     - **扫掠法线防穿底**：记录本子步挡板的角速度 `omega`。若 `|omega| > 0.1`（挡板处于主动挥动状态），计算挡板向挥动前方指出的单位法向量 `sweepNormal`；若球在本子步开始前位于挡板挥动前方一侧、但当前球心因高速扫掠接近或轻微越过中心线，强制将推出法线取为 `sweepNormal` 并把球推至挡板前方安全距离，彻底杜绝快速抬板穿底。
     - **接触点线速度传递**：接触点距支点矢量 `rVec = (C.x - pivot.x, C.z - pivot.z)`，挡板在该点的瞬时线速度 `vFlipper = (-omega * rVec.z, omega * rVec.x)`。计算球相对接触点的法向相对速度 `vRelN = dot(vBall - vFlipper, normal)`，若 `vRelN < 0` 则施加弹性恢复冲量（挡板休止/接球时采用较低恢复系数 `e = 0.25~0.35` 便于稳定接停 Cradle；主动挥动击球时 `e = 0.65` 并保留切向摩擦分量以实现精准控向）。
   - **蓄力弹簧与弱发球手感**：按住 Space 压缩弹簧（`charge ∈ [0, 1]`），松开时若球在发射区底部接触弹簧，按 `launchSpeed = lerp(14, 36, charge)` 沿 `-z` 发射。
     - **刻意保留的真实蓄力区间**：在 `GRAVITY_Z = 14.0`、初始球位 `z = 7.4`、顶部止回门接近台顶（`z ≈ -7.5`）的参数下，极短轻点（`v ≈ 14`）上升约 `7` 个单位后会自动滑回弹簧位，允许玩家重新蓄力；足量蓄力（如 `charge >= 0.65`）即可顺利冲过顶部单向止回门进入主台面。
4. **极简 3D 渲染与基础 HUD（`js/render/`, `js/ui/hud.js`）**：
   - `tableMesh.js` 完全遍历 `tableLayout.js` 生成台面底板、立墙网格、挡板网格、弹柱圆柱、立靶块与弹簧柱。
   - 钢球使用高金属度材质（`metalness: 0.9, roughness: 0.15`），球与挡板位置每帧直接同步物理状态。
   - HUD 显示当前球数（如 `BALL 1/3`）、基础得分、弹簧蓄力进度条、当前 FPS 与按键提示。
5. **自动化回归测试套件（`tests/physics.test.mjs`）**：
   - 使用 `node:test` 与 `node:assert/strict` 编写至少 **7 组可复现测试**（碰撞断言统一取几何允许穿透容差 `EPS = 0.02`）：
     1. **挡板尖端急挥防穿底测试（必中球路）**：将几乎静止的球放在左挡板尖端正面，触发 `leftFlipper = true`，**逐子步**校验球心到当前挡板正面平面的有向距离始终满足 `signedDist >= -(flipperRadius + EPS)` 且从未越过挡板中心线落入背面，同时获得明显向上速度（`vz < -5`）。
     2. **挡板尖端外擦过防误撞测试（Near-Miss）**：将球放在挡板扫掠包络外侧（距尖端扫掠弧最小净空 `>= 0.05`）并急挥挡板，断言**零挡板碰撞事件**、球不被隔空击飞。
     3. **高速来球抽射与擦边测试**：以 `vz = 30` 从多个 `x` 偏移射向挥动中的挡板，逐子步检查相对挡板正面平面的有向距离，断言零穿模。
     4. **斜墙与锐角墙角逐子步防穿模测试**：高速射向主台面内侧斜墙与两墙锐角交汇处，**逐子步**针对相关斜墙与外墙的正面法线校验 `signedDist(ballPos, wallPlane) >= ball.radius - EPS`（禁止只做全局 `x ∈ [-5, 5]` 粗校验），且速度始终有限无 `NaN`。
     5. **长按挡板接停球（Cradle）测试**：按住左挡板，让球沿左侧引流道自然滚入挡板夹角，模拟 2 秒后断言球稳定停留在挡板槽内（速度 `< 0.5` 且未弹飞、未漏掉）。
     6. **弱发球回滑重试 & 足量蓄力过门测试**：极短蓄力发射断言球半途失速滑回弹簧位并可二次蓄力发射；足量蓄力发射断言顺利通过顶部单向门进入主台面，且反向无法倒流回发射道。
     7. **跨帧率确定性 + 单帧内快按快松防丢键测试**：直接走游戏真实的 `InputQueue + world.advanceFrame()` 输入分发与累加器路径，构造带时间戳的输入序列——**显式包含在 `30fps` 单帧间隔（`33.33ms`）内完成的短促“按下又松开”挥板与点按发球事件**——分别以 `30fps`、`60fps`、`120fps` 推进 3 秒，断言三者的发射次数、挡板触发次数完全一致，且最终球的 `(x, z, vx, vz)` 误差 `< 1e-6`。

#### 1.4 Phase 1 验收标准
- [ ] **离线验收**：断开电脑网络 → 浏览器打开 DevTools 勾选 `Disable cache` → 刷新 `http://localhost:8000` → 控制台零报错、3D 球台正常渲染并可发球。
- [ ] **自动化测试验收**：运行 `node --test tests/physics.test.mjs` 全部 7 组用例 100% 通过。
- [ ] **手感验收（人工试玩）**：
  - 轻点空格球能滑回弹簧重试，蓄力充足能冲过止回门进入台面；
  - 快速短按挡板键（即使在低帧率窗口下）不丢响应；尖端该击中时有力弹出、擦过尖端外侧时不隔空误撞；
  - 长按左/右挡板可以稳稳接住滚下来的球（Cradle）；通过早挥/晚挥挡板能有意识打向左侧、目标靶或弹柱；
  - 球掉入排水口后自动切换到下一球，3 球结束后可按 `R` 重新开局。

---

### Phase 2：完整太空球台 + 2.5D 可回滚高架斜坡 + 机关与 TILT

#### 2.1 阶段目标
将 MVP 球台升级为完整的《太空军校生》风格球台，补齐**立体 2.5D 可回滚斜坡**、全部经典机械/电子机关与摇台 TILT 规则。

#### 2.2 涉及文件
- 修改：`js/config/tableLayout.js`、`js/physics/world.js`、`js/game/gameState.js`、`js/render/tableMesh.js`、`tests/physics.test.mjs`
- 新建：`js/physics/ramp.js`、`js/physics/nudge.js`

#### 2.3 具体实现做法
1. **扩充完整球台布局（`tableLayout.js`）**：
   - **顶部 3 条翻滚通道（Rollover Lanes）**：3 个传感器区域 + 4 根短分隔柱；球经过即点亮该灯，全亮升级全局倍率（`1x → 2x → 3x → 5x → 10x`）并重置闪烁。按左/右挡板时支持已点亮灯光循环左移/右移（Lane Change）。
   - **4 个可升级电磁弹柱（Attack Bumpers）**：菱形排布在中上部，撞击累计达阈值后升级颜色与单次分值（Lv.1 蓝 → Lv.2 青 → Lv.3 橙 → Lv.4 红）。
   - **左右三角回弹器（Slingshots）**：位于挡板上方两侧，面向台内的斜边配置高回弹响应（`minBounceSpeed = 15.0`），背面为普通弹性墙。
   - **3 联掉落靶（Drop Targets）**：击中后物理碰撞体临时下沉隐藏；3 个全倒后重置并激活左侧外滑道 **防漏球激光护盾（Kickback）**。
   - **燃料槽灯带（Fuel Lanes）**：6 盏燃料灯随时间缓慢衰减熄灭，经过燃料通道或击中靶标重新注满。
   - **黑洞 / 虫洞（Wormhole）**：球中心进入吸附半径且速度低于阈值时捕获球 `0.8s`，期间屏蔽常规物理，倒计时结束按指定出口方向高速喷射并广播 `wormhole_eject`。
   - **开局救球保护（Ball Save）**：每球发出进入主台面后的前 `8 秒` 内若意外排水，自动免费重新发球。
2. **物理接触与玩法计数防重入规则（`enter / stay / exit` 状态追踪）**：
   - 由于每个逻辑步包含 `16` 个物理子步，严禁把“单子步几何重叠”直接等同于“玩法触发一次”。
   - 在 `world.js` 中按复合键 `${ballId}:${entityId}` 维护活动接触表（`activeContacts`）与冷却时间戳（`hitCooldowns`）：
     - **传感器类机关**（翻滚通道 Rollover、燃料道 Fuel、斜坡触发器、虫洞吸附区）：严格跟踪 `enter`（上一子步未重叠 → 本子步重叠）、`stay`（持续重叠，**不重复广播加分/点亮事件**）、`exit`（上一子步重叠 → 本子步分离）。只有完整经历 `exit` 后再次 `enter` 才允许触发第二次。
     - **实体撞击类机关**（电磁弹柱 Bumper、掉落靶 Target、回弹器 Slingshot）：除分离检测外增加最小计分去抖间隔（`50ms`），防止球低速贴靠弹柱抖动时瞬间刷爆“撞击 12 次”类任务。
3. **2.5D 高架斜坡系统（含冲不上去回滚，`js/physics/ramp.js`）**：
   - 斜坡由**入口触发器、双向路径控制点（或分段中心线）、左右护栏线段、坡度函数 `slope(t)` 与高度函数 `height(t)`** 构成。
   - **进坡**：`layer === 0` 的球从下方以向上速度穿过斜坡入口阈值时，切入 `layer = 1`，绑定 `rampId`。
   - **坡上真实物理**：
     - 球在 `layer = 1` 仅与该斜坡专属的左右护栏碰撞（完全越过下方 `layer = 0` 的弹柱和墙壁）；
     - 除台面基准重力外，额外施加沿坡道切线向下的爬坡重力分量 `g_ramp_extra * slope(t)`；
     - 实时计算球沿斜坡的投影进度 `rampT ∈ [0, 1]`，并更新 3D 高度 `ball.y = ball.radius + height(rampT)`。
   - **两条自然结局**：
     - **重击过坡**：球到达坡顶并穿过出口阈值（`rampT >= 1.0`），平滑下落切回 `layer = 0`（落入回流导轨直接回到挡板区），广播 `ramp_exit` 奖励。
     - **轻击失速回滚**：球未到坡顶速度降为 0 后，在坡度重力作用下自然倒滚，沿斜坡护栏退回入口（`rampT <= 0` 且速度指向坡外）时无缝切回 `layer = 0` 落回主台面，广播 `ramp_rollback`。
4. **摇台与倾斜锁定（`js/physics/nudge.js`）**：
   - 按 `X`（向左推）、`.`（向右推）、`↑` / `W`（向上推）时，对台面所有自由球施加短暂水平冲量，并累积一个随时间指数衰减的 `tiltHeat` 能量值。
   - 第一次接近阈值发出 `WARNING` 提示；短时间连续猛摇超过阈值触发 **TILT**：本球剩余时间内禁用双挡板、弹柱与回弹器，直至球自然排水后解除。
5. **扩充自动化测试（`tests/physics.test.mjs`）**：
   - 新增 **传感器防重入测试**：将球停在同一翻滚通道内持续 `0.5s`，断言仅广播 **1 次** `rollover`（`phase: 'enter'`）事件；移出通道并再次进入后，断言触发第 **2 次**；同步验证球贴靠弹柱不产生单帧重复刷分。
   - 新增 **斜坡轻击回滚测试**：以低初速将球送入斜坡入口，断言球最高点 `0.15 < maxRampT < 0.85`，随后速度反向并成功退回 `layer === 0` 且触发 `ramp_rollback` 事件。
   - 新增 **斜坡重击通关测试**：以高初速送入斜坡入口，断言球越过坡顶触发 `ramp_exit` 并安全落回 `layer === 0`。
   - 新增 **单向门与 TILT 测试**：验证主台面反向撞击单向门被拦截；连续 3 次摇台后触发 TILT 且挡板输入失效。

#### 2.4 Phase 2 验收标准
- [ ] 运行 `node --test tests/physics.test.mjs` 全部用例（含 Phase 1 + Phase 2 新增）100% 通过。
- [ ] 手工试玩验证：轻击斜坡能明显看到钢球爬到半空中停住再倒滚回台面；重击能飞越斜坡进入回流道。
- [ ] 顶部翻滚道可正常按挡板键循环移灯；虫洞能稳定吸球并喷出；连续摇台能正确触发警告和 TILT。
- [ ] 持续试玩 5 分钟以上无死角卡球。

#### 2.5 实机试玩动线修正（进入 Phase 3 前必须完成）
- **实测暴露问题**：实机试玩与仿真均复现出，当前蓄力 `50% ~ 100%` 发球后，钢球会沿顶部拱顶贴着笔直的左侧外墙（`x = -4.85`）一路直冲到底，直接掉入左外滑道触发救球或排水，玩家连挡板都碰不到球。
- **修改做法（严格遵守单一数据源，`tableLayout.js` 驱动物理与 `tableMesh.js` 渲染）**：
  1. **顶部左上角导流**：在顶部拱顶左端或左上壁（约 `z ∈ [-7.0, -4.5]`）增加向台内折返的导流墙/弧段，使 `50% ~ 100%` 中高蓄力发球绕顶后自然折入**顶部 3 条翻滚通道**或**中上部 4 弹柱群**（同时保留中低蓄力控力瞄准不同通道的 Skill Shot 手感）。
  2. **封死左墙直通左外滑道的直道**：在左外滑道入口上方（左外墙与 `outlane-divider` 上端之间）增设经典**分流橡胶挡柱（Outlane Post）**或内收导流壁，把贴左墙下落的球弹向**左内滑道（左挡板接球区）**或弹回主台面；确保左外滑道仅在激烈弹射时以刁钻角度偶发掉入，但仍保持左外滑道可进入以便正常触发 Kickback 护盾。
  3. **补充自动化开球动线回归测试（`tests/physics.test.mjs`）**：
     - 遍历 `50% ~ 100%`（步进 `5%`，共 11 档）蓄力发球且不操作挡板，断言**没有任何一档力度会直接贴左墙掉进左外滑道自杀**（每档进入主台面后必须先命中翻滚道/弹柱/靶标或进入挡板可击打区，而非无交互直落外滑道）；
     - 保持原有全部 29 项回归测试（含全蓄力发球不卡门、左外滑道 Kickback 救球、左靶标旁不卡球）100% 通过。
- **补充验收标准**：
  - [ ] 人工试玩时，半蓄力到满蓄力（`50% ~ 100%`）开球均能稳定落入顶部通道、弹柱群或左右挡板区，开局体验流畅爽快，不再出现“满力发球直通左外滑道自杀”。

---

### Phase 3：现代 3D 视觉升级 + 粒子特效 + 右侧太空指挥台 HUD

#### 3.1 阶段目标
在不破坏物理精度和 60fps 帧率的前提下，将画面从“几何原型”升级为**具有霓虹太空质感的现代 3D 弹球机台**，并完成右侧太空指挥台 HUD。

#### 3.2 涉及文件
- 新增离线依赖：`vendor/three/addons/`（与 `0.170.0` 版本完全一致的 `EffectComposer.js`、`RenderPass.js`、`UnrealBloomPass.js`、`OutputPass.js` 及它们内部引用的 shader/utils 文件），并更新 `index.html` 的 `importmap`。
- 新建：`js/render/effects.js`
- 修改：`js/render/scene.js`、`js/render/tableMesh.js`、`js/render/ballMesh.js`、`js/ui/hud.js`、`css/style.css`、`index.html`

#### 3.3 具体实现做法
1. **PBR 材质与环境光照升级**：
   - 使用程序化生成的 `PMREMGenerator` 简易深空金属环境反射贴图（无需外部 HDR 图片文件），让高反光镀铬钢球呈现逼真的金属高光与轨道倒影。
   - 机台底板使用程序化 `CanvasTexture` 绘制深空星图网格、指示箭头、燃料刻度与复古科幻涂装（代码生成、零外部图片依赖）。
   - 高架斜坡采用半透明玻璃质感材质（`MeshPhysicalMaterial` 或 `transparent + emissive` 发光边条），清晰呈现钢球在空中滑行的立体层次。
   - 台面各指示灯（翻滚灯、燃料灯、任务灯、护盾灯）采用真实发光材质 + 局部点光源动态开关/呼吸闪烁。
2. **Bloom 辉光与 3 种动态视角（`js/render/scene.js`）**：
   - 接入离线 `EffectComposer + RenderPass + UnrealBloomPass`，控制阈值（`threshold ≈ 0.78`）仅让霓虹导轨、弹柱光环、发光箭头与火花泛光，避免画面过曝发糊。
   - 按 `C` 键平滑插值切换 3 种相机视角：
     1. `CLASSIC`（经典高空俯视，视野最全）；
     2. `DYNAMIC`（轻微跟随主球 `z` 坐标前倾后仰，临场感强）；
     3. `COCKPIT`（更低仰角的沉浸机台玻璃罩视角）。
3. **打击感特效（`js/render/effects.js` & `ballMesh.js`）**：
   - 订阅 `PhysicsEvent`：撞击弹柱/回弹器/目标靶时，在碰撞点生成短暂粒子火花（对象池复用，避免 GC 抖动）并触发弹柱网格缩放脉冲与局部闪光；
   - 强力撞击与摇台时触发轻微相机震动（Screen Shake，快速衰减，不干扰视线）；
   - 钢球高速运动时渲染半透明能量尾迹（短几何带或对象池残影）。
4. **右侧太空指挥台 HUD（`js/ui/hud.js` & `css/style.css`）**：
   - 整体采用“左侧 3D 机台（占约 72% 宽） + 右侧星际控制台（约 28% 宽，固定最小宽度 `300px`）”布局，致敬经典 XP 比例并适配宽屏。
   - 控制台组件：
     - **点阵 LED 消息屏（Dot-Matrix Display）**：实时播报事件（如 `HYPERSPACE RAMP! +25,000`、`WORMHOLE WARP!`、`TILT WARNING`、`BALL SAVED`）；
     - **大号发光数码分数屏**、倍率徽章（`2X`）、剩余球数图标；
     - **军衔显示卡**（为 Phase 4 预留动态更新接口）、**燃料进度条**、**弹簧蓄力指示条**；
     - 底部快捷控制条（视角切换、静音、重开、键位说明折叠面板）。

#### 3.4 Phase 3 验收标准
- [ ] **离线验证（新增 addons 后重验）**：断网 + 禁用浏览器缓存刷新页面，Bloom 辉光、3D 场景与程序化贴图 100% 正常加载，控制台无任何 404 或模块路径错误。
- [ ] **性能验收**：普通 Mac 浏览器窗口下稳定运行在 60fps，连续撞击弹柱产生火花时无明显掉帧或卡顿。
- [ ] **视觉验收**：3 种相机视角切换平滑；高架斜坡透明可见球路；右侧点阵屏能实时反馈各类碰撞事件。

---

### Phase 4：任务系统 + 9 级军衔 + Web Audio 科幻音效 + 排行榜

#### 4.1 阶段目标
注入《太空军校生》最核心的灵魂——**目标驱动的太空任务循环、9 级军衔晋升、纯合成科幻音效体系与本地最高分排行榜**。

#### 4.2 涉及文件
- 新建：`js/game/scoring.js`、`js/game/ranks.js`、`js/game/missions.js`、`js/audio/soundEngine.js`
- 修改：`js/game/gameState.js`、`js/ui/hud.js`、`js/render/tableMesh.js`（同步任务指示灯）、`js/main.js`

#### 4.3 具体实现做法
1. **9 级军衔体系（`js/game/ranks.js`）**：
   - 定义 9 级军衔及晋升所需完成任务数：
     `太空军校生 → 少尉 → 中尉 → 上尉 → 少校 → 中校 → 上校 → 准将 → 舰队司令`。
   - 每次晋升在点阵屏播报祝贺信息、台面灯光执行 1.5 秒全场波浪庆祝动画、播放晋升和弦并给予大额军衔奖金。
2. **经典循环任务状态机（`js/game/missions.js`）**：
   - 实现 5 个核心可循环任务（纯数据驱动、支持在 `node` 中独立测试）：
     1. **靶标演习（Target Practice）**：击倒 3 个掉落靶 → 奖励 `+50,000`；
     2. **燃料紧急补给（Fuel Rescue）**：点亮全部顶部翻滚通道或燃料灯 → 奖励 `+60,000` 并满油；
     3. **虫洞探测（Wormhole Recon）**：进入黑洞虫洞 2 次 → 奖励 `+75,000`；
     4. **超空间跃迁（Hyperspace Jump）**：成功完整通过高架超空间斜坡 2 次 → 奖励 `+100,000`；
     5. **外星突袭（Alien Assault）**：连击中上部电磁弹柱累计 12 次 → 奖励 `+120,000`；
   - 球台中央布置任务指引灯（对应当前激活任务所需的目标入口闪烁高亮），让玩家一眼知道“现在应该打哪里”。
3. **计分、倍率与排行榜（`js/game/scoring.js`）**：
   - 每球排水时进行**单球奖励结算（End-of-Ball Bonus）**：`基础奖励 × 当前倍率`（若因 TILT 排水则取消本球 Bonus，致敬原版规则）。
   - 使用 `localStorage`（键名 `space_pinball_highscores_v1`）持久化保存前 10 名最高分与达成军衔；游戏结束时若上榜弹出简洁姓名输入/确认框。
4. **Web Audio API 科幻音效合成器（`js/audio/soundEngine.js`）**：
   - 遵循浏览器自动播放策略：在用户首次按键或点击时初始化/恢复 `AudioContext`。
   - 用振荡器（Oscillator）、滤波噪声（Noise + BiquadFilter）和包络（Gain Envelope）程序化合成至少 **12 种独立音效**：
     - 挡板电磁线圈“咔哒”声（抬起与回落音色略有区分）
     - 发射弹簧拉伸与释放弹射声
     - 电磁弹柱电子脉冲（随弹柱等级提高音调）
     - 顶部翻滚道递增音阶（`C5 → E5 → G5`）
     - 三角回弹器清脆撞击声
     - 掉落靶清脆收起声 & 护盾启动激光声
     - 虫洞引力低频嗡鸣 & 喷射音
     - 超空间斜坡升频滑音 & 失速回滚提示音
     - 任务完成/军衔晋升电子和弦
     - TILT 警告蜂鸣与锁定掉电声
     - 排水失落下降音
   - 提供 `M` 键静音开关与音量滑块（状态持久化到 `localStorage`）。

#### 4.4 Phase 4 验收标准
- [ ] 在无外部音频文件的前提下，全部 12+ 种事件均有清晰、不刺耳、无爆音的合成音效；按 `M` 可随时静音。
- [ ] 任务指引灯与当前激活任务严格对应；完成任务后点阵屏播报、分数累加、军衔点数正确推进并可正常升级。
- [ ] 游戏 3 球结束后可保存高分，刷新页面后排行榜记录不丢失。
- [ ] 补充任务状态机单元测试并在 `node --test` 中通过。

---

### Phase 5：多球狂欢（Multiball）+ 异常脱困 + 终极手感打磨

#### 5.1 阶段目标
补齐最具爽感的现代特性 **Multiball（3 球同屏狂欢）**、球-球弹性碰撞、防卡球兜底保护与最终发布级收尾。

#### 5.2 涉及文件
- 修改：`js/physics/world.js`、`js/physics/collision.js`、`js/game/gameState.js`、`js/render/ballMesh.js`、`js/render/scene.js`、`js/ui/hud.js`、`tests/physics.test.mjs`

#### 5.3 具体实现做法
1. **球-球碰撞与多球狂欢（Multiball）**：
   - 在 `collision.js` 实现等质量圆-圆完全解析弹性碰撞与位置分离（`e = 0.92`），触发 `ball_ball` 清脆金属撞击音效。
   - **锁球与免费补球完整规则（Lock → Multiball 状态闭环）**：
     - 通过超空间斜坡或指定任务点亮 `LOCK` 指示灯后，将球打入锁球槽即可锁球：
       1. **第 1 次锁球**：球被锁入（`lockedBalls = 1`），点亮 `LOCK 1`，**免费**在发射道生成一颗新球供玩家继续游玩（**不扣除**常规局球数 `ballsRemaining`）；
       2. **第 2 次锁球**：球被锁入（`lockedBalls = 2`），点亮 `LOCK 2`，再次**免费**在发射道补发一颗新球（仍**不扣除**常规局球数）；
       3. **第 3 次锁球**：立即开启 **MULTIBALL**，将已锁定的 2 颗球与当前球合计 **3 颗钢球**依次自动释放到主台面，`lockedBalls` 归零，台面环境光切为高能紫红/赛博霓虹模式，全场得分附加 `2×` 狂热倍率；
       4. **多球排水与球次结算**：多球期间前 2 颗球排水**不扣除**常规局球数；当场上仅剩最后 1 颗活动球时自动退出 Multiball 恢复常规状态；仅当这最后 1 颗球排水时，才扣除 1 个常规局球数并进入下一球（或游戏结束）。
2. **防卡球自动脱困机制（Stuck Ball Rescue）**：
   - 监测处于自由状态（非发射道、非虫洞捕获、非玩家按住挡板接停）的球：若连续 `3.5 秒` 位移半径小于 `0.05` 且非静止在发射位，自动施加轻微随机脱困脉冲，并在极端情况（如 `6 秒` 仍异常）将其安全传送回虫洞重新喷出，保证永不坏局。
3. **最终体验打磨**：
   - 完善响应式窗口 resize 适配，保证任意宽高比下球台完整居中不被裁切；
   - 增加 `P` 键暂停遮罩与清晰的快捷键说明弹窗；
   - 全面压测多球同屏下的 3D 渲染与物理性能。
4. **补充终版回归测试（`tests/physics.test.mjs`）**：
   - 新增 **多球碰撞能量与分离测试**：两球迎面相撞不重叠、动量守恒、触发 `ball_ball` 事件；
   - 新增 **锁球 → 多球完整球次核算测试**：从 `ballsRemaining = 3` 出发，依次模拟“锁第 1 球（验证免费补发且 `ballsRemaining` 仍为 3）→ 锁第 2 球（免费补发且仍为 3）→ 锁第 3 球（验证场上同时存在 3 颗活跃球且进入 Multiball）→ 前 2 颗排水（验证退出 Multiball 且 `ballsRemaining` 仍为 3）→ 第 3 颗排水（验证 `ballsRemaining` 变为 2）”，确保整段流程**严格只消耗 1 个常规球次**；
   - 新增 **防卡球脱困测试**：人为将球置于无速度困点，模拟 4 秒后验证自动脱困触发。

#### 5.4 Phase 5 终验标准（Release Checklist）
- [ ] **零分局上榜判定**：在 `scoring.js` 的 `qualifies` 中要求 `score > 0`。空榜和未满榜时，零分结束均跳过姓名录入；正分仍按原有前十名规则判定。
- [ ] **任务与晋升和弦**：在 `main.js` 分发当帧音效时，若同时收到 `mission_complete` 和 `promotion`，只播放一次晋升和弦；单独完成任务时播放任务和弦。验收时同时核对两项奖励与点阵屏播报。
- [ ] 运行 `node --test tests/physics.test.mjs` 全套测试 100% 通过。
- [ ] **最终断网离线验收**：彻底断网 + 关闭浏览器缓存 + 隐身窗口打开 `http://localhost:8000`，完成一整局从开球、任务升级、斜坡过坡/回滚、虫洞、Multiball 多球到结算上榜的完整流程，控制台零 Error/Warning。
- [ ] 键位全通（`Z`/`/`、`←`/`→`/`A`/`D`、`Space`/`↓`、`X`/`.`/`↑`、`C`、`P`、`M`、`R`），在 60Hz 与 120Hz 高刷屏上物理节奏完全一致。

---

## 5. 默认操作键位总表

| 操作 | 经典键位（致敬 XP） | 现代备选键位 |
| :--- | :---: | :---: |
| 左挡板 / 顶部翻滚灯左移 | `Z` | `←` 或 `A` |
| 右挡板 / 顶部翻滚灯右移 | `/` | `→` 或 `D` |
| 蓄力发射钢球（长按蓄力、松开发射） | `Space` | `↓` 或 `Enter` |
| 向左 / 向右 / 向上轻摇机台（Nudge） | `X` / `.` / `↑` | `W`（向上推） |
| 切换 3D 相机视角 | `C` | — |
| 暂停 / 静音 / 重新开局 | `P` / `M` / `R` | — |
