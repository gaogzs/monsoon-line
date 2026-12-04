# 任务与战场生成

代码：`js/missions/**`（共享生成器 `_lib.js` + 每关一个文件 + `campaigns.js` + `zz-seal.js`）· `js/engine/game/`（`world` 对象 `newWorld`、`startMission`、结算 `finish`）· `js/ui/screens/brief.js`（简报 `buildBrief` / 地图 `drawMap`）· `js/data/voices.js`（`VOICES` 台词表，分水岭行动各关只是空壳）· `js/data/callsigns/`（`downstreamCallsign`）· 关卡简报与台词文字在 `locales/zh-CN/text/missions/<id>.json`，失败原因在 `text/fail/<id>.json`，成功原因在 `text/win/<id>.json`

## 0. 文件组织（v3.0.0 起）

原来的单文件 `js/missions.js`（`MISSIONS.push(...)` + 一堆全局生成器）已拆成：

| 文件 | 内容 |
|---|---|
| `js/missions/_lib.js` | 共享生成器（全局函数）：`spawnEnemy` / `spawnWingman` / `spawnDrone` / `spawnTanker` / `spawnAewc` / `spawnWinterport` / `spawnTarget` / `spawnCellField` / `spawnShip` / `spawnPlatform` / `bombTheBase` / `jammerRoute`，`spawnAlly` / `spawnAlliedSquad`（友军），`Mission`（`fail` / `win` / `radarTick`）、`Wave` / `Phase` / `spawnWave` / `compassDir` / `edgePoint`（关卡流程辅助，见文末「成功收尾与关卡流程辅助」），以及 `batchCallsigns`（sk1 批次呼号）、`SK_FITS`（sk1 机型→弹种）、`M11_FLAG_MARKS`（现无人读取）、`CELL_SPACING` |
| `js/missions/<id>.js` | **每关一个文件**：`Registry.mission({ order, id, no, name, … spawn / tick / win / lose })`。现有 16 个：`m01`–`m15`（`order` 10–150，每关 +10）与 `sk1`（`order` 1000）；v3.9 重写分水岭行动时旧的 `m1`–`m12` 全部删除，新关卡用全新 id | |
| `js/missions/campaigns.js` | `Registry.campaign({ order, id, …, missions: ['m01', …] })`，战役**按关卡 id 引用** |
| `js/missions/zz-seal.js` | `Registry.sealMissions()`（生成全局 `MISSIONS` / `CAMPAIGNS`，把战役里的 id 换成 `MISSIONS` 的全局下标）+ `getMission(idx)` |
| `js/missions/_schema.js` | 关卡字段 / 方位约定（`axis`）的文件头说明 |

`MISSIONS` 的全局下标 = 注册 `order` 的先后：`m01…m15` 是 0–14，`sk1`=15；游玩顺序与下标一致（战役 `cmp1` 的 `missions` 就是 `['m01', …, 'm15']`；`sk1` 属于另一场战役）。
关卡里所有玩家可见文字写 `T('missions.<id>.…')`，中文在 `locales/zh-CN/text/missions/<id>.json`（见 [text.md](text.md)）；脚本顺序的权威是 `tools/build/gen-index.js`（见 [pages.md](pages.md)、[modules.md](modules.md)）。

---

## 1. 职责边界

`js/missions/` 对外只有两个封存后的数组 `MISSIONS` / `CAMPAIGNS` 和一组共享生成器函数。它负责**每一关"战场长什么样"和"什么时候算赢/输"**：

| 做 | 不做 |
|---|---|
| `spawn(w)` 里摆飞机、平台、基地、兵力编成 | 主循环与状态机（`js/engine/game/`） |
| `tick(w, dt)` 里推目标文本、放台词、触发增援 | 实体物理与伤害（`Ent`） |
| `win(w)` / `lose(w)` 返回胜负 | AI 行为（`AI`），只通过标签与 `behavior` 影响它 |
| 用 `w.flags` 做一次性触发器 | 简报页 DOM（`js/ui/screens/brief.js` 的 `buildBrief` 读字段） |

`world` 由 `js/engine/game/world.js` 的 `newWorld()` 建立，任务脚本往里**追加**关卡专属字段（`baseTarget`、`cells`、`ace`…）。字段清单与实体结构见 [entities.md](entities.md#36-世界对象-world)。

---

## 2. 完整公开接口

### 2.1 全局

| 成员 | 签名 | 语义 |
|---|---|---|
| `MISSIONS` | `Array<mission>` | 16 关（`m01`–`m15` + `sk1`），下标即全局关卡编号（`missionIdx`），顺序 = 注册 `order` |
| `getMission` | `getMission(idx) → mission` | 取任务，越界用 `M3.clamp` 夹回合法下标（在 `zz-seal.js`） |
| `CAMPAIGNS` | `Array<campaign>` | **战役分组**，见 §2.4。战役选择屏（`js/ui/screens/`）读它 |

### 2.2 生成器（**都是全局函数，不在任何命名空间里；定义在 `js/missions/_lib.js`，排在各关文件之前**）

| 函数 | 签名 | 语义 |
|---|---|---|
| `spawnEnemy` | `spawnEnemy(w, o) → a` | 造一架敌机并推入 `w.actors`。`o` 字段见下表 |
| `spawnWingman` | `spawnWingman(w, idx, slotX, slotY, slotZ) → a` | 造僚机（机型写死 `folded_wing`，队形相对长机），登记 `w.wings[idx]` |
| `spawnDrone` | `spawnDrone(w, leader, o) → a \| null` | 以任意长机（飞机或舰船）为 `ai.leader` 的无人机，team 跟长机，**不**写 `w.wings`；`o.type` 机型（如下游 `gravel`）、`dx/dy/dz` 槽位、`cmd`、`skill`、`loadout`、**`leash`**（AI 长机的无人机自选目标的范围，米，0 = 缺省 `AI.LEASH_R`；玩家长机的僚机不读）、**`deck` / `runway`**（从带 `runways` 的宿主弹射起飞，同 `spawnEnemy`，无空闲跑道返回 null）；同队存活 ≥ `MAX_DRONES`（24）返回 null |
| `spawnTarget` | `spawnTarget(w, o) → t` | 调 `Ent.makeTarget(o)` 并推入 `w.targets`；`TARGETS[o.model]` 带 `mounts` / `launchers`（目前只有 `relay`）则 `Turret.attach`，`sam` 落到 `t.weapon`（批次 6.6）；**`o.armed === false`** 不挂自卫火力；中立单位（team 2）挂了也不开火 |
| `spawnPlatform` | `spawnPlatform(w, o) → t` | **固定式海上平台**（`o.platform` = `PLATFORMS` 的 id：`shoal` / `breakwater` / `sluice` / `reed` / `cairn` / `beacon`）：和 `spawnShip` 同一条路（`Ent.makeTarget` + 炮位 / 发射器），不走航线、不发水花；被击毁后不移除，改画 `<model>_wreck` 并下沉一截（`m02` `m05` `m07` `m09` `m13` `m15` 用它） |
| `spawnCellField` | `spawnCellField(w, {xs, zs}) → [{x,y,z}]` | **调节单元阵列**：`xs × zs` 每个点一个 3×3 编组，推进 `w.targets` 与 `w.cells`，返回各组中心。见下文「调节单元阵列」 |
| `spawnShip` | `spawnShip(w, o) → t` | **水面舰船**：按 `o.model` 查 `SHIPS` 表取 `hp/radius/value/label`（查不到回退 `SHIPS[0]`），直接调 `Ent.makeTarget` 并推入 `w.targets`；`team` 缺省 1、`fireCd` 缺省 `rnd(3,8)`；`o` 可覆盖 `hp/radius/value/label/team/drift/route/weapon/fireCd`；**机库**（`SHIPS[].hangar`，见 [data.md](data.md)）：`hangarCount`（开局机库数量，缺省 `capacity`）、`hangar: false`（关掉自动放飞）、`hangarLeash`（覆盖舰船数据的 `leash`：小 = 防御母舰，大 = 出击）；放飞与回收由 `tickHangar` 每帧驱动 |
| `spawnTanker` | `spawnTanker(w, o) → a` | **空中整备机**（批次 6.5，缺省机型 `puffin`）：`spawnEnemy`（`behavior: 'recon'`、`special: null`、team 缺省 0）+ `a.tanker` / `a.bigTarget` + 在 `o.a` ↔ `o.b` 两点间慢速来回盘旋的 `route: {loiter:true, wp, exit, arrive: 1500}`，登记 `w.refs[o.ref \|\| 'puffin']`，关卡用 `mission.resupply: [{ ref: 'puffin', r, hold, swap }]` 引用，它本身就是移动整备点；`o.a`、`o.b` 相距 3 ~ 6 km 为宜；**目前没有关卡使用** |
| `tickHangar` | `tickHangar(t, w, dt)` | 无人机航母机库（不由关卡直接调，`updateTargets` 对带 `t.hangar` 的舰船每帧调用）：每 `launchCd` 秒一波 `waveSize` 架、波内每 `stagger` 秒从空闲跑道放一架（`spawnDrone` + `deck`）；弹药池打空或血量 < 35% 的无人机改 `recall` 飞回舰尾槽位（舰后 240 m），进入 `dockR`（缺省 400 m）且低于 `recoverAlt` 后收回（`alive = false` + `escaped = true`，不计击毁 / 友军损失，机库 +1，再放飞是全新生成）；舰船被击毁不进这里；`t.hangar.hold = true` 暂停放飞 |
| `spawnAewc` | `spawnAewc(w, o) → a` | **空中预警机**：`spawnEnemy` + `a.aewc = true` + `route: {loiter:true, wp, exit}`。行为在 `js/engine/game/lock.js` 的 `updateAewc()` 里。己方预警机应摆在战区后沿（z 贴近边界），`spawnEnemy` 会把出生点落在它 25 km 内的敌方单位推到圈外 |
| `bombTheBase` | `bombTheBase(bomber, w)` | 轰炸机抵达投弹点的动作：48 个爆炸粒子 + 对 `w.baseTarget` 造成 340 伤害 |

> **水面舰船一律走 `spawnShip`。** `js/data/ships/` 里注册的 `SHIPS` 表（16 艘，见
> [SETTING.md 8.0.1](../world/SETTING.md)）提供 `model` / `hp` / `radius` /
> `value` / `label`，任务里只写"哪条船、在哪、由谁指挥"。
> 简报与台词里的舰船称呼必须取自 `SHIPS[].hull`（「虎鲸级」这类级名，不写字母数字编号）——
> v1.4.1 把当时关卡里编造的 `CON-*` 编号全部改了回来。
> 舰船用 `ttype: 'ground'`、`ground: true`（**不要**新造 `ttype:'ship'`：
> 渲染按 `MODELS[t.model]` 查表，`ttype` 只影响 HUD 文案与受损下沉分支）。
>
> **船会动，浮台不会。** `drift` 是随气流往复（浮空平台用），让一条船真的航行
> 要给它 `route`：`{ wp: [{x,z}…], speed, loop, arrive, onArrive, despawn }`，
> 有 `route` 时优先于 `drift`。`speed` 是**米/秒**，而 `SHIPS[].speed` 是节
> （`spawnShip` 不替你换算，需要按表取值时自己 ×0.514）。关卡里常见
> `loop: true` 的两点往返巡航，登陆舰（`m10` 等）用 `loop: false` 一路往目标开。实现见 [entities.md](entities.md#35-目标物-tkind-target)。

`spawnEnemy` 的 `o` 字段：`ac`（AIRCRAFT id，缺省 `'schist'`）/ `x y z` / `fwd`（缺省 −z）/ `speed`（缺省 300）/ `special`（**只在没写时**缺省 `'dl6'`；显式 `null` = 不带弹，预警机 / 轰炸机 / 运输用的 GAL-31 都这么传）/ **`loadout`**（逐组挂载，见下一节）/ **`rank`**（`rookie / pawn / elite / ace`；缺省取机型 `ac.rank`，再缺省按 `skill` 映射；`skill` 缺省取位格缺省值，没写 rank 也没写 skill 时 0.55）/ `skill`（缺省 0.55）/ `behavior`（缺省 `'pursue'`，同时写进 `a.ai.cmd`）/ `callsign` / `escort`（真值则 `a.ai.escort = true`）/ `wave` / **`team`**（缺省 1 / 敌方；**我方支援单位传 0**）/ **`pods`**（被动吊舱 id 数组，走 `Ent.passiveEffects()`，见 [loadout.md](loadout.md)）/ **`deck`**（批次 6.1b：带 `runways` 的宿主舰船 / 平台，飞机从其跑道起点弹射起飞，`Ent.deckSlot` 取空闲跑道、`Ent.deckPose` 取位姿、生成后 `Ent.putOnDeck`；没有空闲跑道返回 `null`，调用者下一帧再试；`o.runway` 指定第几条，机制见 `js/engine/entities/deck.js`）/ **`role`**（写进 `AI.attach` 的 role，缺省 `'enemy'`；支援机传 `'support'`）。机型带 `ewField`（黑曜岩）时 `spawnEnemy` 自动把它当作自由干扰场 `jam`（不改接战构型，`behavior` 仍缺省 `pursue`）；支援机的挂载预设写 `loadout: 'support'` 并配 `special: null`。

`special` 与 `pods` 都**同时管机制和外观**：

| 字段 | 机制 | 外观（实体挂载） |
|---|---|---|
| `special` | AI 唯一会发射的那件武器（`a.spAmmo` / `a.spCd`） | 铺满所有挂得住的组（`Ent.mountPlan`） |
| `pods` | `Ent.passiveEffects()` 汇总锁抗 / 装甲 / 干扰弹 | 从最后一组往前占（外侧 / 机腹），把重挂点留给 `special` |

两者是**共存**的：吊舱先占掉它挂得住的组，制式弹再铺满剩下的 ——
"一枚空空弹 + 一个干扰吊舱"就是这么来的（敌机带抗锁定吊舱就是这样）。吊舱占位后
导弹的可视挂架会变少，弹药池也跟着少：池 = 挂点数 × `perPoint`（玩家与敌机同一套规则，上游弹、下游弹都一样）。

弹种能挂到哪类挂点由 `js/data/weapons/**` 里的 `npcFits` 决定（**不是** `fits` —— 那是玩家机库的表）。
所以给敌机指定弹种时，要确认目标机型有对应的挂点类型：
`pelican` / `quartz` / `datum` / `lodestone` 只有机腹挂点，写 `special: 'dl6'`（格斗弹）
不会画出来（也不会报错 —— 它照旧能发射）。不想让它带弹就**显式写 `special: null`**
（`spawnAewc` 就是这么传的）；省略不写会拿到缺省的 `'dl6'`。

### 给 NPC 设计挂载

关卡里指定 NPC 挂什么，**上游与下游的写法不一样**：

| | 挂的是 | 写法 | 为什么不一样 |
|---|---|---|---|
| **上游 NPC** | 玩家那一套武器（`fits` 表） | 逐组 **`loadout: { 组id: 武器id }`** | 一型机能挂的东西很多，"带哪一种、带在哪一组"是任务要做的决定 |
| **下游 NPC** | 下游制式弹（`npcFits` 表） | 只写 `special`（+ 可选 `pods`） | 下游弹是单一弹种，适配表已经保证了它能落在哪几类挂点上 —— 没有"挑一件"这回事 |

**上游 NPC 的每一条都必须符合该挂点的选项限制。** 机库给玩家的选项是
`fits` ∩ `canCarry`，NPC 这边是同样两道：

1. **挂点类型**：这一组的 `kind` 必须在这件武器的适配表里
   （`js/data/aircraft/<id>.js` 的 `hardpointGroups[].kind` × 武器的 `fits` / `npcFits`）
2. **机体能力**：武器的 `needs` 必须落在机型的 `caps` 里（`canCarry()`）

写错了**不会崩**：那一组空着，同时在 `Ent.mountIssues` 里记一条人话，
并在控制台 `console.warn` 一次。`tools/test/smoke.js` 跑完所有任务后断言这份清单
是空的 —— 所以"配错了但没人发现"这条路是堵死的。
`node tools/render/render-mounts.js` 能把结果落成图，肉眼确认挂的是不是你想要的那些。

```js
// 一架用**上游武器**的 NPC 敌机（"上游 NPC"说的是它读哪张武器表，不是阵营）
spawnEnemy(w, {
  ac: 'frigatebird', team: 1, x: 0, y: 8000, z: 6000,
  loadout: { A: 'srm', B: 'vgt' },   // A 翼尖 / B 重挂 —— 都是挂得上的组合
  special: 'srm',                    // 当前触发的那件的默认值
  skill: 0.7
});
```

**下游战斗机（schist / basalt / sandstone / tideline）写预设名**：这四型的数据里有 `npcLoadouts`（名字 → 逐组配置），关卡写 `loadout: 'cap'` 这样的字符串即可，`spawnEnemy` 会取预设（查不到、或对象里写了不存在的组 id 都直接抛错）：

| 机型 | 预设 |
|---|---|
| basalt | `cap`（DAR-4 + BIN-9）· `lead`（DAR-4 分挂到 A、D 两对重挂点）· `lance`（批次 8：A 对挂 DAR-12 `tephra` 火山灰 4 发、D 对 DAR-4、B 对 BIN-9；只给少数精锐长机） |
| schist | `cap`（BIN-6 挂 A、B）· `capMix`（DAR-4 + BIN-6）· `capPod`（只挂 A，吊舱另写 `pods`）· `capLead` · `strikeShip`（BOX-14 + BIN-6）· `strikeLead` |
| sandstone | `escort`（BIN-9 挂 A、B）· `strike`（TUM-7 + BIN-9） |
| tideline | `patrol`（只挂 A） |

- **别只写 `special` 不写 `loadout`**：下游四型的新挂点已开放给敌机，没有 `loadout` 时制式弹会被铺满**所有**挂得住的组（槽数翻倍）。`spawnEnemy` 会为此记一条 `mountIssue`，smoke 会拦。`special: null` 且不写 `loadout`（运输机、预警机、轰炸机）不受影响。
- **同一种弹可以挂在几个组上，不必满载**：弹药池 = 挂点数 × `perPoint`，多挂一对点就多一对的弹、多一对的重量（飞机也会更重）；没写的组就是空着。
- **领队机用 `lead` / `capLead` / `strikeLead`**（池不变、槽数多一倍）：哪些是领队由探针 `tools/test/probes/probe-npc-loadouts.js` 的 `LEADS` 清单对着基线 `tools/test/baseline/npc-loadouts.json` 守着（其余敌机每种弹的池与槽数与开放新挂点之前逐项一致）。

几条**设计约束**（不是建议，是代码的边界）：

- **`loadout` 里的组就是全部装机。** 没写到的组空着 —— 不要指望
  `special` 去填满它（那层兜底只在完全没有 `loadout` 时才生效）。
- **`special` 可以省。** 没写就从 `loadout` 里取第一件当"当前触发的那件"；
  万一那一件被校验挡掉了，会自动换成第一件真挂上的（`buildNpcMounts`
  末尾的兜底），不会出现"AI 拿着一件不在机翼上的弹去开火"。
- **AI 只发射有导引头的武器。** 无制导弹（`clb` 炸弹 / `rkt` 火箭巢）
  它能挂、能画出来，但**不会投** —— AI 没有投弹瞄准逻辑。想让敌机对地，
  给它 `vgt` / `v25` / `lcm` 这类，而不是 `clb` / `rkt`。
- **混挂是有意义的**：AI 每次开火前按"目标类别（对空 / 对面）+ 射程"
  重挑一件（够得着的里面取射程最短的）。同一架飞机遇到空中目标用格斗弹、
  遇到海面目标用对地弹 —— 前提是两件都真的挂上了。
- **吊舱（`pods`）与逐组 `loadout` 可以共存**：`loadout` 先落位，
  吊舱只去占它没写到的组 —— 两者看中同一组时 `loadout` 赢。
- **带得动对面弹的敌机现在会主动去找面目标**（空中没有目标时）。
  这是新接上的一条 AI 行为：以前 `nearestEnemy` 只扫飞机，
  `world.targets` 对 AI 是不存在的。想让某关"敌机来炸基地"，
  给它一件对地弹就够了 —— 注意这会真的改变关卡的可失败条件。
- **对地攻击要安排在低一些的高度**。实测：从 5 km 平飞打 6 km 外的
  海面目标，`vgt` 会在离目标还有几百米的地方到期（20 秒寿命用完）——
  这型弹的动力段撑不住从高空斜着压下来的距离。3 km 上下进入就能命中。
  （AI 接近面目标时**不会**一头扎下去，见 ai.md 的 `approachSurface()`；
  所以"投得出去"这件事得由任务的高度安排保证。）

### 空中预警机

预警机是**航线型单位**（`a.route` 让 `AI.update` 完全绕开空战逻辑），
但它与轰炸机有一处不同：`route.loiter = true` 让它**在两个航点之间来回飞、
永不退场** —— 轰炸机是"事件"，预警机得一直在那儿。击落它是唯一让它消失的方式。

`spawnAewc(w, {ac, team, label, x, y, z, a, b})` 只负责造出来与设航线；
**它做什么**写在 `js/engine/game/lock.js` 的 `updateAewc()` 里（那里能用到 `bearing()` /
`setWingCmd()` / `Radio`）：30 km 搜敌 → 方位通报 → 我方调度僚机 /
敌方给下游分配目标 → 被 `suppressed` 压住时沉默。

- **友方预警机**：各关的我方鹈鹕（team 0，`label: 'SEXTANT'`，战区后沿来回盘旋）—— 无线电里报了整场战役方位的那个人有了实体
- **敌方预警机**：下游 `ROK-2 石英`（team 1），被打掉时多半是该关的阶段事件
- **干扰机**：下游 `ROK-44 磁石`走 `jammerRoute`（`_lib.js`；现为 `Route.plan([goto, loiter], {jam})`，整条航线随队干扰）：飞到站位点后在两点间盘旋、不退场；玩家一方任何单位
  （飞机或舰船 / 设施）进入干扰半径（12 km）就开机（`js/engine/ai/` 的 `jamAuto`）。
  一波 30 s，强度从 1 线性降到 0.6（`openEcm` 的 `wave` 选项，不走"被对抗掉"曲线），隔 3 s 重开回满。
  磁石升限 16 km，高空关里要贴着升限飞

### 各关兵力：敌方一律是下游

**所有 team 1 飞机都是下游机型、挂下游弹**（早先混着上游的 F-9 / D-21 / D-33 / G-6，
挂 GUT-9 / GUT-12 —— 对面不该开着我们的飞机）。上游机型只出现在玩家机库与我方（team 0）；
我方友军小队的呼号与机型固定，见 `FRIEND_SQUADS`（[data.md](data.md)）。
**各关具体的兵力编成**以 [MISSION-REVISION.md](../world/MISSION-REVISION.md) 的逐关设计表与各关文件的 `spawn()` 为准，这里不再逐关抄一遍（以前的表对应的是已删除的旧 m1–m12）。
禁用单位（海鹦、黑曜岩、砾石、独角鲸、怪诞虫）与单位覆盖由 `tools/test/probes/probe-unit-coverage.js` 守着。

`spawnWinterport(w, {x, y, z, skill})`（`_lib.js`）是冬港生成器（现由 `m13` / `m15` 调用）：GAL-31、`loadout: 'lead'`（`{A:'dl4', D:'dl4', B:'vbn'}`）、
`phys` 覆盖（"人比飞机快"）、`isAce` / `bigTarget`、写入 `w.ace`。

**舰艇的 `weapon` 对 team 0 同样生效**：上游舰带 `ss6`（FAN-6）只打敌机、从不朝玩家开火；
team 2 带了也不开火。选目标规则见 [ai.md](ai.md)「水面 / 地面目标的对空射击」。

### 背景单位（`team: 2`）

几个与战局无关的单位作为**环境**放进战场，一律 `team: 2`（例：`m01` 的群岛国潮线 / 浪花 / 巡逻艇「屿」，`m04` 的三条中立国民用船，`m09` 的石堆炮台，`m13` 的管理局船与控制平台）：
`cycleTarget` 只收 team 1，所以玩家锁不到；`js/engine/ai/` 的 `nearestSurfaceTarget`
把 `team > 1` 排除，所以 AI 也不认。它们不计入胜负（除非关卡自己写了"不许打中立"之类的剧情条件，如 `m04` / `m09` 的 `Mission.fail`）。

这是"不做中立识别机制"下唯一干净的安排：要么能打、要么不在交战语法里，
没有"能锁但不该打"的中间态。"要保护的人"则不同：它们用 `team: 0`（否则下游战斗机不会把它们当目标），
如 `m03` 的管理局勤务机 `datum` MERLI「水准」。MERLI 只有一个机腹挂载组、而机腹挂不了任何
空空弹，所以任务里显式写 **`special: null`**、不写 `loadout`（与设定"名义上没有武器"一致；
省略 `special` 会拿到缺省的 `'dl6'`，只是挂不上、画不出来）。`behavior: 'recon'`。

MERLI 的活是**巡视检查单元状态**：`route: { wps, wpIdx: 0, wp, alt, arrive: 1500 }`，
`wps` 是调节单元编组中心附近的两个航点，每个比编组基准高度低 1500 m（从下方看，也不会钻进单元里）。
走的是 `AI` `updateRoute` 的 `wps` 分支：飞完一圈从头再来，永不退场，见 [ai.md](ai.md)。

### 调节单元阵列 spawnCellField

**每一关都有调节单元**（含 sk1）：玩家在哪一关都能爬到 18 km，爬上去就该看见它们。
单元的样子和数值只写在 `spawnCellField` 这一处：

- `o.xs × o.zs` 的笛卡尔积是各编组中心（按 30 km 一格摆；一组占 20×20 km，组间留 10 km 空当）
- 每组 3×3，组内间距 `CELL_SPACING = 10000` m，水平再 ±300 m 抖动
- 每组一个基准高度 `rnd(18500, 21000)`，组内每个单元再 ±500 m
- 单元：`ttype: 'air'`、`model: 'cell'`、`hp: 400`、`radius: 34`、`drift: 14`、`team: 2`、`friendlyAsset`
- 推进 `w.targets` 和 `w.cells`；返回 `[{x, y, z}]`（各组中心与基准高度，m03 用它铺 MERLI 的航线）

| 关卡 | m01 m03–m10 | m02 | m11–m15 | sk1 |
|---|---|---|---|---|
| 编组 | 2（`xs:[0]`, `zs:[0, 30000]`） | 2（`zs:[-15000, 15000]`） | 4（`xs:[±20000]`, `zs:[0, 30000]`） | 4（`xs:[±15000]`, `zs:[±15000]`） |
| 单元 | 18 | 18 | 36 | 36 |

几十个单元的代价由三处裁剪兜住：`js/ui/frame.js` 不画 30 km 外的（`CELL_DRAW_RANGE2`）、
HUD 不标 10 km 外的（`js/ui/hud/radar.js` 的 `farCell()`，罗盘 / 雷达 / 目标框都一样）、`scanShot` 先比高度差再求交。
`tools/test/smoke.js` 逐关检查：单元数在 9–60 之间、高度 17.5–21.5 km、`team 2` + `friendlyAsset`、都在 `targets` 里。

**没有交战规则锁定。** 单元附近什么武器都能打，后果只有误伤扣分（`friendlyLoss`）；
文字上只剩一句"谨慎使用重型武器"。

`spawnWingman` 写死的部分：机型 `folded_wing`、阵营 0、`isDrone: true`、不再指定 `special`（挂载由 KA-7 的 `defaultLoadout` 按组落位：翼下 TOR-3 ×2、机腹弹舱 CLA-4 ×2）、AI `role: 'drone', skill: 0.62`、`formation: {dx,dy,dz}`（即传入的槽位）、`a.wingIdx = idx`。

### 2.3 台词（`js/data/voices.js` + `js/ui/radio.js`）

| 成员 | 语义 |
|---|---|
| `Radio.play(missionId, evt)` | 按任务 id + 事件名取 `VOICES[missionId][evt]` 入队（台词正文是 `T('data.voices.VOICES.<id>.…')`，中文在 `locales/zh-CN/text/data/`） |
| `Radio.raw(line)` | 直接插一条 `{ who, cls, tx, gap }` |
| `downstreamCallsign(i)` | 取第 i 个下游呼号，格式 `"旱沟 DRYGULLY"`，越界取模 |

任务脚本用的是 `w.radio`（`newWorld` 里指向 `Radio`）。全局事件 `'start'` 由 `startMission` 播，`'allyDown'` / `'playerHit'` 由 `js/engine/game/` 主循环播。**分水岭行动 `m01`–`m15` 不用 `VOICES`**：各关在 `tick()` 里用 `w.radio.raw({ who, cls, tx, gap })` 现播（文本 `T('missions.<id>.r.…')`），成功收尾的友军欢呼写进 `w.winCheers`，`VOICES.m01…m15` 只是启动预检要求的空壳。

### 2.4 战役（`CAMPAIGNS`）

一场战役 = 一组关卡 + 一份展示文案（`js/missions/campaigns.js` 里的 `Registry.campaign({...})`）。它**不参与战场生成**，
只是让界面能画出"打的是哪一场仗"这一层。

| 字段 | 谁读 | 说明 |
|---|---|---|
| `id` | `preflight` | 战役标识，如 `cmp1` |
| `no` | 战役卡片 | `'CAMPAIGN 01'` |
| `name` / `en` / `sub` | 战役卡片 | 中文名 / 英文代号 / 完整行动代号 |
| `loc` / `period` | 战役卡片 | 区域与起止时间，都是纯展示 |
| `desc` | 战役卡片 | 一段话，压缩自 `js/ui/codex/` 的同名战役条目 |
| `missions` | `js/ui/screens/brief.js` 的 `campaignOf` / `campaignProgress` | 源码里写**关卡 id 数组**（`['m01', 'm02', …]`）；`Registry.sealMissions()` 封存时换成 **`MISSIONS` 的全局下标数组**，运行时读到的是下标 |

三条硬约定：

1. **战役按关卡 id 引用，运行时用全局下标，不是局部序号。** 源码里写 `missions: ['m01', …]`，
   封存时由 `Registry.sealMissions()` 换成 `MISSIONS` 的下标（引用了不存在的 id 会直接抛错）。
   `missionIdx` 全项目只有一套（`MISSIONS` 的下标），战役不另建索引 —— 两套索引互相换算
   是这类分层界面最容易长出来的一类 bug。以前这里手写下标数组，要自己保证和
   `MISSIONS` 的追加顺序一致；改成 id 之后这一类笔误不会再发生。
2. **每一关恰好属于一个战役。** 漏挂会让关卡存在却永远选不到，
   `preflight()` 会报"没有归属任何战役"；重复挂也会报。
3. **`missions: []` 是合法的**，表示"资料封存"的占位战役：战役屏会把它
   画成不可点的卡片，且只写"该方向的作战档案尚未解封"——
   **不写地名与年份**，免得提前承诺还没定的设定。

`preflight()`（`js/boot/main.js`）检查：下标越界、一关多挂、漏挂、
`id`/`name` 缺失。它**不检查** `desc` / `loc` / `period` —— 漏了只是卡片上少一行字。

---

## 3. 任务对象字段清单

对照 [DESIGN.md 第 10 节](../DESIGN.md#10-如何加一关)：

| 字段 | 谁读 | 说明 |
|---|---|---|
| `order` | `Registry` | 注册顺序（封存后从对象上删掉），决定 `MISSIONS` 的全局下标；`order` 与 `id` 都必填、`id` 不能重复 |
| `id` | `Radio.play`、`VOICES[id]`、战役的 `missions`、`finish()` 的收尾语、`preflight()` | **必须与 `VOICES` 的键同名**；`T('missions.<id>.…')` 的文字键也用它；v3.9 起 id 是两位数（`m01`），旧存档里的 `m1`–`m12` 会被 `loadSave` 丢弃 |
| `no` | 简报、开场 banner、结算副标题 | `'OPERATION 01'`（战役内序号以简报页重编的为准） |
| `name` / `en` | 同上 | 中文名（`T('missions.<id>.name')`）/ 英文名 |
| `loc` / `date` | 简报页 | 地点、任务时间 |
| `geo` | 简报页缩略世界图与地区放大图（`js/ui/screens/brief.js` 的 `drawWorld` / `drawRegion`） | `{ lat, lon }`，十字标出任务位置；`loc` 里有度分的关直接换算，没有度分的关（如 sk1）用分水群岛中心 12°N 134°E。字段约定见 `js/missions/_schema.js` |
| `altStart` / `speedStart` | `startMission` | 初始高度/速度，**会被 `spawn()` 覆盖**（见坑 §8.1） |
| `timeLimit` | `startMission`（`js/engine/game/mission-start.js`）→ `world.timeLimit/timeLeft`；`js/engine/game/update.js` 主循环、`js/ui/hud/` 的 `drawObjective`、`finish()` | 关卡时限（秒）。`0` = 无时限。**归零即判负，由主循环统一处理**，任务脚本不需要自己写倒计时（现只有 `m10` 用，840 秒；`m11` / `m15` 的倒计时是关卡内部计时器，因为要自己写失败原因 / 归零是胜利） |
| `arena` | `js/engine/world/arena.js` 的 `Arena.state`（`update` 每帧对玩家算）；雷达边界线；AI 软转向（`engine/ai/brain.js`） | 战区边界 `{ cx, cz, half, warn }`（世界米，方形）。**每关必写**，取值见 §3.1 |
| `resupply` | `js/engine/world/resupply.js` 的 `Resupply.init / update`；雷达整备圈；告警栏 | 整备点声明数组，每关必写，条目格式见 §3.1 |
| `prose` | 简报正文（`innerHTML`） | 允许 HTML；写 `T('missions.<id>.prose')` |
| `objectives[]` | 简报目标列表 | `T(...)` 字符串数组 |
| `threats[]` | 简报威胁列表 | `T(...)` 字符串数组，样式类 `th` |
| `intel` | 简报情报栏（`innerHTML`） | 允许 HTML |
| `map[]` | `drawMap(m)`（`js/ui/screens/brief.js`） | `{ x, z, type, label }`，坐标含义见 §4 |
| `spawn(w)` | `startMission` 调一次 | 摆放全部初始单位 |
| `tick(w, dt)` | 主循环每帧 | 目标文本、触发器、增援 |
| `win(w)` / `lose(w)` | 主循环每帧，先 lose 后 win | 必须返回布尔值；`win()` 返回 true 之前用 `Mission.win(w, key)` 写成功原因，用 `w.winCheers` 写友军欢呼 |
| `outro(w)`（可选） | 成功收尾开始时调一次（`beginWin`） | 让残余敌机撤退（`a.ai.retreating = true` 或 `egress` 路线）之类 |

**由任务脚本追加到 `world` 的字段**（非任务对象字段，但属于同一份契约）：

| 字段 | 出现于 | 用途 |
|---|---|---|
| `objective` / `objectiveSub` | 全部关卡 | HUD 目标行 |
| `flags` | 全部关卡 | 自由字典，一次性触发 |
| `baseTarget` / `baseHpFull` | m07 m08 m09 m10 m12 | 必须保护的前进基地 / 航母；`baseHpFull` 写入后无人读取 |
| `dangerAltitude` | m07 m11–m15 | 低于此高度可躲地面雷达（`js/engine/game/combat.js` 的 `updateTargets` 读）；**默认 1500**，m07 设 700，其余设 1500 |
| `detected` | m02 m05 m07 m09 m13（由 `Mission.radarTick` 写）及手写的关 | 被雷达照射；防空阵地开火的前置条件（一帧延迟，见 §8） |
| `cells[]` | 全部关卡 | 调节单元（`spawnCellField`），与 `targets[]` 是同一批对象 |
| `m01`…`m15`（`w.<关id>`） | 各关自己的 | 每关把自己的状态收在 `var S = w.mNN = { … }` 一个对象里（友军小队、波次、计数器），不往 `w` 上散放 |
| `guarded[]` | m08、m10 | 必须保护的舰队（沉任一即判负；基地另由 `baseTarget` 判） |
| `base` / `aa` / `myFleet` `arsenal` / `flagship` / `dry` | m12 / m13 / m11 / m14 / m15 | 各关自己的关键单位引用 |
| `phase` / `phaseT` | 用 `Phase` 的关卡 | 阶段名与进入时刻（`Phase.set / is / since / once`，见文末） |
| `win` / `winCheers` | `Mission.win` / 各关 `win()` | 成功原因 `{ key, params }` / 友军欢呼台词 `[{ who, cls, tx, gap }]`，`beginWin` 读 |
| `fail` | `Mission.fail` | 失败原因 `{ key, params }`，`failReason()` 读 |
| `skQueue` / `skBatch` | sk1 | 随机遭遇的六个批次（`spawn()` 里一次性掷好；各批飞机由 `tick()` 按顺序放出，不再掷骰） |
| `timeLimit` / `timeLeft` | `newWorld()` | 关卡时限；`startMission` 从 `mission.timeLimit` 落进来；归零时主循环播一句"时间到"并 `finish(false)` |
| `groundKilled` | `newWorld()`，`Ent.killGround` 累加 | 被摧毁的地面/海面目标数（结算单列一行，`js/engine/game/finish.js` 的 `finish()` 里 `gk * 400`；低于一架飞机的 1000，免得"打不还手的设施"成为刷分捷径） |
| `friendlyLoss` | `js/engine/game/combat.js` 的 `hitTarget` 写、`finish()` 读 | 误伤扣分（玩家打掉 `friendlyAsset` 一次 +1） |

### 3.1 战区边界与整备点（v3.5.0）

**`arena = { cx, cz, half, warn }`**：世界米，方形战区。`half` 是真边界到中心的距离，`warn` 是边界内侧警告区的宽度（各关统一 6000）。
判定用切比雪夫距离：`edge = half − max(|x−cx|, |z−cz|)`；`edge ≤ 0` 为越界（`out`），`0 < edge < warn` 为警告（`warn`），其余在界内。
没有 `arena` 的关卡恒为界内（老场景不受影响）。分水岭行动十五关的战区边长约 100 km，**绝大多数关统一取 `{ cx: 0, cz: 14000, half: 50000, warn: 6000 }`**，让各阶段能分布在战区不同位置、援军有地方从边界外飞入：

| 关 | cx | cz | half |
|---|---|---|---|
| m01–m03、m05–m08、m10–m15 | 0 | 14000 | 50000 |
| m04 | 10000 | 10000 | 48000 |
| m09 | −12000 | 14000 | 50000 |
| sk1 | 0 | −1000 | 37000 |

（`tools/test/probes/probe-extent.js` 仍可量出出生点 + 航线点 + 120 s 实际位置的外包盒，用来检查边界有没有切到兵力。）

玩家侧：警告区告警栏 + 指挥无线电；越界后画面 8 s（`ARENA_FADE_S`，`update.js`）渐黑，渐黑到底判负（失败原因 `fail.arena`），折返同速恢复。
AI 侧：独立行动的 AI 在警告区内被软转向拉回中心（见 [ai.md](ai.md)）；僚机、无人机、航线单位不受影响。

**`resupply = [条目…]`**，条目二选一：

| 形式 | 字段 | 含义 |
|---|---|---|
| 单位整备点 | `{ ref, r, hold, … }` | `ref` 是 `spawnShip / spawnPlatform` 的 `o.ref`（登记在 `world.refs`），该单位必须 `team 0` 且带 `resupply` 标签；玩家**水平**距离进到 `r` 以内驻留 `hold` 秒整备；3×`r` 以内告警栏显示距离 |
| 界外整备区 | `{ edge, hold, … }` | `edge` = `'+x' \| '-x' \| '+z' \| '-z'`。关卡里没有母舰 / 机场时用。玩家身处战场**那一侧**的警告区或界外区（`Arena.inEdge`）驻留 `hold` 秒整备；**整备区内不触发越界渐黑**；雷达上那一侧的警告带改画淡青纯色填充 |

两种条目共有的可选字段：

| 字段 | 缺省 | 含义 |
|---|---|---|
| `swap` | `false` | `true` 弹出重选挂载界面；`false` 直接补满 |
| `uses` | **无限** | 可用次数。**整备区默认都是无限的**，不要设计"用一次就耗尽"的补给区；写了数字才会耗尽（耗尽后告警栏「补给耗尽」） |
| `reset` | `'keep'` | **补给结束后飞机的位置**（见下） |
| `npcDelay` / `npcAway` | `3` / `4`（秒） | NPC 触发整备后多久从战场消失、再过多久在重置位置出现 |

**`reset` 的取值**（玩家与 NPC 共用 `Resupply.resetPose`）：

| 取值 | 效果 |
|---|---|
| `'keep'`（缺省） | 位置、朝向、速度都不改动 |
| `'runway'` | 单位整备点（航母）：放到该舰甲板跑道的末端、刚离舰的样子——顺舰首方向、略爬升（约 4°）、高出甲板 8 m、速度 1.4×失速速度。舰的数据 `ship.runways`（`[{ x, y, z, yaw }]`：本地坐标，x 右舷、z 舰首、y 甲板高，`z` 是起飞端，`yaw` 相对舰首的偏角 rad）有多条时**随机取一条**。座头鲸号有左右两条平行跑道（x = ∓9），起飞端都在舰首 |
| `'inward'` | 界外整备区：**同一位置**，机头正**背对界外**（朝战场内侧）、平飞；速度不低于 1.4×失速速度 |
| `{ pos: [x, z], y, heading, speed }` | 自定义：世界坐标；`heading` 是度（0 = +z、90 = +x）；缺的字段保持不变 |

**玩家**确认整备后立刻套用 `reset`，镜头瞬移（`$.snapCamera`）跟过去。界外整备完之后有 15 s 宽限（`EDGE_GRACE`）：这段时间内整备区里仍不渐黑，给"深入界外"的玩家掉头的时间；宽限过了赖在界外就照常渐黑（所以它不是"躲在界外永远安全"）。

**NPC**（`team 0` 的 AI 飞机）：进入整备范围、**并且**处于需要补给的状态（特种弹药不足一半 / 机炮不足三成 / 血量低于六成）时触发，不用驻留；开局就在范围里的要先离开一次。过 `npcDelay` 秒后从 `world.actors` 里**摘出去**（`alive` 仍为 `true`，所以不触发"僚机损失"；追它的 AI / 导弹丢目标），再过 `npcAway` 秒补满（`Ent.rebuildMounts`）、套用 `reset`、放回战场。同一个出口两次放出至少隔 2 s，免得叠在同一点。

**僚机—长机关系**（不限于玩家）：有长机的飞机是僚机——`a.ai.leader` 指向长机（`spawnWingman` 写 `leader: w.player`；没写 `leader` 的 `role: 'wingman' / 'drone'` 是老式的玩家僚机，默认跟玩家，见 `Resupply.leaderOf`）。规则：

- 僚机**永远不自主整备**（它们不会自己进入补给状态）。
- 长机整备完成时，它的僚机**一同补给**，不管离得多远（`Resupply.squadRearm`）。长机可以是玩家（确认整备那一刻），也可以是 NPC（NPC 长机**重新出现**的那一刻）——以后 NPC 有了自己的僚机，同一套机制直接适用。按补给点的 `reset` 分三种：

| `reset` | 僚机怎么处理 |
|---|---|
| `'runway'`（航母 / 机场） | 立刻从战场消失（`alive` 仍为 `true`），过 `npcAway` 秒（缺省 4）后照常从跑道末端随机一条出现；同一出口按 2 s 错开 |
| `'inward'` / 自定义 | 立刻补满，并重置到跟随长机的**默认阵型位置**（`ai.formation` 的槽位：右 `dx`、上 `dy`、前 `dz`，同航向同速度） |
| `'keep'`（缺省） | 立刻补满，原地不动 |

`Resupply.wingmenOf(world, leader)` 取长机在场的僚机；已经摘出去、在离场周期里的不算。**僚机的跟随行为**目前仍读 `world.player`（`brain.js`），`ai.leader` 现在只用来决定"谁跟着谁整备"；批次 5 做"长机泛化"时再让跟随行为也读它。

各关现状：`m01 m03 m04 m05 m06 m13 sk1` 只用 `edge: '-z'`（玩家身后，hold 6、`reset: 'inward'`）；`m02` 引用防波堤（`ref: 'breakwater'`，r 3500、hold 12，`reset` 缺省 `keep`）；`m07` 引用浅滩站（`shoal`，r 2800、hold 8、`inward`）；`m09` 引用防波堤（r 2800、hold 8、`inward`）；`m08` `m10` 引用座头鲸号（`carrier`，r 1500、hold 4、`reset: 'runway'`）；`m11` `m14` 引用航母（`carrier`，r 2500、hold 4、`runway`）；`m12` 引用前进基地（`base`，r 2600、hold 6，`keep`）；`m15` 三种都有（`edge: '-z'` + 防波堤 `bw` + 浅滩站 `sh`，r 2600、hold 6）。均为无限次。**HUD 告警栏现在显示「距离/触发半径」**（`Resupply.status` 的 `near` 与单位整备点的 `hold` 都带 `dist` / `r`，见 [hud.md](hud.md)）。
流程与细则见 [game.md](game.md#整备界面与-rearmopen) 与 [loadout.md](loadout.md#整备点复用-loadoutapply)。

---

## 4. `map` 坐标的含义

`map` 里是**世界米**，与 `spawn` 用的是同一套坐标（玩家在 −z、机头朝 +z），**没有 `y`**——它是俯视简报图，画不出高度。

每关的 `axis` 声明世界 +z 的真方位（度）：上游在北、下游在南，所以多数关卡 `axis` 在 135–225 之间，每关取不同值让战线方向不重复。罗盘（`js/ui/hud/` 的 `drawCompass`）、`js/engine/game/combat.js` 的 `bearing()`、简报地图都加上它；简报 / 台词里的方向词必须按换算后的真方位写。

### 时间与天色（可选）

```js
time: { hour: 15.5 },          // 当地太阳时（0–24）；缺省 = 现有外观（缺省预设）
sun:  { az: 250, el: 20 },     // 直接给太阳：真方位°（北 0 顺时针）与高度°，优先于 time
```

太阳位置、天空、海面、雾、云色按太阳高度在 `Shading` 的环境预设之间插值（正午 / 上午午后 / 金色时段 / 黄昏），不做夜战；真方位按本关 `axis` 换成世界方向。`mission.time` 是“一天中的时刻”，与 `world.time`（本局已过时间）无关。字段约定写在 `js/missions/_schema.js` 开头，由 `startMission` 调 `Shading.setEnv`，细节见 [rendering.md](rendering.md#关卡时间与天色shadingsetenv)。各关取值（`date` 的 L 时刻与 `time.hour` 对应；太阳按北纬 12°、春分算）：

| 关 | date | `time` | `axis` | `altStart` |
|---|---|---|---|---|
| m01 第一滴雨 | 2078.03.14 / 0610L | hour 6.17 | 200° | 4000 m |
| m02 铁砧之下 | 2078.03.17 / 0540L | hour 5.67 | 190° | 500 m |
| m03 线 | 2078.03.21 / 1130L | hour 11.5 | 175° | 18500 m |
| m04 过路的船 | 2078.03.25 / 1500L | hour 15.0 | 180° | 3000 m |
| m05 静默的航标 | 2078.03.29 / 1720L | hour 17.33 | 210° | 2500 m |
| m06 第二梯队 | 2078.04.02 / 0650L | hour 6.83 | 180° | 17000 m |
| m07 雾里 | 2078.04.06 / 1810L | hour 18.17 | 165° | 450 m |
| m08 燧石 | 2078.04.10 / 0930L | hour 9.5 | 195° | 3500 m |
| m09 石堆 | 2078.04.13 / 1420L | hour 14.33 | 135° | 3000 m |
| m10 登陆窗口 | 2078.04.16 / 0840L | hour 8.67 | 185° | 4500 m |
| m11 舷对舷 | 2078.04.19 / 1650L | hour 16.83 | 170° | 4000 m |
| m12 空盲 | 2078.04.21 / 1310L | hour 13.17 | 205° | 4000 m |
| m13 报价 | 2078.04.24 / 1000L | hour 10.0 | 160° | 4000 m |
| m14 指挥所 | 2078.04.27 / 0720L | hour 7.33 | 190° | 4000 m |
| m15 休战线 | 2078.04.30 / 0600L | hour 6.0 | 180° | 4000 m |
| sk1 第四周 | 无 L 时刻 | 不写（缺省外观） | 180° | — |

引擎不做夜战，所以 date 不写夜里的时刻。太阳高度与相对机头角度没有重算（旧表对应已删除的旧关卡）；要看某关的取景就读它的 `time` / `sun` 与 `axis`。

`js/ui/screens/brief.js` 的 `drawMap(m)` 先把每个标记旋到 东 / 北：

```js
E = x·cosθ + z·sinθ;  N = −x·sinθ + z·cosθ;   // θ = axis
```

再按全部标记的包围盒自动取景（横纵同一比例），北朝上，左下角画 10 km 比例尺。

- `type` 决定颜色与形状：`start` 绿色箭头（玩家进入点，`dir` = 世界航向，默认 0 即 +z）、`base` 绿、`enemy` 红三角、`relay` 橙、`sam` 橙、`site` 青，未识别类型灰 `#8fa3b2`。
- 标记坐标必须与 `spawn` 里的生成坐标一致——改生成位置时同步改 `map`。
- 简报图上**不画陆地**：整个战役都在纯海域，画岛等于承诺一片不存在的地形。

---

## 5. 各关的设计意图（16 关）

分水岭行动（`m01`–`m15`，v3.9 从零重写）的**逐关设计表**在 [MISSION-REVISION.md](../world/MISSION-REVISION.md)，剧情圈在 [CAMPAIGN.md](../world/CAMPAIGN.md)，这里只记**代码里实际成立**的骨架与失败条件。

### 5.1 分水岭行动（m01–m15）

每关的共同骨架（以代码为准）：

- **阶段**：用 `Phase` 切阶段（`breach` → `relays` → `defend` → `finish` 之类），HUD 目标行随阶段换；**援军**用 `Wave.plan` 登记，条件到了才放，从战区边界外飞入，`win()` 用 `Wave.cleared` 兜底；每关自己的状态收在 `w.<关id>`。
- **友军**：每关用 `spawnAlliedSquad` 放 1–2 个友军小队（呼号→机型见 `FRIEND_SQUADS`）、`spawnWingman` 放玩家僚机、`spawnAewc` 放友方鹈鹕 SEXTANT；说话人取单位自己的呼号。
- **整备**：每关至少一次补给窗口（见 §3.1）。
- **低空突防**：`m02 m05 m07 m09 m13 m14 m15` 在 `tick()` 里调 `Mission.radarTick`，贴海面时敌方雷达看不远。
- **失败**：玩家阵亡 / 越界 / 超时之外，每关 1–3 条剧情失败，用 `Mission.fail(w, '<关>.<键>')`，文字在 `text/fail/<关>.json`。
- **成功**：`return Mission.win(w, '<关>.<键>')`，友军欢呼写 `w.winCheers`，残敌撤退写 `outro`，文字在 `text/win/<关>.json`（见文末「成功收尾」）。

| 关 | 起点（高度） | 核心机制 | 剧情失败（`Mission.fail` 键） |
|---|---|---|---|
| m01 第一滴雨 | 4000 m | 先识别后开火：对方无应答或开火后才允许开火；第一枪由下游打向群岛国巡逻艇 | `boatSunk` 巡逻艇被击沉 |
| m02 铁砧之下 | 500 m（云下） | 低空突破高原中继 / 防空浮台 / 雷达浮台，守住前进基地「防波堤」；波次 A 从南、B 从西 | `baseLost` 防波堤被毁 |
| m03 线 | 18 500 m | 极高空；干扰机压低任务内"相位锁定"读数，保护管理局勤务机 `datum` | `phaseLost` 相位降到下限 / `datumLost` 水准号被击落 |
| m04 过路的船 | 3000 m | 打破封锁，三条中立船一艘都不能沉 | `shipSunk` |
| m05 静默的航标 | 2500 m | 保护布缆船「准绳」与测量船「标杆」完成重测，清除警戒平台与防空浮台 | `shipSunk` 管理局的船被击沉 |
| m06 第二梯队 | 17 000 m | 高空拦截下游高空梯队 | `escortLost` 友军高空机组折损过半 |
| m07 雾里 | 450 m（云下） | 拦截登陆舰补给船队、摧毁补给库浮台，低云里躲防空 | `stationLost` 浅滩站失守 |
| m08 燧石 | 3500 m | 保卫上游舰队，敌机真的来炸船 | `carrierLost` / `supplyLost` / `shipLost` |
| m09 石堆 | 3000 m | 压制闸口重炮平台与芦苇，**不得击毁中立的石堆** | `cairnLost` / `baseLost` |
| m10 登陆窗口 | 4500 m，`timeLimit` 840 s | 时限内击沉登陆舰船团；超时由主循环判负 | `fleetLost` 舰队主力沉没 |
| m11 舷对舷 | 4000 m | 舰队对决，12 分钟内击沉房角石级武库舰（内部倒计时 + 齐射） | `salvo` 武库舰齐射 / `flagshipLost` |
| m12 空盲 | 4000 m | 找出并摧毁三个方向的磁石干扰源；预警机离线一段时间 | `baseLost` 前进基地被毁 |
| m13 报价 | 4000 m | 护送蝠鲼降落到控制平台，冬港编队在 12 km 外伴飞、不主动攻击 | `mantaLost` 蝠鲼被击落 |
| m14 指挥所 | 4000 m | 斩指挥链：指挥中枢 + 补给库 + 旗舰 + 预警机 | `flagshipLost` 友军旗舰沉没 |
| m15 休战线 | 4000 m | 守住控制平台与管理局船只直到休战倒计时归零（14 分钟，归零是胜利）；任何一方越线者都要拦下 | `assetLost` 管理局资产被毁 / `firstShot` 我方先越线开火 |

（起点高度读自各关 `altStart`；核心机制取自设计表与关卡文件头注释，细节如敌方编成请直接读 `spawn()`。）

**sk1 第四周**：随机遭遇，属于另一场战役，**未改动**。六个批次，每次进入时机型 / 技能 / 高度 / 进场方位重掷（`M3.pick` + `M3.rnd`；各批数量固定 2/2/3/4/5/6 架），**只出战机**；开场 3 s 后放第一批，之后每批全灭并过 6 s 冷却才放下一批，从 16 km 外朝原点进场。随机只发生在 `spawn()` 里一次，`tick()` 只读 `w.skQueue` —— 逐帧掷骰会让目标数抖动，也会让冒烟测试不可复现。

---

## 6. `spawn` / `tick` / `win` / `lose` 的约定

```
startMission(idx)
  world = newWorld();  player = makeAircraft(...);  world.actors.push(player)
  mission.spawn(world)              ← 在这里摆战场；player 已经在 actors 里
  world.time = 0，之后每帧：
      ...
      mission.tick(world, dt)
      compact()
      if (mission.lose(world)) finish(false)
      if (mission.win(world))  beginWin()      ← 不直接结算：先停 8–30 s（成功收尾，见文末）
```

四条硬约定：

1. **`spawn()` 只调一次。** 它的职责是摆放初始兵力（含改写玩家 `pos` / `fwd` / `speed` / `throttle`），不是"初始化状态"——需要每帧维护的东西一律放 `tick()`。
   **随机内容也必须在 `spawn()` 里做完**（`sk1` 的六个批次就是这么来的），`tick()` 只读结果。
2. **`tick()` 不返回值。** 它只写 `w`：更新 `objectiveSub`、置 `flags`、播台词、动态 `spawnEnemy`。
3. **`win()` / `lose()` 每帧都调，且 `lose` 先判。** 两边同时满足时以失败收场。必须返回布尔值——`preflight()` 会检查它们是函数，但不会检查返回值。
   **时限不需要写在 `lose()` 里**：主循环在 `mission.lose()` 之前先判 `world.timeLimit > 0 && world.timeLeft <= 0`（原因键 `fail.timeUp`）。
   **`lose()` 为真时要说明原因**：玩家阵亡不用管（死因由 `Ent.kill` 记在 `player.deathCause`）；关卡自己的失败条件用 `return Mission.fail(w, '关.键')`（`js/missions/_lib.js`，写 `w.fail = { key, params }` 并返回 true），并在 `locales/zh-CN/text/fail/<关>.json` 里写 `fail.<关>.<键>` 的 `reason`（结算页大字）、`sub`（详情）、`who`（说话人）、`radio`（失败无线电，字符串数组）。smoke 会校验每个 `Mission.fail` 用到的键文本齐全。**成功也要说明原因**：`win()` 为真前调 `Mission.win(w, '<关>.<键>')`（文本 `text/win/<关>.json`，缺省 `win.default`），见文末。
4. **成功收尾与结算后主循环不再判 `win/lose`**：`win()` 达成后进入成功收尾（`$.failing.win`，`tick()` 仍每帧跑、残敌可以撤退，但胜负链略过）；`finish()` 之后 `state` 变成 `debrief`，`tick/win/lose` 全停，看门狗、状态推进也停了，不用怕"结算时的静止"被误判。

`flags` 的用法是"一次性触发"模式，全项目统一；分水岭行动各关一般用 `Phase.once(w, '<独一无二的键>', 条件, 函数)` 包一层（内部就是 `w.flags[key]`）：

```js
Phase.once(w, 'm02RadarDown', radars === 0, function () { say(w, SEXT, T('missions.m02.r.radarDown'), 'cmd', 1.0); });
```

`flags` 不分区、不清理，**加新键时必须用独一无二的名字**（一律以关 id 打头，如 `m02Brief`；引擎自己也在用 `flags.allyDown` / `flags.timeUp`）。各关还把自己的计数器 / 引用放在 `w.<关id>`（`w.m02.spotted`、`w.m02.baseMark` 之类），不放 `flags`。

---

## 7. 一次任务的完整触发链（以 m02 铁砧之下为例）

```
spawn()
 ├ spawnCellField（2 组）；玩家 (0,500,-29000) + 2 架僚机；防波堤（team 0，hp1800，ref 'breakwater' = 整备点）→ S.bw；友方鹈鹕预警机
 ├ 2 个友军小队（CAPELLA / RIGEL，低空从防波堤方向进场）
 ├ 3 座高原中继（model relay，y450，带武装）、2 座雷达浮台（radar）、2 座防空浮台（sam，dl9）、2 座芦苇（team 1）
 ├ 4 架砂岩攻击编队在南边 loiter 巡逻（S.patrol），玩家靠近 / 拆掉第一座中继 / 420 s 后放开
 └ Wave.plan：A（从南，4 架砂岩，2 架带 strike 航线打防波堤）、B（从西，磁石 + 2 架片岩）；Phase.set('breach')

每帧 tick()
 ├ Wave.tick；Mission.radarTick（雷达 70 km / SAM 30 km / 中继 42 km / 芦苇 28 km × 离海面高度系数）→ w.detected
 ├ 统计 relay / radar / sam / 防波堤血量 → objectiveSub
 ├ 阶段：breach → relays（雷达全灭或中继 <3）；波次 A 放出时 → defend；波次 B 放出时 → finish
 ├ Phase.once 台词：简报、被发现、雷达全灭、中继 ≤2 / ≤1；爬到离海面 1100 m 以上连续 6 s 提醒"云下"
 └ 防波堤血量 <70% / <40% 播告警

防空浮台开火（`js/engine/game/combat.js` updateTargets）
 └ 前置：w.detected（或贴脸 5.2 km 目视）→ 发射 dl9 追踪玩家

胜负
 ├ lose: 玩家阵亡 || 防波堤被毁（Mission.fail 'm02.baseLost'）
 ├ win:  relay / radar / sam 全灭 && Wave.cleared && team 1 空中单位清零 && 防波堤存活
 │       → 写 w.winCheers，return Mission.win(w, 'm02.clear')
 └ beginWin → outro（team 1 残敌 ai.retreating）→ 停留 8–30 s → finish(true)
```

---

## 8. 易踩的坑与设计取舍

1. **`altStart` / `speedStart` 会被 `spawn()` 覆盖。** 各关的 `spawn()` 都重写了 `p.pos` / `p.speed`。改初始状态时**以 `spawn()` 为准**，`altStart` 只是 `makeAircraft` 的入参。

2. **`makeTarget` 的 `team` 默认是 1（敌方）。** 友方设施必须显式写 `team: 0`，否则 `cycleTarget()` 会把自家基地纳入锁定循环——而且因为它距离最近、`value` 最小，按下 F 先锁上的就是自己人。前进基地（防波堤、航母之类）都因此显式写了 `team: 0`。

3. **中立调节单元用 `team: 2`，不是 `team: 1`。** `cycleTarget` 只收集 `team === 1` 的目标物，所以玩家锁不到单元；但 `scanShot` 只跳过同阵营，所以双方子弹都能打坏它。误伤扣分在 `js/engine/game/combat.js` 的 `hitTarget` 里按 `friendlyAsset && source.isPlayer` 累加一次 `friendlyLoss`——注意它不看 `team`；AI 流弹打掉的不扣分，SEXTANT 那句"你打爆了一个调节单元"也只在玩家打的时候说。

4. **没有交战规则锁定。** 旧版 m3 的 `roeBlocked` / `roeActive` / `launch()` 拦截已整个删掉，`tools/test/smoke.js` 断言不留残余。单元附近"谨慎使用重型武器"只是文字，约束靠误伤扣分。别再加回按空域锁武器的分支。

5. **`w.detected` 是任务自己写的，且有一帧延迟。** 它由关卡 `tick()` 赋值（现在多半是 `Mission.radarTick`），而 `updateTargets()` 在主循环里跑在 `mission.tick()` **之前**——所以开火判定用的是上一帧的 `detected`。没有地面防空的关（如 m01）不写它，保持 `false`。

6. **`escort` 标签（`spawnEnemy` 的 `o.escort` → `a.ai.escort`）目前没有任何关卡写它，也没有代码读它**（早先 m1 用它把护航排除在目标计数外）。要排除护航，在关卡自己的计数里写条件。

7. **飞完航线的单位会"自灭"。** `AI.updateRoute` 在最后一段飞完后直接 `a.alive = false`，而击落统计是 `team === 1 && !alive` 计数——以前逃生成功的轰炸机也会被算成"击落"；现在 `updateRoute` 离场时会标 `a.escaped`，`killCredit()` 不给它记功。`route.loiter`（预警机）与 `route.wps`（MERLI）两种航线永不退场。

8. **`ace`（冬港）只换了 `phys`，没换 `ac`。** `spawnWinterport` 以 `basalt`（GAL-31）创建，之后覆写 `phys`（`hp 165`、"人比飞机快"）；`a.ac` 仍然指向玄武岩条目，所以 `ctrlFloor` / `ctrlFull` 来自它。改冬港气动时记得 `ctrlFactor` 读的是 `a.ac`。

9. **关卡里"写了没人读"的字段**：`t.vital`（m13 / m15 给中继平台置 `true`，没有代码读）、`w.baseHpFull`。胜利条件按各关自己的计数，别指望 `vital`。
   （`timeLimit` **不再是**这类字段 —— 它现在由主循环倒计时并统一判负，见 [game.md](game.md#newworld)。）

10. **生成器函数是全局的，没有命名空间。** `spawnEnemy` / `spawnWingman` / `spawnTarget` / `spawnAewc` / `spawnShip` / `spawnPlatform` / `bombTheBase` 都是 `js/missions/_lib.js` 里的全局函数，脚本顺序里 `_lib.js` 排在各关文件之前、`js/missions/` 整体排在 `js/engine/game/` 之前（权威：`tools/build/gen-index.js`）。加新生成器时注意别与其它模块重名。

11. **`w.cells` 与 `w.targets` 是同一批对象的两个视图。** `spawnTarget` 只推 `w.targets`，`spawnCellField` 再把单元推进 `w.cells`。别在关卡里手写单元循环。遍历"所有可摧毁物"用 `targets`，遍历"调节单元阵列"用 `cells`，`win()` 用的是 `targets`。

12. **我方设施必须显式 `team: 0`。** `AI` 的 `nearestSurfaceTarget` 判据是 `t.team === a.team || t.team > 1` —— 漏写会让**下游带对地弹的飞机把友方设施当目标打**。前进基地、友军舰队、被保护的管理局勤务机（`m03` 的 `datum`）都靠这一条；`team: 2` 的是不卷入交战的中立单位，不在此列。

13. **舰船的 `ttype` 用 `'ground'`，不要新造 `'ship'`。** 渲染（`js/ui/frame.js`）按 `MODELS[t.model]` 查表，`ttype` 只影响 HUD 文案（`'air'` → 浮空平台，其余 → 地面设施）与受损下沉分支。舰船不下沉，所以不能写 `'air'`。

14. **对地攻击要安排在低一些的高度。** 从 5 km 平飞打 6 km 外的海面目标，`vgt` 会在离目标还有几百米的地方到期（动力段撑不住）。3 km 上下进入才打得中 —— 现有关卡的反舰 `strike` 段高度多在 2.6–3.6 km（`rangeK` 0.8–0.85，进 `Ent.aiReach` 才放弹）。详见 [loadout.md](loadout.md#npc-的挂载)。

15. **随机波次不要在 `tick()` 里掷骰。** `sk1` 的六个批次在 `spawn()` 里一次性生成（`M3.pick` + `M3.rnd`），`tick()` 只读 `w.skQueue`。逐帧掷骰会让目标数抖动，也会让冒烟测试失去可复现性。

---

## 9. 加一关需要提供什么

1. 在 `js/missions/` 下新建 `<id>.js`，写 `Registry.mission({ order, id, … })`，字段照抄现有任何一关（见 §3 完整清单）。`order` 决定它在 `MISSIONS` 里的全局下标（追加在末尾就取比现有最大的 `order` 更大的数）；再把文件加进脚本顺序（`tools/build/gen-index.js` 会按目录收集，改完重新生成页面）。
2. 必须提供：`id` `no` `name` `en` `loc` `date` `altStart` `speedStart` `prose` `objectives` `threats` `intel` `map` `spawn()` `tick()` `win()` `lose()`。
3. 在 `js/data/voices.js` 的 `VOICES` 里加**同名 `id`** 的键（分水岭行动各关是空壳 `{}`，台词由关卡脚本 `w.radio.raw` 现播；要用 `Radio.play` 的关才需要写 `start` 等事件，`startMission` 会 `Radio.play(mission.id, 'start')`，缺了静默跳过）。关卡简报与台词文字写进 `locales/zh-CN/text/missions/<id>.json`，代码里用 `T('missions.<id>.…')` 引用；失败 / 成功原因分别写 `text/fail/<id>.json`、`text/win/<id>.json`（`win.<id>.<键>` / `fail.<id>.<键>`）。
4. `map` 里的坐标是**世界米，相对进入点**；`type` 只用 `drawMap` 认得的几种（`base` / `enemy` / `relay` / `sam` / `site`）。
5. **把新关的 `id` 写进 `js/missions/campaigns.js` 里某个战役的 `missions` 数组**（写 id，不写下标；游玩顺序就是数组顺序）。 不写会触发
   `preflight()` 的"没有归属任何战役"——选关界面永远列不到它，
   而这是最容易漏掉、也最难在运行时看出来的一步。
6. `spawn()` 里调一次 `spawnCellField(w, {xs, zs})` 铺调节单元（每一关都有），
   `tools/test/smoke.js` 会查它有没有、数量是否在 9–60 之间。
7. 跑 `node tools/test/smoke.js`：它会自动加载全部脚本、逐关跑 240 帧，检查 NaN、卡死与异常，
   并断言战役覆盖率与"战役内关卡数"。
8. 开机自检（`js/boot/main.js` 的 `preflight()`）会检查：`spawn/tick/win/lose` 都是函数、
   `VOICES[id]` 存在、每关恰好归属一个战役。它**不检查**
   `prose` / `objectives` / `map` 是否存在——漏了会在简报页静默变空。

---

## 10. 参数速查表

| 想改什么 | 在哪 |
|---|---|
| 敌人机型 / 数量 / 位置 | 各关 `spawn()` 里的 `spawnEnemy(w, {...})` |
| 敌人技术水平 | `spawnEnemy` 的 `skill` / `rank` |
| 敌机行为标签 | `spawnEnemy` 的 `behavior`（写进 `a.ai.cmd` 与 `a.behavior`） |
| 护航是否计入目标 | `spawnEnemy` 的 `escort`，以及 `tick()` / `win()` 里的 `a.ai.escort` 判断 |
| 敌机挂什么弹 / 吊舱 | `spawnEnemy` 的 `special` / `pods` |
| 那些弹画在哪几类挂点上 | `js/data/weapons/**` 的 `npcFits` + `Ent.mountPlan()` |
| 僚机队形与数量 | `spawnWingman(w, idx, slotX, slotY, slotZ)` |
| 目标物血量 / 半径 / 漂移 | `spawnTarget` 的 `hp` / `radius` / `drift` |
| 防空阵地武器与节奏 | `spawnTarget` 的 `weapon` / `fireCd`，开火逻辑在 `js/engine/game/combat.js` 的 `updateTargets()` |
| 必须保护的东西 | `w.baseTarget` / `w.guarded` 与 `lose()`（`Mission.fail`） |
| 雷达探测距离 / 低空突防 | 各关 `tick()` 里 `Mission.radarTick(w, { emitters, lowAlt, lowK, fullAlt })`，与 `w.dangerAltitude` |
| 援军何时从哪边来 | 各关 `spawn()` 里的 `Wave.plan([{ key, when, spec: { from, … }, onRelease }])` |
| 阶段切换 / 一次性触发 | `Phase.set / is / since / once` |
| 成功原因与欢呼 | `Mission.win(w, key)`、`w.winCheers`、`text/win/<关>.json`、`mission.outro` |
| 调节单元的编组位置 / 数量 | 各关 `spawn()` 里 `spawnCellField` 的 `xs` / `zs` |
| 单元间距 / 高度 / 数值 | `js/missions/_lib.js` 的 `CELL_SPACING` 与 `spawnCellField` |
| 误伤扣分金额 | `js/engine/game/finish.js` 的 `finish()`：`friendlyLoss * 2500`（另加 `friendlyLosses()` 的保护目标损失 `loss.penalty`） |
| 简报地图比例 / 位置 | `js/ui/screens/brief.js` 的 `drawMap()`（按全部标记的包围盒自动取景） |
| 下游呼号池 | `js/data/callsigns/air.js` 的 `CS_DOWNSTREAM` + `downstreamCallsign()` |
| 每句台词的停顿 | `VOICES` 里每条 `{ ... gap }` |
| 战役分组 / 展示文案 | `js/missions/campaigns.js` 的 `Registry.campaign`（文字在 `locales/zh-CN/text/campaigns/`） |
| 战役内关卡序号（简报页 01/02/03） | `js/ui/screens/brief.js` 的 `buildMissionList()`，按战役内位置重编，**不看 `m.no`** |

---

## 11. 与其它模块的依赖

| 依赖 | 用途 |
|---|---|
| `Ent`（`js/engine/entities/`） | `makeAircraft` / `makeTarget` / `spawnParticle` / `damage` / `killGround` |
| `AI`（`js/engine/ai/`） | `AI.attach` 挂控制状态；`a.route` 让单位走航线而非空战 |
| `Route` | `Route.plan(legs, {jam})` 造分段航线（goto / strike / call / loiter / egress），见 [ai.md](ai.md#航线型单位轰炸机) |
| `M3` | 向量运算（`V` / `rnd` / `dist` / `clone`） |
| `CALLSIGN` | 玩家与僚机的固定呼号 |
| `VOICES`（`js/data/voices.js`）/ `Radio`（`js/ui/radio.js`） | 台词表与播放（`w.radio.play` / `w.radio.raw`） |
| `world`（`js/engine/game/world.js`） | 任务脚本唯一的写入目标；字段契约见 §3 |
| `js/engine/game/`、`js/ui/screens/brief.js` | 决定 `spawn/tick/win/lose` 的调用时机、简报渲染、结算计分 |


## 批次 5a 新增（未发版）

- **`mission.retreat`**：`'off'`（缺省）/ `'on'`。`on` 时 AI 会按位格概率撤离：本队有整备点就去整备并回来，否则飞出战区边界后被移除（`retreated / leftBy='retreat' / escaped`，不计击杀）。`win()` 数 `team===1 && alive` 的关卡开启前要留意撤离的敌机会让胜利条件提前满足。16 个任务目前都没开。
- **`mission.ambient`**（批次 5f）：`[{ type: 'distress' | 'reinforce' | 'straggler' | 'distant', p, cooldown, max, team, n, ac, rank, side }]`，战场环境事件，缺省没有；见 [ai.md](ai.md) 与 `js/engine/ambient.js`。
- **`spawnEnemy` 新选项**：`temperament`（aggressive / cautious / sniper / loyal / steady；缺省由 `spawnEnemy` 随机保底抽一个，`steady` = 中性、关掉随机；前三种有无线电性格台词；规则见 ai.md「性格」）、`ward`（被护卫者，护航）、`fm`（`{ mode, lead, idx }` 巡航队形）、`jam`（v3.6.2，`{ wid?, skill?, trigK?, dur?, fadeTo?, rekey?, msg? }`，自由飞行的干扰机：要同时写 `ward` 与 `special` 吊舱，`behavior` 缺省 `recon`；目前没有关卡使用）。
- **`spawnAlly(w, o)`**（`_lib.js`）：`o` 同 `spawnEnemy`，team 固定 0、`role: 'ally'`，可写 `leader`；关卡不直接调它，由 `spawnAlliedSquad` 与 `spawnWave`（`team: 0`）间接使用。

## 成功收尾与关卡流程辅助（批次 8）

长关（10–15 分钟、三四个阶段、两三波援军）的 `tick()` 仍是手写的，这里只提供几件小工具，**不是调度器**。实测与断言见 `tools/test/probes/probe-flow.js`。

| 名称 | 作用 |
|---|---|
| `compassDir(w, from)` | 罗盘方向（`'N'`…`'NW'` 或真方位角）→ 世界方向向量；按本关 `axis` 换算（`E = x·cosθ + z·sinθ`，`N = −x·sinθ + z·cosθ`） |
| `spawnWave(w, { from, n \| units, out, along, spacing, alt, speed, team, squad \| callsigns, … })` | **援军从战区边界外朝内飞入**：在边界外 `out`（缺省 5 km）处按 `from` 方向刷一排，朝内；其余参数原样传给 `spawnEnemy`（`team: 0` 走 `spawnAlly`）。实测：普通追击 AI 在边界外 5 km 刷出，约 17.6 s 进入边界并留在里面。路线型单位给 `units[i].route`，自己带航线 |
| `Wave.plan(w, [{ key, when, spec, onRelease }])` / `Wave.tick(w)` | 波次计划：条件到了才放、每波只放一次 |
| `Wave.pending / alive / cleared(w)` | `cleared` = 所有波次都已放出且全部倒下。**`win()` 要用它**，否则"一波打光、下一波还没放"的空档会被误判通关 |
| `Phase.set / is / since / once` | `w.phase` / `w.phaseT` 两个字段 + 一次性触发（`w.flags[key]`） |
| `spawnAlliedSquad(w, { word, x, y, z, … })` | 友军小队：长机 `WORD-1`（机型取自 `FRIEND_SQUADS[word]`，固定）+ 两架折翼 KA-7 `WORD-2 / WORD-3` |
| `Mission.win(w, key, params)` | 成功原因（成功收尾里"指挥官解释战况"）：写 `w.win` 并返回 true，文本在 `locales/zh-CN/text/win/<关>.json`（键 `win.<关>.<键>.reason / sub / who / radio[]`，通用的 `win.default` / `win.objective` 在 `text/win.json`），缺省用 `win.default`；友军欢呼写在 `VOICES.<关>.win`，先于指挥官的话播 |
| `Mission.radarTick(w, { emitters })` | **低空突防让雷达瞎掉**（关卡脚本辅助，不是引擎机制）：每帧调一次；按活着的雷达体与玩家的距离、离海面高度算 `w.detected` 与 `t.lit`。探测距离 = `range × k`，`k` 在 ≤ 100 m 取 0.2，到 ≥ 1500 m 取 1，之间按平方根过渡。引擎里读 `w.detected` 的地方（`combat.js` / `turret.js` / HUD）不用动 |
| `mission.outro(w)`（可选） | 成功收尾开始时调用一次：让残余敌机撤退（`egress` 路线）之类 |

**成功收尾**（`js/engine/game/finish.js` 的 `beginWin`）：`win()` 达成后不立刻结算，复用失败用的 `$.failing`（加 `win:true`）停留 8–30 s（按台词真实播放时间估算）：输入冻结、玩家无敌、战绩快照，友军欢呼（`w.winCheers`，再接 `VOICES.<关>.win`）、指挥官解释当前情况（`win.<key>.radio`），再进结算页；点"继续"或 Esc / H 可跳过。结算引言读 `missions.<关>.quote`。流程细节见 [game.md](game.md#成功收尾beginwin批次-8)。

**`FRIEND_SQUADS`**（`js/data/callsigns/upstream-air.js`）：友军呼号词 → `{ side, model, special, ceil }`，**每个呼号永远是同一个机型**（ALTAIR 军舰鸟、VEGA 旗鱼、DENEB 信天翁、CAPELLA 海燕、RIGEL 鲣鸟、ARCTURUS 贼鸥、ANTARES 军舰鸟）；`spawnAlliedSquad` 只收呼号词，写不出"某呼号换了机型"。鲣鸟升限只有 12 km，不能出现在 17 km 以上的关里（`ceil`）。战斗 UI 里友军呼号由 `uiCallsign()`（`js/data/callsigns/air.js`）转成「中文 ENGLISH」显示（如「长庚 VESPER-2」），`label` 本身仍是纯英文。
