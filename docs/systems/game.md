# 主控、状态机与 UI 装配

代码：`Game`（`js/engine/game/` + `js/ui/{input,camera,frame}.js` + `js/ui/screens/` + `js/boot/`）· `Radio`（`js/ui/radio.js`）· `SysNote`（`js/ui/sysnote.js`）

> `Game` 是加载顺序里**靠后的一族**，也是唯一“看得见全部其它模块”的地方。它干四件事：切屏幕、跑主循环、装配所有 DOM 界面、把玩家输入翻译成 `Ent` / `AI` 能吃的指令。启动靠 `js/boot/zz-api-game.js` 末尾的 `window.addEventListener('load', ...)` → `Game.init()`，所以那个文件必须在 `Game` 的所有文件之后加载（脚本顺序的权威是 `tools/build/gen-index.js`，见 [modules.md](modules.md)）。输入映射表与设置项清单在 [hud.md](hud.md#输入映射)，本文只讲它们**背后怎么实现**。

> **v3.0.0 之前**这一族是一个叫 `js/game.js` 的巨型闭包（`Radio`、`SysNote`、`Game` 三个 IIFE 挤在一个文件里，局内状态全是闭包局部变量）。现在拆成按职责命名的小文件；**文中出现的函数名没变**，只是不再同处一个闭包。

### 文件组织：职责 → 文件
`Game` 命名空间有一个私有状态对象 `Game.$`（`js/engine/game/_state.js` 里 `var Game = { $: {} }`）；每个文件写成 `(function (Game) { var $ = Game.$; … })(Game)`，把自己的函数挂到 `$.xxx` 上互相调用。`$` **只许 `Game` 自己的文件读写**，外部（测试、别的命名空间）只能走 `zz-api-game.js` 暴露的公开接口。

| 职责 | 文件 | 主要内容 |
|---|---|---|
| 状态变量 | `engine/game/vars.js` | `state / paused / world / player / mission / missionIdx / selectedAC / activeCampaign / loadouts / keys / mouse / aimMode / cam* / banner / hits / stats / cleared` 与常量 `THR_MAX / THR_IDLE / HIG_MAX / AIM_*` |
| 世界 | `engine/game/world.js` | `newWorld()`、`w.fireMissile`、`syncWeapon()` |
| 挂载配置 | `engine/game/loadout.js` | `getLoadout(ac)`、`hpKindLabel`（展开 / 称重 / 落机在 `js/engine/loadout.js` 的 `Loadout`） |
| 开局 | `engine/game/mission-start.js` | `startMission(idx)` |
| 玩家控制 | `engine/game/control.js` | `controlPlayer`、`updateMouseAim`、`aimDirNow`、`resetAim`、`toggleAimMode` |
| 锁定 / 电子战 | `engine/game/lock.js` | `updateLock`、`updateEWAuto`、`updateJamming`、`updateAewc`（含预警机通报） |
| 发射 | `engine/game/launch.js` | `launch`、`fireEcm`、`salvoShots`、`vsSkill` |
| 战斗结算 | `engine/game/combat.js` | `scanShot`、`resolveBullets`、`hitTarget`、`updateTargets`、`updateDEW` |
| 每帧推进 | `engine/game/update.js` | `update(dt)`、`watchdog`、`compact` |
| 结算 | `engine/game/finish.js` | `finish(win)`、`beginFail` / `endFail` / `failReason`（失败停留画面）、`beginWin` / `winReason`（成功停留画面）、`combatEvents`、`killCredit`、`friendlyLosses` |
| 存档 | `engine/game/save.js` | `loadSave`、`saveGame`、`sanitizeLoadout`（键 `monsoonline.save.v1`） |
| 输入 / 选目标 / 发射键 | `ui/input.js` | `bindInput`、`cycleTarget`、`rankTargets`、`fireSpecial`、`cycleSpecial`、`setWingCmd`、`toggleEmcon`、`updateTargetKey` |
| 相机 | `ui/camera.js` | `updateCamera`、出画处理（`frameDeficit` / `softClampFrame` / `stepFrameExtra`）、相机基 `camBasis(Y, P)` |
| 画一帧 | `ui/frame.js` | `render()`、`pushStores` / `pushOneStore`、`tracerGeom` / `tracerParticles` / `drawTracers` |
| 屏幕切换 | `ui/screens/nav.js` | `show` / `hideAll` / 指针锁定 |
| 设置 | `ui/screens/settings.js` | `SET_GROUPS` / `DEFAULTS`、`loadSettings` / `saveSettings`、`buildSettingsInto` |
| 手册 | `ui/screens/help.js` | `TABS` / `KEYS` / `QUICK_ROWS` / `QUICK_TIPS` / `HELP_ICONS`、`buildHelpHTML` / `bindHelpTabs` |
| 机库 | `ui/screens/hangar.js` + `hardpoints.js` | `$.hangarView`、`buildHangar(view)`、`buildHardpointEditor(ac, lo, view)` |
| 简报 / 战役 | `ui/screens/brief.js` | `buildCampaignList`、`buildMissionList`、`buildBrief`、`drawMap`、`campaignOf` |
| 资料库 / 更新记录 / 暂停 | `ui/screens/{codex,changelog,pause}.js` | `buildCodex`、`buildChangelog`、`togglePause` / `switchPauseTab` / `buildHelpPage` |
| 主循环与启动 | `boot/main.js` | `loop`、`preflight` / `report`、`init`（绑 `data-go` 与各按钮） |
| 公开接口 | `boot/zz-api-game.js` | `Game.init / startMission / __*` 与 `load` 监听 |
| 无线电 / 系统提示 | `ui/radio.js`、`ui/sysnote.js` | `Radio`、`SysNote` 两个独立全局 |

---
## 模块定位与对外接口
`Radio` 与 `Game` 是两个互相独立的全局 `var`：

| 全局 | 依赖 | 职责 |
|---|---|---|
| `Radio` | `VOICES`、`SFX`、DOM 元素 `#radio` | 台词队列 + 字幕淡入淡出 |
| `Game` | 其余全部模块 | 状态机、主循环、UI 装配、设置、输入、相机、发射、结算 |

`Radio`（`js/ui/radio.js`）加载在 `Game` 之前；`Game` 通过 `newWorld()`（`engine/game/world.js`）里的 `w.radio = Radio` 把它交给任务脚本，所以 `js/missions/` 里写的是 `world.radio.raw(...)`，而不是直接抓全局。

### `Game` 的导出（`js/boot/zz-api-game.js`）

| 成员 | 签名 | 语义 |
|---|---|---|
| `init` | `init()` | 唯一入口：自检 → 载设置 → `Renderer.init` → `bindInput` → 绑按钮 → `show('title')` → 启动 `loop` |
| `startMission` | `startMission(idx)` | 用 `MISSIONS[idx]` 起一局。出击、重试、下一关都走它 |
| `__player` | `__player()` | 返回当前 `player`，未开局为 `null` |
| `__world` | `__world()` | 返回当前 `world`，未开局为 `null` |
| `__pushStores` | `__pushStores(a)` | 直接暴露内部的 `pushStores`：断言要能单独喂一架飞机进来，数它画了几个挂载 |
| `__frame` | `(dt)` | 主循环的一帧（含暂停 / 整备门限）：断言整备界面打开时 `update` 不推进 |
| `openRearm` / `closeRearm` / `__confirmRearm` / `__rearmOpen` | `(entry)` / `()` / `()` / `()` | 整备界面的开合与确认；测试用 |
| `__update` / `__render` | `(dt)` / `()` | 只推进逻辑 / 只画一帧，给 `tools/lib/sim.js` 与 `tools/test/golden-render.js` 用 |
| `__updateTargets` / `__updateLock` / `__cycleTarget` / `__scanShot` | 同名内部函数 | 单独喂一帧做断言 |
| `__camFrame` / `__thr` | 对象 | 相机出画处理、油门分界点，供断言脱离整局单独验算（相机基走 `Game.$.camBasis`） |

除 `init` / `startMission` 外都是**给 `tools/test/` 做断言用的调试口**，不是玩法接口。局内状态全部放在 `Game.$` 里（`vars.js` 声明）：`state / paused / world / player / mission / missionIdx / activeCampaign / selectedAC / loadouts / keys / mouse / aimMode / camYawBase / camPitchSmooth / banner / hits / stats / cleared`，设置对象 `S` 在 `ui/screens/settings.js`；机库正在编辑的挂载组不再是全局 `activeHpGroup`，而在 `$.hangarView.group`。**`$` 只许 `Game` 自己的文件读写**。

### `Radio` 的导出

| 成员 | 签名 | 语义 |
|---|---|---|
| `play` | `play(missionId, evt)` | 把 `VOICES[missionId][evt]` 整组台词压入队列；表或键不存在时静默返回 |
| `raw` | `raw(line)` | 压入单条台词对象 `{ who, cls, tx, gap, nogarble?, pri?, key? }`（`pri` 缺省 `story`；`key` = 事件 + 说话人，队里已有同 key 就丢弃新的）（`nogarble: true` = 剧情台词，不受干扰乱码影响，失败台词用它） |
| `update` | `update(dt)` | 推进出队计时与淡出。**只有 `update(dt)` 会调它** |
| `clear` | `clear()` | 清空队列、活动字幕数组、日志与 `#radio` 的 `innerHTML` |
| `log` | `log()` | 最近 30 条记录的副本（`{t, who, tx, cls, pri, dropped}`，含被丢弃的；最新在最后）。暂停菜单「无线电记录」页签读它 |
| `gapAfter` / `lifeOf` / `STORY_MAX_WAIT` / `TTL` | | 节奏与时长的纯函数与常量（探针用） |
| `setDistortion` | `setDistortion(fn)` | 注册电磁干扰度（0–1）的取值函数；`Game` 初始化时挂上玩家的 `suppressed`（`Radio` 不直接读 player） |
| `garble` | `garble(html, k, rng?)` | 往 html 的文本段里**插入**星号（不替换、不碰标签 / 实体）：个数 ≈ `round(k × 字数 / 6)`，位置随机、互不相邻；`k < 0.05` 原样返回 |

**Radio 2.0（批次 5b，未发版）**：队列带优先级 `pri`：`story`（`raw` / `play` 缺省；永不过期、不丢，排在低优先级之前但不打断当前一句，等满 `STORY_MAX_WAIT` = 4 s 必定下一个出队）> `player` > `ally` > `chatter`；低优先级在队里等超过 `TTL`（player 10 s / ally 6 s / chatter 3 s）被丢弃，记入日志并标 `dropped`。两条上屏之间至少 `gap = clamp(0.8 + 0.06×上一条字数, 1.2, 4)` s（台词自己写的 `gap` 更大时取它）；显示时长 `life = clamp(6 + 0.12×字数, 7, 14)` s（字数不含 HTML 标记）。时间全由 `update(dt)` 累加，暂停时不走。暂停菜单多一个「无线电记录」页签（`ui/screens/pause.js` 的 `renderRadioLog`）。探针：`probe-radio`。

**电磁干扰乱码（2.3）**：台词在队列里保留原文，上屏那一刻（`push`）才按当时的 `suppressed` 处理；`cls ∈ ally / enemy / cmd` 才乱码，`fx`（系统音）、`SysNote`、`nogarble` 台词不处理；`SFX.radio(k)` 的噪声脉冲随干扰度加长 / 加重。被压制（`suppressed > 0.35`）时 `setWingCmd` 仍把指令喊出来（走乱码），但不写 `ai.cmd`、不确认，只弹 SysNote（数据链被压制）。预警机被压制时本来就静默（`updateAewc`）。

---
## 屏幕状态机
`state` 是字符串，取值与 DOM 屏幕 id 一一对应（`#scr-<id>`）：`title · campaign · brief · hangar · codex · settings · help · changelog · debrief`，外加一个**没有 DOM 屏幕**的 `playing`。`show(id)`（`ui/screens/nav.js`）是唯一的菜单切换入口：

```js
function show(id) {
  if (id) Radio.clear();                 // 离开战斗界面时清掉通讯记录
  var all = document.querySelectorAll('.screen');
  for (...) all[i].classList.remove('active');
  if (id) { var s = document.getElementById('scr-' + id); if (s) s.classList.add('active'); }
  state = id || 'playing';               // 没给 id 就是进战斗
}
```

三个要点：

1. **`playing` 不是 DOM 屏幕**。`startMission()` 直接 `hideAll(); state = 'playing';`，`show()` 不被调用（`hideAll()` 只摘 `active`，不动 `state`）。
2. **`state = id || 'playing'`** 意味着 `show(null)` / `show('')` 也等于进战斗；而 `show('foo')` 会**把 `state` 设成 `'foo'` 却什么屏幕都不激活** —— 这是没有兜底 `else` 的副作用。
3. **离开战斗必须 `Radio.clear()`**。字幕的淡出靠战斗循环里的 `Radio.update()` 推进；一回到菜单就再没人管它们，最后几条会永远挂在屏幕上（从战斗返回主菜单后残留的通讯记录就是这个原因）。

### `data-go` 与“没有兜底 `else`”
`init()`（`boot/main.js`）把 `document.querySelectorAll('[data-go]')` 全部绑上同一个 `click`：

| `data-go` | 动作 |
|---|---|
| `campaign` | `buildCampaignList(); show('campaign')` |
| `hangar` | `setHangarMode(sortie); buildHangar(); show('hangar')`（从简报 / 结算页进来是“选机出击”，从主菜单进来只是逛机库、不显示出击键） |
| `brief` | 若 `activeCampaign` 不含 `missionIdx` 则夹回本战役首关，然后 `buildBrief(); show('brief')` |
| `codex` | `buildCodex(); show('codex')` |
| `settings` | `buildSettingsInto(#setWrap); show('settings')` |
| `help` | `buildHelpPage(); show('help')` |
| `changelog` | `buildChangelog(); show('changelog')` |
| `title` | `show('title')` |

**先 `build*` 再 `show`**：机库/简报的内容随任务与机体变化，每次进屏幕都重新装配一遍，省掉“数据变了但界面还是旧的”这类同步问题。

**为什么没有兜底 `else`**（源码注释明写）：早先的写法让任何拼错的 `data-go` 值都静默跳回标题页，出问题时完全看不出哪里错了。现在未知值**什么也不做** —— 改动时如果点了按钮没反应，第一件事就是查 `data-go` 字符串。

**别的入口**：`Esc`（`ui/input.js`）在 `playing` 时 `togglePause()`、在 `campaign / hangar / codex / help / changelog / brief` 时回 `show('title')`、其余状态什么也不做；`window` 的 `blur`（同在 `bindInput`）清空 `keys`、松开左右键并**战斗中自动暂停**（切出去不会让飞机继续飞）；暂停菜单三页签 `main / settings / help` 由 `switchPauseTab(name)`（`ui/screens/pause.js`）切 `[data-ptab]` 与 `#pane-*` 的 `.on`。

### 战役层（`campaign`）

标题 → **campaign** → brief → hangar → playing 是现在的菜单主链。战役层只做两件事：

- **分组**：`buildCampaignList()` 按 `CAMPAIGNS` 渲染卡片；`missions: []` 的战役画成不可点的“资料封存”卡（不写地名与年份）。
- **限定范围**：`buildMissionList()` 只列 `CAMPAIGNS[activeCampaign].missions` 里的关卡，
  序号按战役内位置重编为 `OPERATION 01…10`（**不看 `m.no`** —— 那是全局编号，
  新战役的关会是 11，直接拿来当战役内序号会跳号）。

**关卡卡片的排布用 grid，不是 flex。** `.msn-list` 原来是
`display:flex; flex-wrap:wrap` 配 `.msn-item{ flex:1 1 190px }` ——
同一行里的卡片会互相拉伸填满整行，于是十一关排出来是
“第一行六张被压窄、第二行四张被撑宽”，行与行宽度不一致。
现在用 `grid-template-columns:repeat(auto-fill, minmax(200px,1fr))`：
**所有卡片同宽**，列数随窗口变化，最后一行不满只留空位。
`.nm` / `.st` 配了 `nowrap + ellipsis`，卡片再窄也不会折行。

**索引只有一套。** `missionIdx` 始终是 `MISSIONS` 的全局下标，`startMission(idx)` 的语义
和 `tools/test/smoke.js` 的 `Game.startMission(mi)` 都没变；`activeCampaign` 只决定
“列哪几关”和“返回回哪一层”。战役 → 简报时若 `missionIdx` 不在本战役里就夹回首关，
避免看到别人战役的简报。

“下一任务”（`#btnNext`）**只在本战役内推进**，到本战役末关置灰并显示“本战役已完结”，
跨战役必须回战役选择屏。战役的分组数据与加战役清单见
[missions.md §2.4](missions.md#24-战役campaigns) 与 [DESIGN.md §11](../DESIGN.md#11-如何加一场战役)。

---
## 主循环
`loop` 在 `boot/main.js`；下面的示意把 `$.` 前缀省掉了（真实代码读写 `$.state / $.paused / $.last`，`update` / `render` 分别来自 `engine/game/update.js` 与 `ui/frame.js`）。

```js
function loop(ts) {
  requestAnimationFrame(loop);              // 先排队，再干活：中途异常也不断帧
  var dt = (ts - last) / 1000;
  last = ts;
  if (!isFinite(dt) || dt <= 0) dt = 0.016; // 首帧/异常时间戳的兜底
  if (dt > 0.05) dt = 0.05;                 // 上限
  if (state === 'playing') {
    frame(dt);                              // = if (!(paused || rearmOpen)) update(dt); render();
  } else {
    if (player && world) render();          // 结算页背后继续画战场快照
    else { Renderer.begin(); Renderer.end(); }
  }
}
```

- **`dt` 上限 0.05s**：切标签页再切回来时，两帧间的真实间隔可能是几秒；不夹的话一次 `update` 会把飞机瞬移出几公里、导弹瞬间命中。0.05 = 20 FPS，是“最慢的可玩帧率”的等价步长。
- **`$.frame(dt)`**（`boot/main.js`）是对局中的一帧：暂停菜单（`paused`）或整备界面（`rearmOpen`）打开时只画不推进，时间、`timeLimit`、AI 全部冻结。
- **暂停时只停 `update`，`render` 照跑** —— 这是设置能热调整的前提：玩家在暂停菜单里拖 FOV / 镜头距离滑块，画面立刻变。见 [DESIGN.md §4.2](../DESIGN.md#42-主循环)。
- 首帧的 `last`（`$.last`）不是 0：`init()` 结尾用 `requestAnimationFrame(function (t) { last = t; requestAnimationFrame(loop); })` 把第一帧时间戳先吃掉，避免第一帧 `dt` 巨大。
- 正常玩下来 **`update` 永远在 `render` 之前**，而相机计算是 `update` 的最后一步。

### `update(dt)` 的顺序（顺序有语义）
函数在 `engine/game/update.js`；各步调用的 `controlPlayer` / `updateLock` / `updateJamming` / `updateAewc` / `updateEWAuto` / `updateDEW` / `resolveBullets` / `updateTargets` / `updateCamera` 分别在 `control.js` / `lock.js` / `combat.js` / `ui/camera.js`。

```
world.time += dt;  Radio.update(dt)                     ← 字幕计时
（…玩家受击台词之后、胜负之前：）
arenaTick(dt)                                          ← 战区边界：world.arena / arenaFade / 无线电；整备区内暂停渐黑
resupplyTick(dt)                                       ← 整备点：Resupply.update；满了 → beginRearm
if (player.alive) controlPlayer(dt) else SFX.gun(false)
Ent.stepAircraft(player);  updateEWAuto(dt)             ← 协处理器可能已自主开机
                           updateLock(dt);  updateDEW(dt, player)
                           updateJamming(dt)            ← 范围压制场（下游的烧穿路线）
                           updateAewc(dt)               ← 预警机：通报 / 调度 / 沉默
for 每架 AI：AI.update → Ent.stepAircraft → updateDEW
watchdog(dt)                                            ← 所有飞机步进之后
导弹 / 子弹 step → resolveBullets(dt) → updateTargets(dt) → Ent.stepParticles
最近一架 NPC 的引擎声 / 导弹告警 / 引擎音 / 地形与失速音

> 地形告警音（`SFX.terrain()`）的条件：玩家 `pos.y < 260` 且在下扎——常规机型读 `fwd.y < −0.1`（机头朝下），悬停分支（`player.vtolOn`）里机头方向与航迹无关，改读**竖直速度** `vel.y < −5` m/s（HUD 的 TERRAIN 文字警告也同样按竖直速度，见 [hud.md](hud.md)）。另外 `AI.update` 对 `a.deck` 非空（还在甲板上起飞）的飞机不跑，离舰后才接手（`update.js` 的每架 AI 步进处）。
mission.tick(world, dt);  compact()                     ← 三数组去死 + 粒子上限 + 延迟压缩 actors（死 / 离场超过 10 s 移除；击落记功 / 友军损失先入账 `world.gone`，见 `compactActors`）
击杀统计 → 玩家受击台词 → 失败 / 胜负：failing 中则计时、到点 endFail()；否则 时限到 / mission.lose → beginFail()，mission.win → beginWin()（成功收尾，不直接结算；见下「成功收尾」）
僚机损失台词（flags.allyDown 一次性触发器）
updateCamera(dt)                                        ← 相机放在实体全部就位之后
hits / banner 计时衰减
```

`mission.win()` 命中时调 `beginWin()`，和失败一样**先停在游戏画面上**：`state` 仍是 `playing`，相机与世界照常推进，停留结束由 `endFail()`（失败、成功共用）调 `finish(win)` 并切走 `state`，只有那时才在该处 return。

### 电子战与支援单位：每帧的三个环节

| 函数 | 干什么 | 为什么在这个位置 |
|---|---|---|
| `updateEWAuto(dt)` | 电子战协处理器的**自主决策**（设定 7.3）：被主动雷达盯上、吊舱已冷却时自己开机 | 在 `updateLock` 之前，同一帧生效。`player.ewAuto` 可关；EMCON-Δ 期间强制闭嘴 |
| `updateJamming(dt)` | 结算**范围压制场**：先把所有 actor 的 `suppressed` 清零，再按"干扰机 → 半径内的敌人"重算 | 在所有位置更新之后 —— 压制是"此刻被照着"，不是累积状态 |
| `updateAewc(dt)` | 预警机的活跃运用：30 km 搜敌 → 方位通报 → 调度僚机 / 分配目标 → 被压制时沉默 | 在 AI 循环之前 —— 它给下游 AI 设的 `target` 当帧就能用 |

**`suppressed` 是这三套东西的共同输入**：HUD 的雷达雪花、僚机的"数据链中断"降级、预警机的沉默都读它。

开机只有一个入口 `fireEcm(actor, wid)`（`launch.js`；手动扣扳机 / 协处理器自主 / 任务脚本的干扰机航线到站），
它内部调 `Ent.openEcm()` 写状态、再扣冷却与播报。`toggleEmcon()`（`ui/input.js`）是 EMCON-Δ 的开关（`N`）；`setWingCmd()`（同文件） 在电磁静默（`emcon`）或玩家被压制（`suppressed > 0.35`）时直接拒绝下令并弹 SYS 提示（后者为 CAUTION 样式）；这只影响下令，僚机的攻击授权不变 —— 僚机自己被压制才会停火（AI drone 分支）。

### `render()` 的职责
`ui/frame.js`。

`state !== 'playing' || !world || !player` 时只 `Renderer.begin() + end()`（空镜头背景）并返回。否则：

```
Renderer.begin()
pushModel 目标物（MODELS[t.model]；30 km 外的调节单元跳过）→ 飞机（含 sweep）→ pushStores(a) → 导弹 → Renderer.flush()
曳光：WebGL 粒子开着 → tracerParticles() 交给 drawParticles（flush 之前，参与深度测试）；否则 flush 之后 drawTracers()（2D 加色，画在模型之上）
Renderer.drawParticles(world.particles);  Renderer.end()
HUD.draw(world, player, 0, S)     ← 在 end() 之后，所以不跟着抖；dt 传的是 0（渲染不推进 HUD 的计时）
banner / hitMark / 鼠标引导的 CMD 瞄准环（“被对空雷达截获”已移进 HUD 告警栈）
```

调节单元每关 9–54 个、大多在远处，`render()` 对带 `cullFar` 标签的目标（见 [tags.md](tags.md)）用 `CELL_DRAW_RANGE2`（30 km 的平方）把远的直接跳过 —— 雾里一个点，画了也看不见。HUD 那边另有一道 10 km 的 `farCell()`（`ui/hud/radar.js`，见 [hud.md](hud.md)）。

曳光长度按距离自适应（`tracerGeom`：`min(90, 13 × √(max(290, bDist) / 290))`；大口径 / 炮塔弹取世界尺寸）—— 固定 13 米在 1500 米外只有 0.5°，看起来像“弹速很慢”。

---
## 世界生命周期
### `newWorld()`
`engine/game/world.js`。

普通对象，没有类（与 [DESIGN.md §4.3](../DESIGN.md#43-世界对象) 一致）：

```js
{ time, actors: [], missiles: [], bullets: [], particles: [], targets: [],
  wings: {}, player: null, flags: {},
  objective: '', objectiveSub: '',
  detected: false,
  killed: 0, hitsLanded: 0, shotsFired: 0,
  timeLimit: 0, timeLeft: 0, groundKilled: 0 }
```

- `timeLimit` / `timeLeft` —— 关卡时限（秒）。`startMission` 从 `mission.timeLimit`
  落进来；主循环倒计时，归零时由**统一的一处**判负
  （`world.timeLimit > 0 && world.timeLeft <= 0 → beginFail()`，原因键 `fail.timeUp`）。
  任务脚本只要声明 `timeLimit`，不需要自己写倒计时；`0` 表示无时限，
  HUD 也不画读秒。此前 `mission.timeLimit` 声明了却全项目没人读。
- `groundKilled` —— 被摧毁的地面/海面目标数，由 `Ent.killGround` 累加。
  `killed` 只统计 `team === 1` 的**飞机**，设施与舰船从不进那个数，
  所以"摧毁 3 座浮空平台"必须单独记一笔。

两个后挂的成员：`w.radio = Radio`；`w.fireMissile(actor, target)` —— **AI 唯一的发射入口**，内部转 `launch(actor, target, w)`，非玩家发射时按距离播 `SFX.missileAt()`（玩家那一路在 `fireSpecial()` 里已播过 `SFX.missile()`，刻意不重复）。

### `startMission(idx)`
`engine/game/mission-start.js`。

1. `missionIdx = idx`；`mission = MISSIONS[idx]`；`world = newWorld()`；`stats = { startTime: 0, endTime: 0 }`；然后 `Ent.makeAircraft({ type, team: 0, isPlayer: true, y: mission.altStart, fwd: (0,0,1), speed: mission.speedStart })`。
2. 把机库配置落到飞机上：`wl = Loadout.resolve(ac, lo)` 展开成武器列表，`Ent.makeAircraft` 造机后 `Loadout.apply(p, ac, lo, wl)`（`js/engine/loadout.js`）一次性写好：`p.loadoutList`；`p.ammoPool[wid] = ammo`；`p.slotCd[wid]` **一个挂点一个槽**（长度 = `e.salvo`），储备少于挂架数时多出来的槽填 `Ent.SLOT_EMPTY`（`1e9`，语义是“这个挂架本来就空着”，`stepAircraft` 里永不装填）；`p.loadFactor`；被动吊舱经 `Ent.passiveEffects()` 汇成 `p.armor / p.lockRangeK / p.flares`，`p.lockResist` 由 `Ent.setStealth(p, pe, 各组武器)` 写入（机体匿踪被外挂折损后与吊舱抗锁定合并）；`p.loadModel` 记录每类弹的拖累份额，`Ent.curLoadFactor` 每帧按弹药池折算（弹打出去拖累随之减轻，吊舱恒定）；`p.loadout = lo` 留一份给 HUD 画挂载俯视图。（旧版这些逻辑是 `startMission` 里手写的 `resolveLoadout / passiveEffects`。）
3. `p.name = p.label = CALLSIGN.player`；入 `world.actors`；写回 `$.player`；`mission.spawn(world)` —— 敌机、平台、僚机全由任务脚本自己造。
4. 初始镜头 `camFwd = p.fwd`、`camUp = (0,1,0)`、`camPos = p.pos + (0, 30, -110)`；`Radio.clear()` → `Radio.play(mission.id, 'start')`；横幅 `banner = { t: 3.4, ... }`。
5. `hideAll(); state = 'playing'; paused = false; rearmOpen = false;` 摘掉暂停层与整备层，`p.target = null`。`mission.spawn` 之后 `Resupply.init(world, mission)` 解析整备点引用；`world.arenaDef / arena / arenaFade / arenaRadioT` 与 `HudFx.reset()` 也在这里初始化。

### 整备界面与 `rearmOpen`

驻留计时满了（`resupplyTick`）→ `$.beginRearm(entry)`（`js/ui/screens/rearm.js`）：`swap:false` 直接 `confirmRearm(true)` 补满；否则 `$.rearmOpen = true`、释放指针、止住持续音、
`$.rearmView = { ac, group, ids, rebuild }`（元素 id 全带 `rearm` 前缀）交给 `buildHangar`（机库的构建函数，机型列表 / 描述 / 3D 预览是可选元素，缺则跳过），显示 `#rearm`（`locales/_html/overlays/rearm.html`，z-index 850，在暂停菜单之上）。
`$.snapCamera(p)`（`mission-start.js`）：把镜头瞬移到飞机身后、重置瞄准；开局与整备后重置位置都用它。
`rearmOpen` 和 `paused` 一样让主循环不进 `update`，另外屏蔽键鼠输入（`input.js` 的 `mousemove / mousedown / blur / H / Esc` 与键盘块都认它）。**不复用 `togglePause`**：那个只管暂停菜单。
界面里点挂载卡片 = 改 `$.getLoadout(ac)` 并存档（与机库同一条路）；确认 → `Resupply.refill(p, ac, lo)` + `$.syncWeapon(p)` → 按条目的 `reset` 重置飞机位置（`Resupply.resetPose / applyPose`，位置变了就 `$.snapCamera(p)` 把镜头瞬移过去）→ 关界面、恢复指针锁、横幅「整备完成」。**没有取消按钮**（打开时条目已置为"未武装"，要离开范围再回来才会再次触发）。战报多一行「整备次数」（`world.rearmCount`）。

### 存档（2.6）
`engine/game/save.js`。设置早就持久化了（`monsoonline.settings.v1`，`settings.js`）；这里只补两样，存进另一个键 `monsoonline.save.v1`，内容 `{ v: 1, cleared, loadouts }`：

- `cleared`：`{ 关卡 id: true }`，`finish(true)` 写、简报页 / 战役选择页读。按 id 记，下标重排不受影响。
- `loadouts`：`{ 机型 id: { 组 id: 武器 id | null } }`，机库里点选挂载时写（`hardpoints.js`）。
- `loadSave()` 在 `init` 里紧跟 `loadSettings()`；`saveGame()` 在 `finish(true)` 与机库改挂载时调。两者都包在 try / catch 里，无痕模式、禁用存储、坏 JSON、不认识的版本号都静默降级、不抛。
- **读取时逐组校验**（`sanitizeLoadout`）：缺的组（旧存档里没有 2.4 新加的那一对）取 `defaultLoadout`；引用了已被移除的武器、挂点类型不适配（`Ent.fitsKind`）、机体能力不够（`canCarry`）、或是机炮的，都回退默认；明确选的"空置"（`null`）保留。不存在的关卡 / 机型直接丢弃。

### 失败：`beginFail` / `endFail`（2.1）
`engine/game/finish.js`。失败（被击毁、坠毁、关卡条件、时限）**先停在游戏画面上**：

- `failReason()` 把原因整理成 `{ key, reason, sub, who, lines }`：关卡条件失败读 `world.fail`（`Mission.fail(w, key, params)` 写的，见 [missions.md](missions.md)），时限到是 `fail.timeUp`，玩家阵亡读 `player.deathCause`（`Ent.kill` 写：`type ∈ gun / missile / blast / script / crash-ground / crash-sea / unknown`，`by` 取呼号 / 舰级 / 名字，`weapon` 取武器名；`Ent.damage` 与 `Ent.hitAny` 的第五个参数 `info = { weapon, kind }` 就是为它服务的，缺省记 `unknown`）。文本在 `locales/zh-CN/text/fail.json`（通用的 `fail.arena` / `fail.timeUp`、玩家阵亡的 `fail.death.<type>.*`）与 `locales/zh-CN/text/fail/<关>.json`（关卡条件，如 `fail.m08.shipLost`；`fail.<key>.reason / sub / who / radio`）。
- `beginFail()`：写 `Game.failing = { t0, hold, fail }`；弹 `#failing` 覆盖层（`locales/_html/overlays/failing.html`：原因 + 详情 + `[结束]`）；`releasePointer()`；一次性入队失败无线电（关卡条件：该键的 `radio`；玩家阵亡：活着的僚机优先、否则预警机喊一句，再接 `VOICES.<关>.lose`，都不在则不播）；`hold = max(FAIL_HOLD_S, 台词总时长 + 1)`。
- `failing` 期间：`controlPlayer` 冻结输入并让飞机平飞自动驾驶；H / Esc / 点按钮都是"结束"；暂停、重新锁鼠标、`fireSpecial`、换目标 / 僚机命令 / EMCON、鼠标瞄准位移全部被 `if ($.failing)` 挡掉；HUD 用 `HUD.dim` 压暗；不再判胜负。
- `endFail()`：摘掉覆盖层、`finish(false)`，结算页的 `#dReason` / `#dReasonSub` 填同一份原因。

失败台词的 `nogarble: true` 是留给 2.3 的标记：剧情台词不受电磁干扰乱码影响。

### 成功收尾：`beginWin`（批次 8）
`engine/game/finish.js`。`mission.win()` 达成后**不立刻结算**，复用失败用的 `$.failing`（多一个 `win: true`，并带 `snap` / `winInfo`）：

- `winReason()` 读 `world.win`（关卡用 `Mission.win(w, key, params)` 写，见 [missions.md](missions.md#成功收尾与关卡流程辅助批次-8)）：文本 `win.<key>.reason / sub / who / radio[]`，键缺失或没调 `Mission.win` 就用 `win.default`（`who` 缺省取 `CALLSIGN.awacs`）。
- `beginWin()` 入队台词的顺序：队里原有的先播完 → `w.winCheers`（友军欢呼，关卡脚本写）→ `VOICES.<关>.win`（仍兼容）→ 指挥官解释（`win.<key>.radio`）。`hold = clamp(原有积压 + 台词估算时长 + 2, 8, 30)` 秒（`WIN_HOLD_MIN / MAX`）。
- 这一刻：`player.invulnerable = true`（玩家无敌）；`snapshotStats()` 冻结战绩，`finish(true)` 读快照而不读现场（停留期间残敌被打掉、友军再损失都不改结果）；`mission.outro(w)`（可选）调用一次，让残敌撤退之类；弹 `#failing` 覆盖层（加 `win` 类，标题 / 按钮文字取 `html.failing.titleWin / btnEndWin`）；播 `fanfare`；`$.banner` 显示 `MISSION COMPLETE`。
- 停留期间 `update.js` 的胜负链在 `$.failing` 时直接略过：越界、时限（`timeLimit` 倒计时在成功收尾期间也停）、`lose()` 都不再判。点"继续"、Esc / H 可跳过；到时 `endFail()` 看 `failing.win` 调 `finish(true)`。

### `finish(win)`
`engine/game/finish.js`。

- `if (win) { cleared[MISSIONS[missionIdx].id] = true; saveGame(); }` —— **`cleared` 现在会存档**（2.6，见下面「存档」一节），键已经改成 `mission.id` 而不是下标：新战役的关卡是接着 `MISSIONS` 追加的，按下标记会让进度错位；`buildMissionList()` 与 `buildCampaignList()` 都读它显示“已完成”。
- 结算数值当场算：

  ```js
  acc  = shotsFired > 0 ? hitsLanded / shotsFired : 0
  hull = player.alive ? player.hp / player.maxHp : 0
  score = killed*1000 + groundKilled*400 + round(acc*3000) + round(hull*2000)
          + (win ? 4000 : 0) - friendlyLoss*2500
  ```

  评级：`!win → F`；`score >= 16000 && penalty === 0 → S`；`>= 11000 → A`；`>= 7000 → B`；否则 `C`。

  **两个刻意的口径**：
  - `groundKilled` 的权重 **400 低于一架飞机的 1000** —— 设施不会还手也不会跑，
    按飞机同价会让"打平台刷分"比空战划算。
  - 结算表那一栏叫 **「机炮精度」而不是「命中率」**：`hitsLanded` 只由**子弹**
    命中累加（`scanShot`），导弹命中不记。所以一场反舰任务的读数会天然偏低，
    那不是玩家打得差，是这个数只测机炮。
- 逐项填 DOM（`#dRank #dTitle #dSub #dCallsign #dTable #dQuote #btnNext`），最后 `show('debrief')`，关掉 `warning / gun` 声道。`#btnNext` 在“输了”或“**本战役已完结**”时 `disabled` —— 它只在当前战役内推进（`CAMPAIGNS[campaignOf(missionIdx)].missions`），不会把玩家直接送进别的战役；跨战役要回战役选择屏。

### 已知的内存问题
`finish()` **不释放任何东西**：`$.world`、`$.player` 仍被 `Game.$` 引用，`world.actors / particles` 也原样留着（`debrief` 背后还要画战场快照）。只有 `#btnAbort`（放弃任务，`boot/main.js`）那条路径会 `$.player = null; $.world = null;`。连续玩多关会累积内存，见 [DESIGN.md §8](../DESIGN.md#8-已知问题与待改进) 第 4 条。

---
## 输入
绑定全在 `bindInput()`（`ui/input.js`）：

- `document` 的 `keydown` / `keyup` 维护 `keys[e.code]` 布尔表（用 `e.code` 而非 `key`，与键盘布局无关）。`Space / Arrow* / Tab` 会被 `preventDefault()` —— `Tab` 在游戏里是切目标键，不拦就会把焦点送出画布。
- 鼠标：`mousedown`（左键置 `mouse.left`、右键**立即** `fireSpecial()`）、`mouseup`、`contextmenu` 阻止菜单、`mousemove` 用 `getBoundingClientRect()` 换算成画布内坐标、`wheel` 微调油门（`-deltaY * 0.0007`，夹到 `[0, THR_MAX]`，`{ passive: true }`）。`window` 的 `resize` → `Renderer.resize()`。
- **注意 `keydown` 在 `document` 上、`mousemove` 在画布上**：鼠标位置只在画布内更新，`updateMouseAim()` 直接用这个绝对坐标，不锁指针。
- 在 `state === 'playing'` 时另有一批语义键：`H` 暂停、`M` 切瞄准模式、`F`/`Tab` 切目标、`R` 切挂载、`Enter`/右键发射、`V` 按住连投干扰弹、**`N` 切换 EMCON-Δ 电磁静默**、`1`/`2`/`3` 僚机指令（分别 `setWingCmd('spread' / 'focus' / 'cover')`）。`1/2/3` 与 `N` 额外要求 `player` 存在。`Esc` 在局内同样走 `togglePause()`，在菜单屏则回标题。

具体哪个键干什么见 [hud.md 的输入映射表](hud.md#输入映射)，下面只讲机制。

### 鼠标引导机头 `updateMouseAim(dt)`（战雷式）
（`engine/game/control.js`；`mousemove` / 指针锁定的事件绑定在 `ui/input.js`，`releasePointer` / `requestAimLock` 在 `ui/screens/nav.js`。）

1. 瞄准方向存在世界坐标里：`aimYaw / aimPitch`（俯仰就是 `asin(y)`，始终在 ±90° 内）。`mousemove` 把 `movementX/Y × AIM_SENS × FOV/56` 换成**沿屏幕平面的大圆弧**（相机的 right / up 轴）转动瞄准方向，不直接加到偏航 / 俯仰角上；单个事件位移超过 `AIM_SPIKE_PX = 200` 的当尖峰丢掉（Chrome 锁定指针时偶发的巨大位移、未锁定时光标移出画布再移回的第一下 —— 不丢的话准星被甩到"随机"方向，镜头跟过去像被重置）；指针锁定先请求 `{ unadjustedMovement: true }`（原始位移，尖峰更少），不支持时退回普通锁定；点击画布时 `requestPointerLock()`，菜单 / 暂停时 `releasePointer()` 交还指针。
2. `aimInit = false`（重生、`M` 切模式）时下一帧 `resetAim()` 从机头重新取。
3. `AI.steerTo(player, aimDirNow(), player.ctrl, player, dt)` —— 传 `dt` 启用瞄准角速度前馈（见 [ai.md](ai.md)）；`player.aimDir` 供 HUD 画准星与机头连线。
4. 追尾镜头（`S.camMode === 0`）在鼠标引导时跟 `aimDir` 而不跟机头，平滑系数 14；键盘直控时仍跟机头。这样准星固定在画面中心、机头标记去追它，机头才能真正收敛到准星上。镜头俯仰直接取 `asin(aimDir.y)`，不再钳位也没有天顶重映射，可以穿过上下极点（见下面「机位 0」）。

### 键盘直控与油门轴
`controlPlayer(dt)`（`control.js`）：

- `aimMode === true`：先 `updateMouseAim()`，然后 **W/S/A/D/Q/E 只在按下时覆盖飞控**（`if (kp) c.pitch = kp;`），所以“指令增稳”模式下键盘随时能打断。
- `aimMode === false`：`c.pitch/roll/yaw` 直接由按键的 −1/0/1 组成。
- 干扰弹：`if (keys.KeyV) Ent.breakLock(player, world);` —— 按住就按 `flareCd` 的节奏连续投，松手即停（“组”才是战术单位）。
- **单一油门轴 0 → `THR_MAX`（1.25）**：

  ```js
  if (thrIn)                       player.throttle += thrIn * dt * 0.62;
  else if (player.throttle > 1.0)  player.throttle = max(1.0,  throttle - dt*1.6);
  else if (player.throttle < THR_IDLE) player.throttle = min(THR_IDLE, throttle + dt*1.6);   // THR_IDLE = 0.04
  ```

  （油门键是 Shift / Ctrl：`thrIn` 由它们组成。）

  加力（`> 1.0`）与减速板（`< THR_IDLE`，0.04）都是**按住才有效的瞬时态**：松手后自动回落到军推区间的边界，回落速率 `dt * 1.6` 比推进的 `0.62` 快、又不是瞬间弹回。这正是 [hud.md](hud.md#引擎出力带thrtape) 警告“别拿它们当稳定读数去测”的原因。`player.ab = throttle > 1.0`、`player.brake = throttle < THR_IDLE`。HUD 读数按慢车 0% / 军推 100% 标度，见 [hud.md](hud.md#引擎出力带thrtape)。
- **过失速机动（同时按住 `G` 与减速板状态）**：`controlPlayer` 末尾（`player.brake` 算出之后）每帧判 `KeyG && player.brake`：满足且过 `Ent.psmGate` 就 `psmStart`（条件不满足静默忽略，无提示），任一松开走 `psmAbort`；结束时键还按着则 `psmLock` 到松开为止。`controlPlayer` 在 `updateMouseAim` 之后：`player.psm` 活动中时**屏蔽键盘覆盖与高 G**（`psmOn`），飞控照常把机头指向光标，`stepPSM` 消费 `a.ctrl`；键盘直控（没有光标）或 `toggleAimMode` 切走时中止；低空中止后 `player.psmLevel` 期间目标换成水平略带爬升的方向（高于 `PSM_LEVEL_AGL` 且不再下降才解除）。细节见 [flight-model.md](flight-model.md#过失速机动psm玩家侧)。
- 高 G 机动（`G`）：只有 `demand = |pitch| + |roll| > 0.55` 且 `speed > Ent.vStallAt(player) * 1.30`（当前高度的失速速度）才生效 —— 否则它就成了一个无脑常开的加速器。生效时 `gLoad` 用 `M3.smooth(..., HIG_MAX, 9, dt)` 拉起；速度代价由 `stepAircraft` 的转弯掉速自然产生（角速度放大约 1.9 倍，掉速随之放大）；松手用 `M3.smooth(..., 1, 6, dt)` 落回。**悬停分支关掉高 G**：`wantG` 里多一个 `!player.vtolOn` 条件（悬停分支用固定角速率，没有高 G）。
- 机炮：`wantGun = mouse.left || keys.Space` → `Ent.fireGun`，`SFX.gun(wantGun && player.gunAmmo > 0)`（有按键没弹时不出声）。

---
## 相机
`updateCamera(dt)`（`ui/camera.js`）每帧在 `update()` 末尾跑一次。自由视角状态 `camYaw / camPitch` 存在 `$` 里（`vars.js`）：

```js
← / →  camYaw ∓ dt * 1.3     ↑ / ↓  camPitch ± dt * 0.9（夹 ±1.5）
松开后 M3.smooth(camYaw/camPitch, 0, 2.2, dt)     ← 缓慢回中
```

**方向键只在 `camMode === 0` 被读取**：`camYaw` 只用于追尾镜头的绕机偏移、`camPitch` 只加到追尾镜头的镜头上。座舱与目标机位下按方向键没有任何效果。

### 机位 0：追尾（`S.camMode === 0`）
相机基由 (偏航 Y, 俯仰 P) **直接写出**（纯函数 `camBasis(Y, P)`，`Game.$.camBasis`），不再靠 `up=(0,1,0)` 做叉乘：

```
fwd   = ( sinY·cosP,  sinP,  cosY·cosP )
right = ( cosY,       0,    −sinY      )     // 恒水平 → 镜头永不滚转，地平线永远水平
up    = (−sinY·sinP,  cosP, −cosY·sinP )
```

P = ±90° 时 `up = ∓(sinY, 0, cosY)`，模长仍为 1，**没有退化**，所以不需要 89° 限位；`right.y ≡ 0` 让“地平线永远水平”变成构造上的恒等式。`Renderer.setCamera(pos, fwd, up, fov)` 收的就是这个显式 `up`。计算分三步：

```js
lookDir = lookAim ? aimDirNow() : p.fwd;          // 观察向量 d：鼠标引导跟瞄准，键盘直控跟机头
hlen = hypot(d.x, d.z);

// ① 偏航目标：水平分量 < POLE_HOLD（sin 3°）时冻结（穿越极点后的一个极小延迟）
if (hlen >= POLE_HOLD) camYawTarget = atan2(d.x, d.z);

// ② 偏航：最短角差指数平滑，单步夹在转速上限内。过极点后目标偏航差近 π，转速由
//    光标过极点多远（hlen = cos P）决定，全程平滑：
//      hlen < POLE_TURN_START（sin 8°）  不转，镜头先停着（略微过极点不动）
//      之后                               从零平滑加速：cap = POLE_SWING_RATE · smoothstep²
//      hlen ≥ POLE_TURN_FULL（sin 35°）   放开到 POLE_SWING_RATE（40 rad/s），拉远了迅速转
//    上限对所有偏航跟随生效：光标贴着极点左右移动时目标偏航会绕极点飞转，镜头不跟，
//    光标在屏幕上正常左右走，幅度够大（离极点够远）才开始转向。
//    P 在转的过程中保持 ≈ 90°，看起来就是绕竖直轴自转
// ③ 俯仰：P = asin(d.y) ∈ [−90°, 90°]，不钳位，只做一阶低通。
//    光标过顶、偏航还没转过来时，俯仰停在过顶那一刻（camPitchHold），随偏航转过来再平滑放开：
//    否则屏幕还朝着原方向，往上拉反而把镜头往下拉。只在极点附近生效，平飞时的大角度转向不受影响
camPitchSmooth += (P - camPitchSmooth) * (1 - exp(-pitchRate * dt));
camDir = camBasis(camYawBase, camPitchSmooth).f;
```

**鼠标沿屏幕平面转动瞄准方向**：偏航 / 俯仰角在极点附近病态——贴着天顶左右拖，偏航角飞转、光标在屏幕上却几乎不动，镜头只会原地空转。所以 `input.js` 把位移换成相机 right / up 轴上的大圆弧（每像素屏幕转角恒定，极点处照样有定义），再换回 `aimYaw / aimPitch`（`aimPitch = asin(y)`，不需要“越过 ±90°”的第二套表示，也就没有折回）。相机基取 `camYawBase` / `camPitchSmooth`（平滑后的），所以“右”永远是屏幕右。已知特性：过顶后镜头转了半圈，屏幕的“上”变成指向天顶，一直往上拉会回到天顶再过一次顶。

**抬头取景**：`|P|` 从 70° 到 90° 把后退方向从视线混向水平的“机后”（`POLE_FRAME_START`），否则相机会钻到机腹正下方。取景辅助（`frameDeficit` / `softClampFrame`）把真实偏航 `camYawBase` 传进 `camBasis`，极点处不用反算。

位置在**世界坐标**里算（不在机体坐标系）：

```js
// 速度感距离：按空速 p.speed，平滑速率 1.5/s。不能用 dot(vel, camDir) ——
// 急转时视线先甩、速度没跟上，这个分量一秒内 290 → −110 → 200，镜头前后伸缩
camSpeedBack += (clamp(p.speed / 7.5, 0, 90) - camSpeedBack) * (1 - exp(-1.5 * dt));
back = S.camDist + camSpeedBack;
off0 = M3.rotAxis(camDir * -back, (0,1,0), camYaw);
wantOff = off0 + (0, S.camHeight + camPitch * 70, 0);
wantOff -= camDir * frameDeficit(wantOff, camDir, fr);       // 静态底座
camOff = smoothOffset(camOff, wantOff, 1 - Math.exp(-7.5 * dt));  // 方向 slerp + 长度单独插值（lerpV 走弦会把镜头拉近）
viewOff = 按 S.camFrame 处理 camOff;                          // 只影响本帧，不写回
Renderer.setCamera(p.pos + viewOff, camDir, camBasis.u, S.fov);
```

世界坐标这一点是“稳定”的另一半：**滚转时镜头不会绕着飞机转圈**。

#### 出画处理（`S.camFrame`）

> **目前只开放 0 静态拉远**：设置里的选项已隐藏，`loadSettings`（`ui/screens/settings.js`）强制 `camFrame = 0`。
> 1 / 2 两种的代码与测试保留，要放出来时把 `ui/screens/settings.js` 的 `SET_GROUPS` 里注释掉的那项加回来、去掉强制归零即可。
飞机在镜头系里的位置是 `−off`：深度 `f`、竖直 `u`、水平 `r`；`u / (f·tan半视场)` 就是画面归一化纵坐标（±1 = 边缘）。

- **静态底座（三种模式共用）**：`frameDeficit` 用**目标偏移** `wantOff` 算飞机要落进画面 `FRAME_FILL = 0.7` 以内、深度不小于 6 m 还得再退多少，并进 `wantOff`。设定本身放不下（距离 2、高度 10、FOV 38）时自动拉开，设定不变这段距离就不变。
- **0 静态拉远（默认）**：不做动态处理。急转时 `camOff` 跟不上视线，飞机可能短暂贴边或出画一瞬，约 0.3 s 内被平滑带回；镜头不会为了出画被额外推拉（转弯时 `lerpV` 走弦带来的深度变浅是平滑本身的滞后，三种模式都有）。
- **1 侧滑软钳** `softClampFrame`：保持深度，把画面坐标过一道软膝 —— `FRAME_FILL` 以内原样，之外 `tanh` 渐近 `FRAME_SOFT_LIM = 0.9`。飞机大小不变、永不出画。
- **2 拉远带滞回** `stepFrameExtra`：用滞后的 `camOff` 算需要的额外距离 `camExtra`；上升 rate 8，需求消失后保持 0.6 s，再以 rate 0.8 收回。连续机动期间一直保持远距离。

**为什么旧做法会跳**：以前每帧用滞后的 `camOff` 判断，出画就瞬间沿视线后推并写回 `camOff`。大机动时误差在横向，纠正却在深度，平滑又把深度拉回 —— 推远、拉回、再推远，镜头前后“呼吸”。现在静态部分只看 `wantOff`，动态修正不写回平滑状态，两条反馈回路断开了。

### 机位 1：座舱
```js
var cp = p.pos + p.fwd * 3.4 + p.up * 1.1;
Renderer.setCamera(cp, p.fwd, p.up, S.fov + 6);
```

跟随滚转、`up` 用机体的、视场角比设置值宽 6°。代价是 `drawSky/drawGround` 仍按水平线切分屏幕，倾斜的真实地平线与填充不一致 —— 已知偏差，见 [rendering.md](rendering.md#地平线)。

### 机位 2：目标（从侧上方看双方）
- **有锁定目标**：取双方中点 `mid`，`span = max(140, dist)`；相机放在中点沿“水平垂线”方向 `side` 偏出 `span * 0.40 + 40`、抬高 `max(60, span * 0.26)`，`setCamera(cp2, norm(mid - cp2), (0,1,0), 55)`。
- **无目标**：机身后上方 `p.pos + fwd * -120 + right * 55 + (0, 50, 0)`，视场角回落到 `S.fov`。
- 两处都**刻意带侧向分量**：原来的实现是正上方 90 m 垂直俯视，视线与 `up` 完全共线、正交基退化，画面随机翻滚，玩家“找不到自己的飞机”。
- 有目标时 FOV 写死 `55`、**不读 `S.fov`** —— 这是既有实现，不是笔误，改的时候要知道它跟设置滑块脱钩。

### `else if` 挂错分支那次
`camMode === 1` 那一支前面的注释是一份事故记录：它曾经被误改成独立的 `if`，于是 `camMode === 0` 时既进不了 `1`，就掉进最后的 `else`（目标视角），**追尾镜头刚算出来的结果当场被覆盖**；而目标视角写死世界 `up`，画面看起来就完全退回“地平线永远水平”。这个 bug 骗过了所有相机测试，因为那些测试只复现 `camMode === 0` 的计算、不经过这里的 `else` 链。改这块时，`else if` 这三个字是语义的一部分。

---
## 目标、锁定与武器
### `cycleTarget()`（`F` / `Tab`）
（`ui/input.js`）

候选分成两组：`air`（`alive && team !== player.team` 的 `world.actors`）与 `surf`（`alive && team === 1` 的 `world.targets`）—— 中立的调节单元**不进锁定循环**。当前弹 `WEAPONS[player.special].target === 'air'` 时 air 是主类，否则 surf 是主类：**两类都要能锁到，只是顺序不同**。

排序在 `rankTargets(prim, sec)`：

- **屏幕内**（`M3.project` 落在画面里）按离瞄准点的屏幕距离排。瞄准点由 `aimRef()` 给：鼠标引导 = CMD 瞄准环的投影，键盘直控 = 鼠标光标 `mouse.x/y`。
- **屏幕外**按离本机的距离排。
- 总顺序：屏幕内主类 → 屏幕内另一类 → 屏幕外主类 → 屏幕外另一类。

按 `F` 取第一个；第一个就是当前目标时取第二个（不然按了没反应）。
**连按**：`TARGET_REPEAT_T`（1.5 s）内再按，沿上一次冻结的顺序（`tgtCycle`）往下走 —— 第二近、第三近……排序冻结是为了目标一动不会跳回刚才那个。
切换后 `lockProgress = 0`、`SFX.lockTone(false)`。

**短按 / 长按**（`tgtKey` / `TGT_HOLD` / `updateTargetKey`）：`F`/`Tab` 的 `keydown` 只记按下时刻，**松开**时才切目标（以前 `keydown` 就切）；按住 ≥ `TGT_HOLD`（0.45 s）则清空目标（SysNote `已取消选择目标`），松开不再切。帮助文字写作 `F / Tab`。

### `updateLock(dt)`
（`engine/game/lock.js`）

对空与对面是**两套判据**：

```js
cone     = w.lockCone * (player.pos.y > 18000 ? 0.78 : 1);      // 高空收窄
lockDist = w.lockDist * (player.lockRangeK || 1) * (spActive > 0 ? 1 - w.lockReduce : 1);
lockDist *= Ent.jamLockK(player);                                       // 被压制：最多减半
if (w.target === 'air') ok = dist < lockDist && off < cone;              // 距离 + 三维离轴角
else ok = dist < lockDist * 1.35 && -dir.y > -0.10
          && Ent.lockOff(player, t, w) < cone;                           // 距离 + 俯角 + 水平方位
player.lockInCone = (对空 ? off : Ent.lockOff(...)) < cone;              // HUD 的视场提示读它
```

对面弹走的是**火控投放包线**：水平距离够近、目标在机头下方，并且**水平方位**在锁定锥内（`Ent.lockOff`，世界垂直方向不算，与 AI、航线 strike 同一条规则）。以前只看俯角，正后方的目标也锁得上；更早的时候两个分支代码一模一样，玩家得把机头死死指着浮台。锁定速率按导引方式分档：`nezer → 1.5`、`ir → 0.55`、`eo → 0.60`、`laser → 1.6`、其余 `1.1`（单位 1/s）；丢锁按 `-2.2/s` 衰减。

另写三个标志给 HUD / 发射用：`lockOk`（本帧在锥角与距离内）、`lockInCone`（只看锥角，`drawConeCue` 读）、`lockCone`（本帧实际锥角）。`lockProgress` 满 → `player.locked = true`，不满或换目标/丢目标即复位为 `false`。`w.kind === 'ecm' || 'dew'` 直接 `lockProgress = 1`。

### `fireSpecial()`（右键 / `Enter`）
（`ui/input.js`；真正出膛的是 `engine/game/launch.js` 的 `launch()`。）

1. `state !== 'playing' || !player.alive` → 返回。
2. `ecm` → 转 `launch()`；`dew` → 播“GUS-2 是自动拦截系统”并返回；`spAmmo <= 0` 或 `spCd > 0` → `SFX.loseLock()` 返回。
3. **目标类别检查不拦开火**：`targetMismatch(w, t)` 矛盾时 `updateLock()` 不开始锁定（进度归零、目标保留）；开火时允许强制开火，按无锁定处理（`t = null`），出 SysNote `强制开火（无锁定）：…`（“按 R 换成对地挂载”）。类别对得上时同样不拦开火，但**锁定决定导弹拿不拿得到目标**：制导武器（`guided`）只有 `player.locked` 时才把选中目标交给 `launch()`，否则传 `null` —— 红外弹靠 `irAcquire` 在导引头视场里自己找、雷达 / 对面弹直飞（只有 `reAcquire` 类会再捕获），并出 SysNote `未锁定：…`。无制导武器不受影响。
   > 以前：发射总是带上选中目标，`lockProgress` 只驱动 HUD 锁定环和锁定音，不是开火条件。
4. `launch()` 成功后按武器类型播无线电：无制导 / `bomb/agm/asm` → **投放**；`seeker === 'radar'` → **Fox 3**；`laser` → **照射**；其余 → **Fox 2**。

### `launch(actor, target, w)` —— 玩家与 AI 的双路径
（`engine/game/launch.js`）

`Ent.makeAircraft()` 给每架飞机都建了 `slotCd: {}` 与 `spCd: 0`；**玩家**在 `Loadout.apply()` 里为每件武器填出真正的槽数组，**AI** 的 `slotCd` 始终是空对象。`launch()` 据此走两条冷却路径：

| | 玩家 | AI |
|---|---|---|
| 找槽 | `slotCd[wid]` 里第一个 `<= 0` 的槽；找不到就 `return false` | `slotArr` 为 `undefined` → 落到 `else if (actor.spCd > 0) return false` |
| 记冷却 | `slotArr[si2] = wp.cd`，再 `spCd = min(slotArr)` | `actor.spCd = wp.cd` |

- `slotCd` 里 **`SLOT_EMPTY`（`1e9`）的槽永远不可用**，所以“最快就绪的那个”`Math.min` 也不会被它污染。
- **一次按键只打 1 枚**（占 1 个槽），但 `nShot = min(wp.salvo || 1, spAmmo)` 枚会从**同一个槽**里连续出膛 —— “三联装”是“按一下出三枚”，不是“一个挂点占三个槽”。弹体从同一发射位置出膛，不做偏移。
- 发射位置按槽号排布：`side = (si2 % 2) ? 1 : -1`、`rank = floor(si2 / 2)`，机体坐标上偏出 `2.4 + rank * 1.9` 米。
- `ecm` 单独一条：开机设 `spActive = wp.duration`、`spCd = wp.cd`（也占第 0 槽），播 `SFX.laser()` 与一句无线电；`dew` 直接 `return false`（自动系统）。
- **没有交战规则拦截**：旧的 `roeBlocked` 分支已删，调节单元附近开火只有误伤扣分这一种后果。
- **无目标也允许发射**（无制导弹与“打出去自己找”的弹都不该被拦）。出声：玩家 `SFX.missile()` + `shotsFired++`；AI 距离玩家 < 6000 m 时 `SFX.missileFar()`。

`cycleSpecial()`（`R`，`ui/input.js`）只在 `loadoutList.length >= 2` 时切 `wpIdx`，然后 `syncWeapon()`（`world.js`）把槽数组里**最快就绪的槽**折算成 `spCd`。切枪**不清零 `lockProgress`**：换弹种类后“还锁不锁得住”应由新武器的参数重判，清零会让“对同一个敌人连打几种弹”这个多挂载玩法打不出来。

---
## 看门狗
```js
var WD_LIMIT = 1.5;
```

`watchdog(dt)`（`engine/game/update.js`）遍历 `world.actors`，把位置变化（三个分量绝对值之和）小于 `0.02` 的帧累加进 `a.wdStill`；超过 1.5 秒就：用 `console.warn` 打一条含 `name / wdStill / speed / fwd / ctrl / pos / hp` 的记录；把姿态重置成 `fwd=(0,0,1) up=(0,1,0) right=(1,0,0)`、速度设为 `min(max(vStallAt * 1.4, 180), vMax * 1.1)`（`vStallAt` 是当前高度的失速速度）、`vel = fwd * speed`、清 `stall`；`wdStill = 0` 让它继续飞。

**垂直起降免检**：悬停时位置本来就几乎不动，所以 `a.vtolOn` 的飞机不累加 `wdStill`（`moved < 0.02 && !a.vtolOn` 才累加），不会被误判成"钉住"。

**兜的是什么**：有飞机在空中“钉住”过（位置完全不动、速度读数却正常），根因至今没定位到，所以这是纯粹的兜底。**为什么值得兜**：玩家分不清“这架飞机卡住了”和“我打不着它”，一架悬停的敌机会让整场战斗都显得坏了。**为什么留 `console.warn`**：万一真被触发，那条记录就是下次定位根因的起点。`mission` 结束后 `update()` 不再运行，所以“结算时的静止”不会被误判成卡死。

---
## 开机自检 `preflight()`
`boot/main.js`，`init()` 的第一行。返回 `problems` 数组，全空时 `console.log` 一条绿色“自检通过”。检查内容：

1. **核心模块**：`M3 MODELS PLANFORM CODEX AIRCRAFT WEAPONS VOICES CALLSIGN SFX Renderer Ent AI HUD MISSIONS CAMPAIGNS Radio` 逐个查 `typeof window[...]`，缺任何一个就**立即 `report()` 并返回**（后面没法查）。
2. **每个机型**：`model` 在 `MODELS` 里、`gun` 在 `WEAPONS` 里、有 `hardpointGroups`、每组 `pts.length >= 2`（必须成对）、`phys.vMax` 存在；可驾驶机型还要 `PLANFORM.planes[model]` 存在，且每个挂载点组“在当前机体能力下至少有一种武器挂得上”。NPC 机型跳过最后一条 —— 下游弹的 `fits` 是空的。
3. **默认配置**（机型的 `defaultLoadout` 字段）：组存在、武器存在、`Ent.fitsKind` 匹配该组 `kind`、`canCarry(ac, w)` 成立（后者会报出缺哪项机体能力）。
4. **静态清单**：`needModels`（`frigatebird sailfish booby schist folded_wing sower relay cell sam radar depot cmdpost station missile bomb pod`，外加 `SHIPS` 表里所有舰船模型）与 `needWeapons`（`cel1 cel3v cel3 cel7 tca11 v11 v9 v17 v22 v25 v30 e4 l2 dl4 dl6 dl9 hwm kkv pgb`）逐项存在；清单以 `boot/main.js` 为准。
5. **每个任务**：`spawn / tick / win / lose` 是函数，且 `VOICES[m.id]` 存在。

**失败时怎么报**：`report(problems)` 在 `document.body` 末尾插一个 `position:fixed; bottom:0; z-index:9999` 的暗红框（`max-height:36vh`、可滚动），标题是“开机自检发现 N 个问题（请把这一段发给开发者）：”，每条一行 `·`；同时 `console.error`。**不弹窗、不阻断游戏** —— 开发者工具没开的时候，这条红条就是唯一的报告渠道。见 [DESIGN.md §6.1](../DESIGN.md#61-为什么有开机自检)。

---
## UI 装配：唯一数据源
`Game` 里所有 DOM 界面都是**现造现填**，HTML 只留空容器（容器来自 `locales/_html/` 的模板片段，生成方式见 [pages.md](pages.md)；根目录 `index.html` 现在只是启动器）。生成器分别住在 `js/ui/screens/` 的各文件里（见上面的“职责 → 文件”表）。

| 界面 | 生成器 | 唯一数据源 |
|---|---|---|
| 设置（独立页 + 暂停页签） | `buildSettingsInto(container)` | `SET_GROUPS` + `DEFAULTS` |
| 操作说明（手册页 + 暂停页签） | `buildHelpHTML(forPause)`（`ui/screens/help.js`） | `TABS`（六个页签的小节）+ `KEYS`（按键表）；图标由 `HELP_ICONS` 画 |
| 机库 | `buildHangar(view)` → `buildHardpointEditor(ac, lo, view)` | `AIRCRAFT` + `WEAPONS` + `$.loadouts` |
| 战役选择 | `buildCampaignList()` | `CAMPAIGNS[]` + `cleared`（进度） |
| 简报 | `buildBrief()` + `buildMissionList()` + `drawMap()` | `MISSIONS[missionIdx]` + `CAMPAIGNS[activeCampaign]` |
| 资料库 | `buildCodex()` | `CODEX[]`（`js/ui/codex/entries/<id>.js` 逐条注册，由 `zz-seal.js` 封存；条目可给 `html` 或 `build()`，可选 `mount()`），见 [codex.md](codex.md) |
| 更新记录 | `buildChangelog()` | `CHANGELOG.releases[]`（`js/core/changelog.js`，自动生成） |
| 结算 | `finish()` | 当场算出的 `score / rank / rows` |

- `buildSettingsInto(container)` 先 `container.innerHTML = ''`，再按 `SET_GROUPS` 的组标题、`makeSetRow(item)` 逐项生成；`range / select / toggle` 三种控件各一支分支。改设置项**只需动 `SET_GROUPS` + `DEFAULTS`**，独立设置页与暂停菜单自动同步。视角用 `select`（而不是热切换）是刻意的：视角误触的代价是一瞬间失去态势感知，必须“主动选、确认”。
- `buildHelpHTML(forPause)` 返回**两种内容**：`true` 是暂停菜单的一屏速查（`<h4>` + 按键表 + 要点），`false` 是独立手册的六个页签（一次显示一页，`bindHelpTabs` 做切换）。按键描述同源，详见 [hud.md](hud.md) 的「暂停菜单」一节。
- `buildHangar(view)` 与 `buildHardpointEditor(ac, lo, view)` **不再读写全局** `selectedAC` / `activeHpGroup`：视图状态都在 `view`（`Game.$.hangarView` 是机库页那一份，字段 `ac / group / ids / rebuild`；`ac` 读写 `$.selectedAC`），DOM 元素用 `$.viewEl(view, key)` 按 `view.ids` 取，所以别的界面可以传自己的一套 id 复用同一个编辑器。
- 机库是**唯一让玩家做长期规划的地方**，所以 `buildHangar(view)` 每次都重算：`Loadout.resolve` / `Loadout.mass` / `Loadout.passive` → 六维条显示**挂载之后**的实际值（缩水段用暗红标出并写净损失）→ 挂载点编辑器 → 俯视图 `PLANFORM.draw()`。选机体时重置 `view.group`；`$.loadouts[ac.id]` 只在第一次访问时经 `getLoadout()` → `Loadout.defaults(ac)` 初始化，之后留着玩家的改动。
- `buildBrief()` 末尾一定调 `drawMap(m)`；地图**不画陆地** —— 战役全在纯海域上进行，画岛等于承诺一片不存在的地形。`buildCodex()` 的条目支持 `build()` 动态生成，图鉴那几条必须动态出，否则改了 `js/data/` 文档就对不上。条目带 `mount()` 的，在 `innerHTML` 写进去之后再调（DOM 要先就位）—— `s4` 用它挂调节单元的 3D 预览。
- `buildChangelog()` 只画不写：版本号与条目全在 `CHANGELOG`（`js/core/changelog.js`）里，而它是 `tools/build/release.js` 从根目录 `CHANGELOG.md` 生成的。**发新版本不需要改这个函数**，只改 `CHANGELOG.md` 再跑一次生成脚本。条目文本里的 `**强调**` 与 `` `代码` `` 由 `clInline()` 还原成 `<b>` / `<code>`，而且**先转义再还原** —— 顺序反过来的话，转义会把刚生成出来的标签一起逃掉。`js/core/changelog.js` 缺失时（开发中直接开某个页面副本）降级成一句提示，与版本戳同一种处理。

---
## Radio：队列与字幕
`js/ui/radio.js`；同目录的 `js/ui/sysnote.js` 是 `SysNote`（屏幕中下方的单条系统提示，`show(html, {warn, dur})` / `clear()`，样式与无线电行同一套，一次只显示一条，新的顶掉旧的）。`show()` 在 `ui/screens/nav.js`，离开战斗时 `Radio.clear(); SysNote.clear()`。

```js
var queue = [], timer = 0, box = null, live = [];
```

- `play(id, evt)` 把整组台词**展开压栈**；`raw(line)` 压一条。台词对象形如 `{ who, cls, tx, gap }`。
- `update(dt)`：`timer -= dt`；`timer <= 0 && queue.length` 时弹出一条交给 `push()`，然后 `timer = L.gap === undefined ? 1.4 : L.gap` —— **`gap` 是“这条说完之后隔多久出下一条”**，缺省 1.4s。
- `push(L)`：造一个 `.rad-line <cls>` 的 `div`，`who` 包成 `.who`、正文包成 `.tx`；`live` 里记 `{ node, t: 5.6 }`；**超过 4 条就挤掉最旧的**；`cls !== 'fx'` 时播 `SFX.radio()`。`cls === 'fx'` 的字幕额外加 class `radiofx`，用于战场音效的字幕化。
- 淡出：`t < 0.5` 时 `node.style.opacity = max(0, t / 0.5)`，`t <= 0` 摘除。**字幕完全靠 `Radio.update()` 驱动**，而它只在 `update(dt)` 里被调用 → 离开战斗必须 `Radio.clear()`（见 `nav.js` 的 `show()`），否则队列没人推进、最后几条会永久挂在屏幕上。
- `world.radio === Radio`，所以任务脚本里的台词走同一个队列，玩家、僚机、`SEXTANT`、`fx` 共用一套节奏。队列**不分优先级**：谁的 `raw/play` 先调用谁先出队。

---
## 参数速查

| 想改什么 | 在哪 |
|---|---|
| `dt` 上限 / 异常兜底 | `loop()` 里的 `0.05` / `0.016` |
| 油门量程上限 / 减速板阈值（慢车） | `THR_MAX = 1.25` / `THR_IDLE = 0.04` |
| 油门推进 / 回落 / 加力阈值 | `controlPlayer()` 里的 `0.62` / `dt * 1.6` / `1.0` |
| 高 G 倍率 | `HIG_MAX = 1.90`（掉速见 `Ent` 的 `TURN_BLEED`） |
| 高 G 触发门槛 | `controlPlayer()` 里的 `demand > 0.55`、`Ent.vStallAt * 1.30` |
| 极点冻结 / 定速偏航 | `vars.js` 的 `POLE_HOLD`（sin 3°）/ `POLE_TURN_START`（sin 8°）/ `POLE_TURN_FULL`（sin 35°）/ `POLE_SWING_RATE`（40 rad/s）；`camera.js` 的 `POLE_FRAME_START`（70°） |
| 追尾镜头的偏航/俯仰平滑与位置跟随 | `1.2` / `9` / `7.5`（`exp` 时间常数） |
| 相机自由视角速度与回中 | 方向键的 `1.3` / `0.9`、`M3.smooth(..., 2.2, dt)` |
| 座舱偏移与视场 | `p.fwd * 3.4` / `p.up * 1.1` / `S.fov + 6` |
| 目标机位距离与张角 | `span * 0.40 + 40`、`max(60, span * 0.26)`、FOV `55` |
| 看门狗阈值 | `WD_LIMIT = 1.5`（静止判定 `< 0.02`） |
| 锁定速率 / 丢锁速率 | `updateLock()` 里的 `1.5 / 0.55 / 0.60 / 1.6 / 1.1` 与 `2.2` |
| 高空锁定锥收窄 | `updateLock()` 里的 `0.78`（> 18000 m） |
| 对面弹投放包线 | `updateLock()` 里的 `1.35` 与 `dir.y` 门槛 `-0.10` |
| 结算分值 / 评级线 | `finish()` 里的 `1000 / 3000 / 2000 / 4000 / 2500` 与 `16000 / 11000 / 7000` |
| 字幕停留 / 队列上限 / 台词间隔 | `Radio.push()` 的 `5.6` / `4`、`Radio.update()` 的 `1.4` |
| 粒子数量上限 | `compact()` 里的 `900` |
| 挂架高度 / 实体缩放 | `STORE_HY` / `pushOneStore()` 里的 `0.85` |
| 曳光长度与宽度 | `tracerGeom()` 里的 `13 / 290 / 90`、`wMul` |
| 设置项清单 | `ui/screens/settings.js` 的 `SET_GROUPS`（同 [hud.md](hud.md#各项)） |
| 文件位置 | 上表参数所在函数见前面“职责 → 文件”（`loop` / `preflight` 在 `boot/main.js`，`controlPlayer` 在 `control.js`，`updateLock` 在 `lock.js`，`finish` 在 `finish.js`，`updateCamera` 在 `ui/camera.js`，`drawTracers` / `pushOneStore` 在 `ui/frame.js`，`STORE_HY` 在 `js/engine/entities/mounts.js`，`compact` / `watchdog` 在 `update.js`） |

---
## 易踩的坑与设计取舍
1. **`else if` 挂错分支**（相机那一段）：`camMode === 1` 曾是独立 `if`，`camMode === 0` 掉进 `else`（目标视角）被覆盖，画面看起来完全正常。相机测试只复现 `camMode === 0` 的计算，漏掉了这条分支链。
2. **没有兜底 `else` 是有意的**：拼错的 `data-go` 什么都不做，而不是静默跳标题页。副作用是 `show('foo')` 会把 `state` 设成 `'foo'` 却没有任何屏幕被激活 —— 调试时先核对 `data-go` 与 `#scr-*` 的 id。
3. **`cleared` 的键是 `mission.id`**（不是 `missionIdx`），且只活在内存里 —— 调整 `MISSIONS` 顺序或增删关卡都不会让“已完成”标记错位。
4. **离开战斗不 `Radio.clear()` 就会残留字幕**，因为字幕淡出只由战斗循环里的 `Radio.update()` 推进。
5. **暂停时只停 `update`**，所以暂停菜单里改设置能立刻看到效果；反过来，任何“在 `update` 里做的一次性初始化”在暂停期间不会发生。
6. **方向键自由视角只在追尾机位有效**；**目标机位有目标时 FOV 写死 55、不读 `S.fov`**。
7. **加力/减速板是瞬时态**：拿它们当稳态读数去测会得到假失败（`tools/test/smoke.js` 的引擎出力断言只用稳态档位）。
8. **槽数组与挂载组的下标要自己维护**（`ui/frame.js` `pushStores()` 里的 `used{}`）：槽数组按武器建、遍历按组走，两组挂同一种弹时若不自己累加起始下标，就会“四个挂架共用前两个槽”，打掉一个两组同时消失、后两个永不消失。发射那边是对的（`launch` 遍历整个 `slotCd[wid]`），**只有实体渲染会错位**。
9. **`launch()` 兼容两种冷却形态**：`slotCd[wid]` 存在就走槽数组，不存在才退回 `actor.spCd`。AI 靠的就是后一条 —— 别把那个 `else if (actor.spCd > 0)` 删掉，否则 AI 会变成无冷却连射。
10. **`js/boot/zz-api-game.js` 里的 `window.addEventListener('load', ...)` 必须在 `Game` 所有文件之后加载**（文件名的 `zz-` 前缀就是为了排在最后）：`Game.init()` 第一件事就是 `preflight()` 检查所有全局模块，前面任何一个 `<script>` 没跑完都会报“核心模块 X 未加载”。**已知未释放**：`finish()` 之后 `world / player` 仍被 `Game.$` 与 `debrief` 的渲染路径引用，只有 `#btnAbort` 会置空。
11. **加关之后忘了写进 `CAMPAIGNS[].missions`**：关卡本身能跑、能通过 `preflight` 的字段检查，只是在选关界面永远列不出来。`preflight()` 现在会报“没有归属任何战役”，但触发它的前提是新关确实被加进了 `MISSIONS`。同一关被两个战役引用也会报。

## 本批更新

- **命中检测**：`scanShot`（`combat.js`）只处理子弹与舰炮弹。导弹与无制导弹的碰炸统一在 `Ent.contactScan`（`stepMissile` 里调用）。
- **锁定**：`updateLock` 按目标类别分支（`Ent.targetClass`）。`target: 'any'` 对地面目标不乘 1.35、不做俯角判据，锁定距离与对空一样。
- **目标切换**：`wantAir` 认 `'any'`；`targetMismatch` 对 `'any'` 直接交给 `weaponMatchesTarget`。
- **事件**：`combatEvents` 消化 `{type:'wingflare'}`，僚机掩护撒弹时发电台"干扰弹，掩护长机。"，8 s 限频。
- **开机自检**：默认挂载的合法性用 `Ent.fitsKind(w, kind, !ac.npcOnly)`，`npcOnly` 机型按 `npcFits` 判。
