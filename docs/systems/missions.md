# 任务与战场生成

代码：`js/missions/**`（共享生成器 `_lib.js` + 每关一个文件 + `campaigns.js` + `zz-seal.js`）· `js/engine/game/`（`world` 对象 `newWorld`、`startMission`、结算 `finish`）· `js/ui/screens/brief.js`（简报 `buildBrief` / 地图 `drawMap`）· `js/data/voices.js`（`VOICES` 台词表）· `js/data/callsigns/`（`downstreamCallsign`）· 关卡简报与台词文字在 `locales/zh-CN/text/missions/<id>.json`

## 0. 文件组织（v3.0.0 起）

原来的单文件 `js/missions.js`（`MISSIONS.push(...)` + 一堆全局生成器）已拆成：

| 文件 | 内容 |
|---|---|
| `js/missions/_lib.js` | 共享生成器（全局函数）：`spawnEnemy` / `spawnWingman` / `spawnDrone` / `spawnTanker` / `spawnAewc` / `spawnWinterport` / `spawnTarget` / `spawnCellField` / `spawnShip` / `spawnPlatform` / `bombTheBase` / `jammerRoute`，以及 `batchCallsigns`（sk1 批次呼号）、`SK_FITS`（sk1 机型→弹种）、`M11_FLAG_MARKS`（m11 旗舰受损播报档位）、`CELL_SPACING` |
| `js/missions/<id>.js` | **每关一个文件**：`Registry.mission({ order, id, no, name, … spawn / tick / win / lose })`。现有 13 个：`m1 m2 m3 m4 m5 m6 m7 m8 m10 m12 sk1 m9 m11`（按这个 `order` 先后） |
| `js/missions/campaigns.js` | `Registry.campaign({ order, id, …, missions: ['m1', …] })`，战役**按关卡 id 引用** |
| `js/missions/zz-seal.js` | `Registry.sealMissions()`（生成全局 `MISSIONS` / `CAMPAIGNS`，把战役里的 id 换成 `MISSIONS` 的全局下标）+ `getMission(idx)` |
| `js/missions/_schema.js` | 关卡字段 / 方位约定（`axis`）的文件头说明 |

`MISSIONS` 的全局下标 = 注册 `order` 的先后：`m1…m8` 是 0–7，`m10`=8、`m12`=9、`sk1`=10、`m9`=11、`m11`=12
（"id / OPERATION 编号按游玩顺序，下标按追加先后"的历史见 §5.1 末尾的说明）。关卡里所有玩家可见文字写 `T('missions.<id>.…')`，中文在 `locales/zh-CN/text/missions/<id>.json`（见 [text.md](text.md)）；脚本顺序的权威是 `tools/build/gen-index.js`（见 [pages.md](pages.md)、[modules.md](modules.md)）。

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
| `MISSIONS` | `Array<mission>` | 13 关，下标即全局关卡编号（`missionIdx`），顺序 = 注册 `order` |
| `getMission` | `getMission(idx) → mission` | 取任务，越界用 `M3.clamp` 夹回合法下标（在 `zz-seal.js`） |
| `CAMPAIGNS` | `Array<campaign>` | **战役分组**，见 §2.4。战役选择屏（`js/ui/screens/`）读它 |

### 2.2 生成器（**都是全局函数，不在任何命名空间里；定义在 `js/missions/_lib.js`，排在各关文件之前**）

| 函数 | 签名 | 语义 |
|---|---|---|
| `spawnEnemy` | `spawnEnemy(w, o) → a` | 造一架敌机并推入 `w.actors`。`o` 字段见下表 |
| `spawnWingman` | `spawnWingman(w, idx, slotX, slotY, slotZ) → a` | 造僚机（机型写死 `folded_wing`，队形相对长机），登记 `w.wings[idx]` |
| `spawnDrone` | `spawnDrone(w, leader, o) → a \| null` | 以任意长机（飞机或舰船）为 `ai.leader` 的无人机，team 跟长机，**不**写 `w.wings`；`o.type` 机型（如下游 `gravel`）、`dx/dy/dz` 槽位、`cmd`、`skill`、`loadout`、**`leash`**（AI 长机的无人机自选目标的范围，米，0 = 缺省 `AI.LEASH_R`；玩家长机的僚机不读）、**`deck` / `runway`**（从带 `runways` 的宿主弹射起飞，同 `spawnEnemy`，无空闲跑道返回 null）；同队存活 ≥ `MAX_DRONES`（24）返回 null |
| `spawnTarget` | `spawnTarget(w, o) → t` | 调 `Ent.makeTarget(o)` 并推入 `w.targets`；`TARGETS[o.model]` 带 `mounts` / `launchers`（目前只有 `relay`）则 `Turret.attach`，`sam` 落到 `t.weapon`（批次 6.6）；**`o.armed === false`** 不挂自卫火力；中立单位（team 2）挂了也不开火 |
| `spawnPlatform` | `spawnPlatform(w, o) → t` | **固定式海上平台**（`o.platform` = `PLATFORMS` 的 id：`shoal` / `breakwater` / `sluice` / `reed` / `cairn` / `beacon`）：和 `spawnShip` 同一条路（`Ent.makeTarget` + 炮位 / 发射器），不走航线、不发水花；被击毁后不移除，改画 `<model>_wreck` 并下沉一截（m9 用它） |
| `spawnCellField` | `spawnCellField(w, {xs, zs}) → [{x,y,z}]` | **调节单元阵列**：`xs × zs` 每个点一个 3×3 编组，推进 `w.targets` 与 `w.cells`，返回各组中心。见下文「调节单元阵列」 |
| `spawnShip` | `spawnShip(w, o) → t` | **水面舰船**：按 `o.model` 查 `SHIPS` 表取 `hp/radius/value/label`（查不到回退 `SHIPS[0]`），直接调 `Ent.makeTarget` 并推入 `w.targets`；`team` 缺省 1、`fireCd` 缺省 `rnd(3,8)`；`o` 可覆盖 `hp/radius/value/label/team/drift/route/weapon/fireCd`；**机库**（`SHIPS[].hangar`，见 [data.md](data.md)）：`hangarCount`（开局机库数量，缺省 `capacity`）、`hangar: false`（关掉自动放飞）、`hangarLeash`（覆盖舰船数据的 `leash`：小 = 防御母舰，大 = 出击）；放飞与回收由 `tickHangar` 每帧驱动 |
| `spawnTanker` | `spawnTanker(w, o) → a` | **空中整备机**（批次 6.5，缺省机型 `puffin`）：`spawnEnemy`（`behavior: 'recon'`、`special: null`、team 缺省 0）+ `a.tanker` / `a.bigTarget` + 在 `o.a` ↔ `o.b` 两点间慢速来回盘旋的 `route: {loiter:true, wp, exit, arrive: 1500}`，登记 `w.refs[o.ref \|\| 'puffin']`，关卡用 `mission.resupply: [{ ref: 'puffin', r, hold, swap }]` 引用，它本身就是移动整备点；`o.a`、`o.b` 相距 3 ~ 6 km 为宜 |
| `tickHangar` | `tickHangar(t, w, dt)` | 无人机航母机库（不由关卡直接调，`updateTargets` 对带 `t.hangar` 的舰船每帧调用）：每 `launchCd` 秒一波 `waveSize` 架、波内每 `stagger` 秒从空闲跑道放一架（`spawnDrone` + `deck`）；弹药池打空或血量 < 35% 的无人机改 `recall` 飞回舰尾槽位（舰后 240 m），进入 `dockR`（缺省 400 m）且低于 `recoverAlt` 后收回（`alive = false` + `escaped = true`，不计击毁 / 友军损失，机库 +1，再放飞是全新生成）；舰船被击毁不进这里；`t.hangar.hold = true` 暂停放飞 |
| `spawnAewc` | `spawnAewc(w, o) → a` | **空中预警机**：`spawnEnemy` + `a.aewc = true` + `route: {loiter:true, wp, exit}`。行为在 `js/engine/game/lock.js` 的 `updateAewc()` 里。己方预警机应摆在战区后沿（m1 / sk1 的 z 贴近边界），`spawnEnemy` 会把出生点落在它 25 km 内的敌方单位推到圈外 |
| `bombTheBase` | `bombTheBase(bomber, w)` | 轰炸机抵达投弹点的动作：48 个爆炸粒子 + 对 `w.baseTarget` 造成 340 伤害 |

> **水面舰船一律走 `spawnShip`。** `js/data/ships/` 里注册的 `SHIPS` 表（16 艘，见
> [SETTING.md 8.0.1](../world/SETTING.md)）提供 `model` / `hp` / `radius` /
> `value` / `label`，任务里只写"哪条船、在哪、由谁指挥"（各关文件里共约 28 处调用）。
> 简报与台词里的舰船称呼必须取自 `SHIPS[].hull`（「虎鲸级」这类级名，不写字母数字编号）——
> v1.4.1 把 `m4.js` / `m10.js` 里编造的 `CON-*` 编号全部改了回来。
> 舰船用 `ttype: 'ground'`、`ground: true`（**不要**新造 `ttype:'ship'`：
> 渲染按 `MODELS[t.model]` 查表，`ttype` 只影响 HUD 文案与受损下沉分支）。
>
> **船会动，浮台不会。** `drift` 是随气流往复（浮空平台用），让一条船真的航行
> 要给它 `route`：`{ wp: [{x,z}…], speed, loop, arrive, onArrive, despawn }`，
> 有 `route` 时优先于 `drift`。`speed` 是**米/秒**，而 `SHIPS[].speed` 是节
> （`spawnShip` 不替你换算，需要按表取值时自己 ×0.514）。现有关卡多用
> `loop: true` 的两点往返巡航（8–20 m/s），m10 的登陆舰用 `loop: false` 一路往北开。实现见 [entities.md](entities.md#35-目标物-tkind-target)。

`spawnEnemy` 的 `o` 字段：`ac`（AIRCRAFT id，缺省 `'schist'`）/ `x y z` / `fwd`（缺省 −z）/ `speed`（缺省 300）/ `special`（**只在没写时**缺省 `'dl6'`；显式 `null` = 不带弹，预警机 / 轰炸机 / 运输用的 GAL-31 都这么传）/ **`loadout`**（逐组挂载，见下一节）/ **`rank`**（`rookie / pawn / elite / ace`；缺省取机型 `ac.rank`，再缺省按 `skill` 映射；`skill` 缺省取位格缺省值，没写 rank 也没写 skill 时 0.55）/ `skill`（缺省 0.55）/ `behavior`（缺省 `'pursue'`，同时写进 `a.ai.cmd`）/ `callsign` / `escort`（真值则 `a.ai.escort = true`）/ `wave` / **`team`**（缺省 1 / 敌方；**我方支援单位传 0**）/ **`pods`**（被动吊舱 id 数组，走 `Ent.passiveEffects()`，见 [loadout.md](loadout.md)）/ **`deck`**（批次 6.1b：带 `runways` 的宿主舰船 / 平台，飞机从其跑道起点弹射起飞，`Ent.deckSlot` 取空闲跑道、`Ent.deckPose` 取位姿、生成后 `Ent.putOnDeck`；没有空闲跑道返回 `null`，调用者下一帧再试；`o.runway` 指定第几条，机制见 `js/engine/entities/deck.js`）/ **`role`**（写进 `AI.attach` 的 role，缺省 `'enemy'`；支援机传 `'support'`）。机型带 `ewField`（黑曜岩）时 `spawnEnemy` 自动把它当作自由干扰场 `jam`（不改接战构型，`behavior` 仍缺省 `pursue`）；支援机的挂载预设写 `loadout: 'support'` 并配 `special: null`。

`special` 与 `pods` 都**同时管机制和外观**：

| 字段 | 机制 | 外观（实体挂载） |
|---|---|---|
| `special` | AI 唯一会发射的那件武器（`a.spAmmo` / `a.spCd`） | 铺满所有挂得住的组（`Ent.mountPlan`） |
| `pods` | `Ent.passiveEffects()` 汇总锁抗 / 装甲 / 干扰弹 | 从最后一组往前占（外侧 / 机腹），把重挂点留给 `special` |

两者是**共存**的：吊舱先占掉它挂得住的组，制式弹再铺满剩下的 ——
"一枚空空弹 + 一个干扰吊舱"就是这么来的（m3 的护航那样）。吊舱占位后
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
| basalt | `cap`（DAR-4 + BIN-9）· `lead`（DAR-4 分挂到 A、D 两对重挂点） |
| schist | `cap`（BIN-6 挂 A、B）· `capMix`（DAR-4 + BIN-6）· `capPod`（只挂 A，吊舱另写 `pods`）· `capLead` · `strikeShip`（BOX-14 + BIN-6）· `strikeLead` |
| sandstone | `escort`（BIN-9 挂 A、B）· `strike`（TUM-7 + BIN-9） |
| tideline | `patrol`（只挂 A） |

- **别只写 `special` 不写 `loadout`**：下游四型的新挂点已开放给敌机，没有 `loadout` 时制式弹会被铺满**所有**挂得住的组（槽数翻倍）。`spawnEnemy` 会为此记一条 `mountIssue`，smoke 会拦。`special: null` 且不写 `loadout`（运输机、预警机、轰炸机）不受影响。
- **同一种弹可以挂在几个组上，不必满载**：弹药池 = 挂点数 × `perPoint`，多挂一对点就多一对的弹、多一对的重量（飞机也会更重）；没写的组就是空着。
- **领队机用 `lead` / `capLead` / `strikeLead`**（池不变、槽数多一倍）：m2 伏击头机、冬港（`spawnWinterport`）、m3 skill 0.70 的 ROK-27、m4 skill 0.68 的 ROK-27、m6 老兵队长、m8 的"榔头"与第二波头机、m10 skill 0.72 的 ROK-27。其余敌机每种弹的池与槽数与开放新挂点之前逐项一致 —— `node tools/test/probes/probe-npc-loadouts.js` 对着基线 `tools/test/baseline/npc-loadouts.json` 守着这条（领队清单在探针的 `LEADS` 里）。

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

- **m1** 放了一架上游 `J-2 鹈鹕`（team 0，`label: 'SEXTANT'`，在后方约 34 km、6000 m 来回盘旋）—— 无线电里
  报了整场战役方位的那个人从此有了实体
- **m3** 放了一架下游 `ROK-2 石英`（team 1），以及一架 `ROK-44 磁石` 干扰机：
  后者走 `jammerRoute`（`_lib.js`；m5、m7 同；现为 `Route.plan([goto, loiter], {jam})`，整条航线随队干扰）：飞到站位点后在两点间盘旋、不退场；玩家一方任何单位
  （飞机或舰船 / 设施）进入干扰半径（12 km）就开机（`js/engine/ai/` 的 `jamAuto`）。
  一波 30 s，强度从 1 线性降到 0.6（`openEcm` 的 `wave` 选项，不走"被对抗掉"曲线），隔 3 s 重开回满。
  m3 的磁石贴着 16 000 m 升限飞（15 800 m），在 18–19 km 主战场下方约 3 km
- **m12** 不放我方鹈鹕，只有敌方石英预警机（team 1），它被打掉时置 `aewDown`，是该关的阶段事件
- **sk1** 同 m1 放一架我方鹈鹕（team 0，`SEXTANT`，z −30 km 处盘旋）

### 各关兵力：敌方一律是下游

**所有 team 1 飞机都是下游机型、挂下游弹**（早先混着上游的 F-9 / D-21 / D-33 / G-6，
挂 GUT-9 / GUT-12 —— 对面不该开着我们的飞机）。上游机型只出现在玩家机库与我方（team 0）。

| 关卡 | 敌方飞机（team 1） | 其他 |
|---|---|---|
| m1 | ROK-27 测绘机 ×5（`dl6`）· VAC-14 护航 ×2（`vbn`）· ROK-27 ×2（`dl6` + `pods: ['vzu']`） | 我方鹈鹕预警机；群岛国 tideline（team 2） |
| m2 | ROK-40 轰炸机 ×2（`special: null`，`onArrive` 结算）· 伏击 6 架（GAL-31 ×4：`dl4` + `vbn`，ROK-27 ×2：`dl6`；地面测控平台全灭后才出现）· 石英预警机 | 防空浮台 `dl9`；下游菊石 / 三叶虫各一条（巡航）；我方驱逐舰虎鲸带 `ss6` |
| m3 | GAL-31 王牌**冬港**（`spawnWinterport`，播撒机剩 ≤4 架时进场）· 护航 GAL-31 ×2（`dl4` + `vbn`）、ROK-27 ×2（一架带 `vzu`，一架 `dl4` + `dl6`）· 播撒机 GAL-31 ×8（`null`）· ROK-44（`vsc`）· 石英 | 群岛国 DJACU 浪花（team 2，`otr`） |
| m4 | ROK-27（`vsr` + `dl6`）×2 · VAC-14（`vgt` + `vbn`） | 下游舰 5 艘（房角石 / 邓氏鱼 / 菊石 ×2 / 三叶虫，房角石与一条菊石静止）+ 雷达浮台 ×2；我方护卫舰海豚带 `ss6`；三条民用船（team 2） |
| m5 | 截击编队 GAL-31 ×1（`dl4` + `vbn`）+ ROK-27 ×2 · ROK-40（`vsr`，沿航线过境后离场）· ROK-44（`vsc`） | **准绳 SKORI**（`team: 2` + `friendlyAsset`，误伤扣分）；MERLI / 标杆（team 2） |
| m6 | GAL-31（`dl4` + `vbn`，标记 `veteran`）×4 · ROK-27（`dl6`，隔一架带 `vzu`）×4 · 石英 | — |
| m7 | ROK-27（`dl6`）×1 · ROK-44（`vsc`） | 邓氏鱼（`dl9`，巡航）；登陆舰海蝎 ×2（无武器，hp 500） |
| m8 | 第一波：VAC-14（`vgt` + `vbn`）×5 · ROK-27（`vsr` + `dl6`）×1 · ROK-40（`vsr`）×2 · 护航 GAL-31 ×2 + VAC-14 ×2 · 石英。第二波（第一波的攻击机 / 轰炸机打光，或开场 150 s 后，先到者）：从东面（x ≈ 26 km）进场的 ROK-40 ×2 + ROK-27（`vsr` + `dl6`）×2，另有 GAL-31 ×2 掩护 | 上游编队（team 0）：座头鲸（`baseTarget`）/ 抹香鲸带 `ss6`，蓝鲸 `weapon: null` |
| m9 | GAL-31（`dl4` + `vbn`）×2 · VAC-14（`vbn`）×2 · 石英；水面：菊石 ×3 + 三叶虫 ×2（team 1，炮击编队） | 我方补给平台 ×3（`spawnPlatform`，team 0：防波堤 ×2 hp 800、浅滩站 hp 650） |
| m10 | ROK-27（`dl6` + `vzu`）· ROK-27（`vsr` + `dl6`）· VAC-14（`vgt` + `vbn`） | 登陆舰海蝎 ×3、护卫舰菊石 ×2（`dl9`）、三叶虫 ×4 |
| m11 | GAL-31（`dl4` + `vbn`）×2 · VAC-14（`vgt` + `vbn`）×2 · 石英；水面：房角石（`ssmK 0.2`）+ 菊石 ×4 + 三叶虫 ×6（team 1） | 我方舰队（team 0）：抹香鲸（旗舰）、虎鲸 ×2、海豚 ×2，全带 `ss6` |
| m12 | 冬港（`spawnWinterport`，同 m3，skill 0.98）· 护航 6 架（左右各 3：GAL-31 ×3 `dl4` + `vbn`、ROK-27 ×3 `dl6` + `vzu`）· 石英 | 指挥舰邓氏鱼 `dl9` |
| sk1 | 机型池 `['schist','schist','basalt','sandstone']`，按 `SK_FITS` 配弹；6 批共 2/2/3/4/5/6 架 | 鹈鹕（team 0）；tideline（team 2） |

`spawnWinterport(w, {x, y, z, skill})`（`_lib.js`）是 m3 与 m12 共用的冬港生成器：GAL-31、`loadout: 'lead'`（`{A:'dl4', D:'dl4', B:'vbn'}`）、
`phys` 覆盖（"人比飞机快"）、`isAce` / `bigTarget`、写入 `w.ace`。

**舰艇的 `weapon` 对 team 0 同样生效**：上游舰带 `ss6`（FAN-6）只打敌机、从不朝玩家开火；
team 2 带了也不开火。选目标规则见 [ai.md](ai.md)「水面 / 地面目标的对空射击」。

### 背景单位（`team: 2`）

v1.4.1 起，几个从未进过关卡的单位作为**环境**放进了战场，一律 `team: 2`：
`cycleTarget` 只收 team 1，所以玩家锁不到；`js/engine/ai/` 的 `nearestSurfaceTarget`
把 `team > 1` 排除，所以 AI 也不认。它们不计入胜负。

| 关卡 | 单位 |
|---|---|
| m1 | 群岛国 `tideline` XAMSI「潮线」（`behavior: 'recon'`）+ 巡逻艇 `daplu`「屿」 |
| m4 | 三条中立国民用船：`cross` 南十字、`icecore` 冰芯（沿航路巡航）、`atoll` 环礁（停泊不动） |
| m5 | 管理局勤务机 `datum` MERLI「水准」（沿单元编组巡视）+ 测量船 `diklo`「标杆」 |

这是"不做中立识别机制"下唯一干净的安排：要么能打、要么不在交战语法里，
没有"能锁但不该打"的中间态。MERLI 只有一个机腹挂载组、而机腹挂不了任何
空空弹，所以任务里显式写 **`special: null`**、不写 `loadout`（与设定"名义上没有武器"一致；
以前是省略 `special`，会拿到缺省的 `'dl6'`，只是挂不上、画不出来）。`behavior: 'recon'`。

MERLI 的活是**巡视检查单元状态**：`route: { wps, wpIdx: 0, wp, alt, arrive: 1500 }`，
`wps` 是 m5 那几个单元编组中心（`spawnCellField` 的返回值）蛇形串起来——先沿左列往北、再沿右列往南——
每个航点比该组基准高度低 1500 m（从下方看，也不会钻进单元里）。
走的是 `AI` `updateRoute` 的 `wps` 分支：飞完一圈从头再来，永不退场，见 [ai.md](ai.md)。

### 调节单元阵列 spawnCellField

**每一关都有调节单元**（含 sk1）：玩家在哪一关都能爬到 18 km，爬上去就该看见它们。
单元的样子和数值只写在 `spawnCellField` 这一处：

- `o.xs × o.zs` 的笛卡尔积是各编组中心（按 30 km 一格摆；一组占 20×20 km，组间留 10 km 空当）
- 每组 3×3，组内间距 `CELL_SPACING = 10000` m，水平再 ±300 m 抖动
- 每组一个基准高度 `rnd(18500, 21000)`，组内每个单元再 ±500 m
- 单元：`ttype: 'air'`、`model: 'cell'`、`hp: 400`、`radius: 34`、`drift: 14`、`team: 2`、`friendlyAsset`
- 推进 `w.targets` 和 `w.cells`；返回 `[{x, y, z}]`（各组中心与基准高度，m5 用它铺 MERLI 的航线）

| 关卡 | m1 | m2 | m3 | m4 | m5 | m6 | m7 | m8 | m10 | m12 | sk1 | m9 | m11 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 编组 | 1 | 2 | 1 | 2 | 4 | 2 | 2 | 2 | 2 | 4 | 4 | 4 | 4 |
| 单元 | 9 | 18 | 9 | 18 | 36 | 18 | 18 | 18 | 18 | 36 | 36 | 36 | 36 |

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

任务脚本用的是 `w.radio`（`newWorld` 里指向 `Radio`）。全局事件 `'start'` 由 `startMission` 播，`'allyDown'` 由 `js/engine/game/` 主循环播。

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
| `missions` | `js/ui/screens/brief.js` 的 `campaignOf` / `campaignProgress` | 源码里写**关卡 id 数组**（`['m1', 'm2', …]`）；`Registry.sealMissions()` 封存时换成 **`MISSIONS` 的全局下标数组**，运行时读到的是下标 |

三条硬约定：

1. **战役按关卡 id 引用，运行时用全局下标，不是局部序号。** 源码里写 `missions: ['m1', …]`，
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
| `id` | `Radio.play`、`VOICES[id]`、战役的 `missions`、`finish()` 的收尾语、`preflight()` | **必须与 `VOICES` 的键同名**；`T('missions.<id>.…')` 的文字键也用它 |
| `no` | 简报、开场 banner、结算副标题 | `'OPERATION 01'` |
| `name` / `en` | 同上 | 中文名（`T('missions.<id>.name')`）/ 英文名 |
| `loc` / `date` | 简报页 | 地点、任务时间 |
| `geo` | 简报页缩略世界图与地区放大图（`js/ui/screens/brief.js` 的 `drawWorld` / `drawRegion`） | `{ lat, lon }`，十字标出任务位置；`loc` 里有度分的关直接换算，没有度分的关（m3 / m6 / sk1）用分水群岛中心 12°N 134°E。字段约定见 `js/missions/_schema.js` |
| `altStart` / `speedStart` | `startMission` | 初始高度/速度，**会被 `spawn()` 覆盖**（见坑 §8.1） |
| `timeLimit` | `startMission`（`js/engine/game/mission-start.js`）→ `world.timeLimit/timeLeft`；`js/engine/game/update.js` 主循环、`js/ui/hud/` 的 `drawObjective`、`finish()` | 关卡时限（秒）。`0` = 无时限。**归零即判负，由主循环统一处理**，任务脚本不需要自己写倒计时（`m10` 用了 300 秒） |
| `arena` | `js/engine/world/arena.js` 的 `Arena.state`（`update` 每帧对玩家算）；雷达边界线；AI 软转向（`engine/ai/brain.js`） | 战区边界 `{ cx, cz, half, warn }`（世界米，方形）。**每关必写**，取值见 §3.1 |
| `resupply` | `js/engine/world/resupply.js` 的 `Resupply.init / update`；雷达整备圈；告警栏 | 整备点声明数组，每关必写，条目格式见 §3.1 |
| `prose` | 简报正文（`innerHTML`） | 允许 HTML；写 `T('missions.<id>.prose')` |
| `objectives[]` | 简报目标列表 | `T(...)` 字符串数组 |
| `threats[]` | 简报威胁列表 | `T(...)` 字符串数组，样式类 `th` |
| `intel` | 简报情报栏（`innerHTML`） | 允许 HTML |
| `map[]` | `drawMap(m)`（`js/ui/screens/brief.js`） | `{ x, z, type, label }`，坐标含义见 §4 |
| `spawn(w)` | `startMission` 调一次 | 摆放全部初始单位 |
| `tick(w, dt)` | 主循环每帧 | 目标文本、触发器、增援 |
| `win(w)` / `lose(w)` | 主循环每帧，先 lose 后 win | 必须返回布尔值 |

**由任务脚本追加到 `world` 的字段**（非任务对象字段，但属于同一份契约）：

| 字段 | 出现于 | 用途 |
|---|---|---|
| `objective` / `objectiveSub` | 全部关卡 | HUD 目标行 |
| `flags` | 全部关卡 | 自由字典，一次性触发 |
| `baseTarget` / `baseHpFull` | m2、m8 | 必须保护的前进基地 / 航母；`baseHpFull` 写入后无人读取 |
| `baseWarnT` | m2 | 低血量反复提醒的节流计时 |
| `dangerAltitude` | m2 / m4 / m5 / m7 / m10 | 低于此高度可躲地面雷达（`js/engine/game/combat.js` 的 `updateTargets` 读）；**默认 1500**，m2 / m7 设 1500，m4 / m5 / m10 设 2600 / 1800 / 2000 |
| `detected` | m2 / m4 / m5 / m7 / m10 | 被雷达照射；防空阵地开火的前置条件。**由任务脚本自己写**（一帧延迟） |
| `cells[]` | 全部关卡 | 调节单元（`spawnCellField`），与 `targets[]` 是同一批对象 |
| `ace` | m3、m12 | 王牌冬港（`spawnWinterport` 写入；m3 在播撒机剩 ≤4 架时进场并置 `w.aceSpawned`，m12 开场就在） |
| `guarded[]` | m8、m9、m11 | m8：抹香鲸与蓝鲸（沉任一即判负，座头鲸另由 `baseTarget` 判）；m9：三座补给平台（全毁判负）；m11：只含旗舰 |
| `fleet` / `flagship` / `myFleet` / `arsenal` / `assetFull` | m9（`fleet` `flagship` `assetFull`）、m11（`fleet` `flagship` `myFleet` `arsenal`） | 敌方舰队（`fleet`，全灭 / 撤出即胜）、敌旗舰（m9）/ 我方旗舰（m11）、我方舰队、房角石、平台总血量 |
| `skQueue` / `skBatch` | sk1 | 随机遭遇的六个批次（`spawn()` 里一次性掷好；各批飞机由 `tick()` 按顺序放出，不再掷骰） |
| `timeLimit` / `timeLeft` | `newWorld()` | 关卡时限；`startMission` 从 `mission.timeLimit` 落进来；归零时主循环播一句"时间到"并 `finish(false)` |
| `groundKilled` | `newWorld()`，`Ent.killGround` 累加 | 被摧毁的地面/海面目标数（结算单列一行，`js/engine/game/finish.js` 的 `finish()` 里 `gk * 400`；低于一架飞机的 1000，免得"打不还手的设施"成为刷分捷径） |
| `friendlyLoss` | `js/engine/game/combat.js` 的 `hitTarget` 写、`finish()` 读 | 误伤扣分（玩家打掉 `friendlyAsset` 一次 +1） |

### 3.1 战区边界与整备点（v3.5.0）

**`arena = { cx, cz, half, warn }`**：世界米，方形战区。`half` 是真边界到中心的距离，`warn` 是边界内侧警告区的宽度（各关统一 6000）。
判定用切比雪夫距离：`edge = half − max(|x−cx|, |z−cz|)`；`edge ≤ 0` 为越界（`out`），`0 < edge < warn` 为警告（`warn`），其余在界内。
没有 `arena` 的关卡恒为界内（老场景不受影响）。取值依据是 `tools/test/probes/probe-extent.js`：出生点 + 航线点 + 120 s 实际位置的外包盒，加 8 km 余量取整到 1 km。

| 关 | cx | cz | half | 关 | cx | cz | half |
|---|---|---|---|---|---|---|---|
| m1 | 2000 | −1000 | 42000 | m8 | 0 | 5000 | 44000 |
| m2 | 1000 | 1000 | 35000 | m9 | 0 | 11000 | 34000 |
| m3 | 0 | 8000 | 24000 | m10 | 0 | 14000 | 39000 |
| m4 | 0 | 4000 | 34000 | m11 | 0 | 12000 | 34000 |
| m5 | 0 | 15000 | 40000 | m12 | 0 | 15000 | 42000 |
| m6 | −1000 | 16000 | 40000 | sk1 | 0 | −1000 | 37000 |
| m7 | 2000 | 0 | 34000 | | | | |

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

各关现状：m8 引用座头鲸号（`carrier`，r 1500、hold 4、`reset: 'runway'`）；m9 引用三座补给平台（`rigA/B/C`，hold 4，平台没有跑道，`reset` 缺省 `keep`）；其余 11 关用 `edge: '-z'`（玩家身后，hold 6、`reset: 'inward'`）。均为无限次。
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

太阳位置、天空、海面、雾、云色按太阳高度在 `Shading` 的环境预设之间插值（正午 / 上午午后 / 金色时段 / 黄昏），不做夜战；真方位按本关 `axis` 换成世界方向。`mission.time` 是“一天中的时刻”，与 `world.time`（本局已过时间）无关。字段约定写在 `js/missions/_schema.js` 开头，由 `startMission` 调 `Shading.setEnv`，细节见 [rendering.md](rendering.md#关卡时间与天色shadingsetenv)。各关取值（太阳按北纬 12°、春分算；"相对机头"= 太阳方位相对玩家初始航向 `axis` 顺时针的角度，90° = 右舷）：

| 关 | date（L 时刻） | `time` / `sun` | 太阳高度 | 相对机头 | 取值理由 |
|---|---|---|---|---|---|
| m1 第一滴雨 | 0612L | hour 6.2 | 2.9° | 261° | 雨前黎明，暖光 |
| m2 铁砧之下 | 0555L（原 0520L） | hour 5.92 | −1.2° | 250° | 黎明前灰光，躲在 900 m 云下 |
| m3 线 | 0740L | hour 7.67 | 24.4° | 291° | 平流层清晨，晴空 |
| m4 空白海域 | 1430L | hour 14.5 | 50.9° | 30° | 午后，太阳在右前高处，逆光交战 |
| m5 静默的航标 | 1800L（原 0410L） | hour 18 | 0.0° | 95° | 日落，航标熄灭 |
| m6 第二梯队 | 0620L | hour 6.33 | 4.9° | 301° | 18 km 高空早晨低角度光 |
| m7 雾里 | 1850L（原 2340L） | hour 18.83 | −12°（夹到 −5°） | 58° | 日落后暮色，取最暗的黄昏预设 |
| m8 燧石 | 0815L | hour 8.25 | 32.9° | 288° | 上午 |
| m9 补给线 | 1430L | hour 14.5 | 50.9° | 95° | 午后 |
| m10 登陆窗口 | 1005L | hour 10.08 | 59.0° | 96° | 上午高光 |
| m11 舷对舷 | 1610L | hour 16.17 | 26.9° | 89° | 午后偏晚，金色海面 |
| m12 指挥所 | 0550L | `sun: { az: 89, el: 1.5 }` | 地面 −2.4° | 309° | 17 km 高处地平线下沉约 4°，太阳比地面早出，所以显式给 `sun` |
| sk1 第四周 | 无 L 时刻 | 不写 | 缺省 | — | 无终止日期的循环关 |

引擎不做夜战，所以 date 不写夜里的时刻：m2 / m5 / m7 的 L 时刻为此从 0520 / 0410 / 2340 改到了晨昏。

`js/ui/screens/brief.js` 的 `drawMap(m)` 先把每个标记旋到 东 / 北：

```js
E = x·cosθ + z·sinθ;  N = −x·sinθ + z·cosθ;   // θ = axis
```

再按全部标记的包围盒自动取景（横纵同一比例），北朝上，左下角画 10 km 比例尺。

- `type` 决定颜色与形状：`start` 绿色箭头（玩家进入点，`dir` = 世界航向，默认 0 即 +z）、`base` 绿、`enemy` 红三角、`relay` 橙、`sam` 橙、`site` 青，未识别类型灰 `#8fa3b2`。
- 标记坐标必须与 `spawn` 里的生成坐标一致——改生成位置时同步改 `map`。
- 简报图上**不画陆地**：整个战役都在纯海域，画岛等于承诺一片不存在的地形。

---

## 5. 各关的设计意图（13 关）

### 5.1 分水岭行动（m1–m12）

| | m1 第一滴雨 | m2 铁砧之下 | m3 线 |
|---|---|---|---|
| 起点 | 7600 m / 330 m/s，距编队 22 km | 1400 m / 340 m/s，距中继网 30 km | 19500 m / 520 m/s，加力 |
| 核心机制 | 基础拦截，动压充足 | 低空突防 vs 防空网 | 极高空、能量战 |
| 教学/张力点 | "把机头对准敌机" | "云下看不见敌人，也看不见你" | "这个高度没有加速这回事" |
| 特殊规则 | 测绘机受损后会逃跑且不主动开火 | 必须保护前进基地 | 播撒机在单元中间穿行，误伤扣分 |
| 唯一失败条件 | 玩家阵亡 | 玩家阵亡，或基地被毁 | 玩家阵亡，或 ≥2 架播撒机降到 14000 m 以下 |

| | m4 空白海域 | m5 静默的航标 | m6 第二梯队 |
|---|---|---|---|
| 起点 | 5200 m，距编队 34 km | 9000 m，距雷达网 30 km | 18 000 m，加力 |
| 核心机制 | **反舰**：舰船首次成为主角 | **压制**：打雷达 / 防空 / 干扰机 | 高空拦截第二梯队 |
| 首次登场 | 5 艘舰船（房角石 / 邓氏鱼 / 菊石 ×2 / 三叶虫）+ 雷达浮台 ×2；敌机带 `vsr`/`vgt` 来打船 | 管理局「准绳」（中立）+ ROK-40 挂 `vsr` | 高空的 GAL-31 ×4 + ROK-27 ×4 |
| 唯一失败条件 | 玩家阵亡 | 玩家阵亡 | 玩家阵亡 |

| | m7 雾里 | m8 燧石 | m10 登陆窗口 | m12 指挥所 |
|---|---|---|---|---|
| 起点 | 2200 m（云下） | 6000 m，背对编队 | 4800 m，**时限 300 s** | 17 000 m，加力 |
| 核心机制 | 低云 / 低空暴露 | 保卫舰群（敌机真的来炸船） | 时间窗 | 斩指挥链 |
| 首次登场 | `seascorpion` 登陆舰 + `dunkleosteus` 巡洋舰（防空圈） | `humpback`/`spermwhale`/`bluewhale`/`orca`（带 `ss6` 自卫）+ 敌 VAC-14 / ROK-27 / ROK-40 攻击队，**第二波**从东面再来一轮 | 登陆舰航路 + 双层空中掩护 | **冬港**再登场（同一架 GAL-31，`spawnWinterport`） |
| 失败条件 | 玩家阵亡 | 玩家阵亡，或编队任意一舰被击沉 | 玩家阵亡，或**超时**（火网展开） | 玩家阵亡 |

| | m9 补给线（v2.3） | m11 舷对舷（v2.3） |
|---|---|---|
| 起点 | 5000 m / 360 m/s，平台群正前方约 9 km | 6000 m / 380 m/s，我方编队后方约 6 km |
| 核心机制 | **资产保卫**：敌舰停在约 6–7 km 外炮击三座补给平台 | **舰队对决**：两支编队从射程外对向接近，在约 8.5 km 处对峙 |
| 首次登场 | 海上平台（`spawnPlatform`：防波堤 ×2、浅滩站）作为保护目标 | 双方舰对舰反舰弹互射、近防拦截；房角石二号舰（进 16 km 就停船齐射）|
| 特殊规则 | 击沉编队长或五艘里沉三艘后其余撤退（撤到 z ≥ 26 km 算胜；全沉也算胜）；平台受损 75 / 50 / 25% 时报告 | 敌舰对舰火力 `prefer` 我方旗舰；旗舰受损 75 / 50 / 25% 时报告 |
| 失败条件 | 玩家阵亡，或三座平台全毁 | 玩家阵亡，或旗舰「抹香鲸」沉没 |

> **id、编号与数组下标**：v2.3 把这两关按日期插进战役 1，`id` 和 `OPERATION` 编号都按游玩顺序重排（原 m9 登陆窗口 → m10，原 m10 指挥所 → m12）。它们在 `MISSIONS` 里的 `order` 仍然排在末尾（`m9`=120、`m11`=130，下标 11、12），游玩顺序只由 `campaigns.js` 里 `cmp1` 的 `missions` 决定：`['m1', …, 'm8', 'm9', 'm10', 'm11', 'm12']`（封存后是下标数组 `[0, …, 7, 11, 8, 12, 9]`）。

**m1** 是教学关：5 架低速测绘机（skill 0.32）+ 2 架 VAC-14 护航 + 2 架带 SAV-6 抗锁定吊舱的 ROK-27。
护航被明确排除在目标计数与胜利条件之外——简报说的是"5 个目标"，把它们算进去玩家会发现"剩余 N"对不上。测绘机血量掉到 75% 以下转为 `extend` 逃跑且停止射击；这既是叙事（"他们在测量，不是在打仗"），也让"打跑"和"打掉"在体感上有区别。

**m2** 是有"必须保护的东西"的关卡之一。设计是一条**因果链**：三个浮空中继平台把地面测控平台的信号中继回南边 → 打掉地面测控平台触发下游截击机伏击 → 两架 ROK-40 轰炸机沿固定航线炸掉玩家的前进基地。`lose()` 在基地被毁时直接判负，**哪怕中继网已经拆干净**。天气是核心约束：云底 900 m，而平台在 4000 m；爬到 1500 m 以上就会被雷达看见（`w.detected`），这时四个防空浮台才会开火。本关还放了两艘下游巡逻舰与一架石英预警机当"环境"——它们不计入胜利条件。

**m3** 把飞行模型推到边界：20 km、密度只有海平面 7.2%。播撒机就在调节单元中间穿行，简报只说"谨慎使用重型武器"——没有武器锁定，靠误伤扣分让玩家自己掂量；该高度导弹本身也退化，而高空弹道平直、机炮有效射程反而提升到约 2.6 km。单元是一个编组（`spawnCellField(w, {xs:[0], zs:[9000]})`，播撒机群就在它中间穿行），**中立目标**（`team: 2`）：不进锁定循环，但双方流弹都能打坏。八架播撒机两排四列、间距 4.5 km；掉到 4 架时王牌**冬港**进场，血量过半后主动往下带。

**m4–m12** 的共同点：战场尺度进一步拉大（进入点到目标 18–34 km），舰船与设施成为可打击目标，`world.groundKilled` 与限时机制开始被使用。

**sk1 第四周**：随机遭遇。六个批次，每次进入时机型 / 技能 / 高度 / 进场方位重掷（`M3.pick` + `M3.rnd`；各批数量固定 2/2/3/4/5/6 架），**只出战机**；开场 3 s 后放第一批，之后每批全灭并过 6 s 冷却才放下一批，从 16 km 外朝原点进场。随机只发生在 `spawn()` 里一次，`tick()` 只读 `w.skQueue` —— 逐帧掷骰会让目标数抖动，也会让冒烟测试不可复现。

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
      if (mission.win(world))  finish(true)
```

四条硬约定：

1. **`spawn()` 只调一次。** 它的职责是摆放初始兵力（含改写玩家 `pos` / `fwd` / `speed` / `throttle`），不是"初始化状态"——需要每帧维护的东西一律放 `tick()`。
   **随机内容也必须在 `spawn()` 里做完**（`sk1` 的六个批次就是这么来的），`tick()` 只读结果。
2. **`tick()` 不返回值。** 它只写 `w`：更新 `objectiveSub`、置 `flags`、播台词、动态 `spawnEnemy`。
3. **`win()` / `lose()` 每帧都调，且 `lose` 先判。** 两边同时满足时以失败收场。必须返回布尔值——`preflight()` 会检查它们是函数，但不会检查返回值。
   **时限不需要写在 `lose()` 里**：主循环在 `mission.lose()` 之前先判 `world.timeLimit > 0 && world.timeLeft <= 0`（原因键 `fail.timeUp`）。
   **`lose()` 为真时要说明原因**：玩家阵亡不用管（死因由 `Ent.kill` 记在 `player.deathCause`）；关卡自己的失败条件用 `return Mission.fail(w, '关.键')`（`js/missions/_lib.js`，写 `w.fail = { key, params }` 并返回 true），并在 `locales/zh-CN/text/fail.json` 里写 `fail.<关>.<键>` 的 `reason`（结算页大字）、`sub`（详情）、`who`（说话人）、`radio`（失败无线电，字符串数组）。smoke 会校验每个 `Mission.fail` 用到的键文本齐全。
4. **结算后主循环不再调用 `tick/win/lose`**（`state` 变成 `debrief`），所以看门狗、状态推进都停了，不用怕"结算时的静止"被误判。

`flags` 的用法是"一次性触发"模式，全项目统一：

```js
if (!w.flags.tallyDone && w.time > 6) {
  w.flags.tallyDone = true;
  w.radio.play('m1', 'tally');
}
```

`flags` 不分区、不清理，**加新键时必须用独一无二的名字**（引擎自己也在用 `flags.allyDown` / `flags.timeUp`）。

任务里已经用掉的 `flags` 键（节选）：m1 `killed / tallyDone / k1…k5（击落第 n 架测绘机；1–3 各有台词）/ lowQ`；m2 `ambushDone / baseHit / baseLow / baseLost / relayDown / spotted`；m3 `dropped / aceDone / aceP2 / aceKilled`（另有 `w.aceSpawned`，不在 flags 里）；m4 `spotted / hubHit`（`shipLost` 只初始化、无人读）；m5 `spotted / radarDown`；m6 `contact / highQ / halfDone`；m7 `spotted / landersDown`；m8 `fleetHit / shipLost / wave2`；m9 `assetMark / retreat`；m10 `warned / lastOne`；m11 `arsenalHold / closeIn / flagMark / contact`；m12 `contact / aewDown / cpDown / aceP2 / aceKilled`；sk1 `skCool`。
（引擎自己的两个：`allyDown`、`timeUp`。）

---

## 7. 一次任务的完整触发链（以 m2 为例）

```
spawn()
 ├ 玩家 (0,1400,-16000) + 2 架僚机
 ├ 3 座浮空中继平台（model relay, hp260, y4000, drift9）
 ├ 2 座地面测控平台（model radar, ground）
 ├ 4 座防空浮台（model sam, weapon dl9, fireCd rnd(3,8)）
 ├ 前进基地（team 0, hp900）→ w.baseTarget
 └ 2 架 ROK-40 轰炸机，各带 Route.plan（goto → call bombTheBase → egress）

每帧 tick()
 ├ 统计存活 relay / radar / sam，拼 objectiveSub
 ├ 基地血量：baseHit 台词 → <55% 且 baseWarnT≤0 时 baseLow + 14 s 节流 → 被毁 baseLost
 ├ w.detected = player.pos.y > 1500 && player.alive；首次 true 播 spotted
 └ 地面测控平台全灭 → 播 radarDown，在 z=24000（+z 一侧）生成 6 架截击机（GAL-31 ×4：3 架 7600 m + 1 架 17500 m；ROK-27 ×2，3200 m），播 ambush

防空浮台开火（`js/engine/game/combat.js` updateTargets）
 └ 前置：w.detected（或贴脸 5.2 km 目视）→ 发射 dl9 追踪玩家

轰炸机（`js/engine/ai/brain.js` 的 updateRoute，不走空战 AI）
 └ 到 ingress 航点 → bombTheBase()：基地 −340 → 转 egress → 到出口自灭

胜负
 ├ lose: 玩家阵亡 || baseTarget 被毁
 └ win:  ambushDone && relay 全灭 && radar 全灭 && team 1 全灭
```

---

## 8. 易踩的坑与设计取舍

1. **`altStart` / `speedStart` 会被 `spawn()` 覆盖。** 各关的 `spawn()` 都重写了 `p.pos` / `p.speed`（m1 甚至把 speed 从 320 改成 330）。改初始状态时**以 `spawn()` 为准**，`altStart` 只是 `makeAircraft` 的入参。

2. **`makeTarget` 的 `team` 默认是 1（敌方）。** 友方设施必须显式写 `team: 0`，否则 `cycleTarget()` 会把自家基地纳入锁定循环——而且因为它距离最近、`value` 最小，按下 F 先锁上的就是自己人。m2 的前进基地就是这么踩过坑才补上 `team: 0` 的。

3. **中立调节单元用 `team: 2`，不是 `team: 1`。** `cycleTarget` 只收集 `team === 1` 的目标物，所以玩家锁不到单元；但 `scanShot` 只跳过同阵营，所以双方子弹都能打坏它。误伤扣分在 `js/engine/game/combat.js` 的 `hitTarget` 里按 `friendlyAsset && source.isPlayer` 累加一次 `friendlyLoss`——注意它不看 `team`；AI 流弹打掉的不扣分，SEXTANT 那句"你打爆了一个调节单元"也只在玩家打的时候说。

4. **没有交战规则锁定。** 旧版 m3 的 `roeBlocked` / `roeActive` / `launch()` 拦截已整个删掉，`tools/test/smoke.js` 断言不留残余。单元附近"谨慎使用重型武器"只是文字，约束靠误伤扣分。别再加回按空域锁武器的分支。

5. **`w.detected` 是任务自己写的，且有一帧延迟。** 它只由 `m2.tick` 赋值，而 `updateTargets()` 在主循环里跑在 `mission.tick()` **之前**——所以开火判定用的是上一帧的 `detected`。m1 / m3 没有地面防空，`detected` 保持 `false`。

6. **`escort` 标签的含义因关而异。** m1 的护航 `a.ai.escort = true`，被排除在目标计数与胜利条件外；m3 的两架护航没有这个标签，属于"必须全部击落"的 `team 1` 单位（`win()` 只看 `team === 1 && alive`）。

7. **飞完航线的单位会"自灭"。** `AI.updateRoute` 在最后一段飞完后直接 `a.alive = false`，而击落统计是 `team === 1 && !alive` 计数——以前逃生成功的轰炸机也会被算成"击落"；现在 `updateRoute` 离场时会标 `a.escaped`，`killCredit()` 不给它记功。`route.loiter`（预警机）与 `route.wps`（MERLI）两种航线永不退场。

8. **`sower` 与 `ace` 只换了 `phys`，没换 `ac`。** 两者都由 `spawnEnemy` 以默认机型 `schist` 创建，之后覆写 `model` 与 `phys`；`a.ac` 仍然指向 ROK-27 条目，所以 `ctrlFloor` / `ctrlFull` 来自 ROK-27。改这两架的气动时记得 `ctrlFactor` 读的是 `a.ac`。

9. **`m2` 的中继平台 `t.vital = true` 没有任何人读。** 胜利条件按 `model === 'relay'` 计数，不靠 `vital`。同理 m1 的 `a.firingAllowed`、`w.baseHpFull` 都是"写了没人读"的字段。
   （`timeLimit` **不再是**这类字段 —— 它现在由主循环倒计时并统一判负，见 [game.md](game.md#newworld)。）

10. **生成器函数是全局的，没有命名空间。** `spawnEnemy` / `spawnWingman` / `spawnTarget` / `spawnAewc` / `spawnShip` / `spawnPlatform` / `bombTheBase` 都是 `js/missions/_lib.js` 里的全局函数，脚本顺序里 `_lib.js` 排在各关文件之前、`js/missions/` 整体排在 `js/engine/game/` 之前（权威：`tools/build/gen-index.js`）。加新生成器时注意别与其它模块重名。

11. **`w.cells` 与 `w.targets` 是同一批对象的两个视图。** `spawnTarget` 只推 `w.targets`，`spawnCellField` 再把单元推进 `w.cells`。别在关卡里手写单元循环。遍历"所有可摧毁物"用 `targets`，遍历"调节单元阵列"用 `cells`，`win()` 用的是 `targets`。

12. **`flags.dropped` 复用了 `bossHit` 台词。** 播撒机降到 16000 m 以下时播的是"他在掉高度！动压撑不住了！"——那是给王牌准备的台词，`VOICES.m3` 里没有专门的投放警告事件。改文案时注意这一处复用。

13. **`m1.lose()` 只判玩家阵亡。** 僚机全灭不会失败（只会在主循环里触发一次 `allyDown` 台词）。

14. **我方设施必须显式 `team: 0`。** `AI` 的 `nearestSurfaceTarget` 判据是 `t.team === a.team || t.team > 1` —— 漏写会让**下游带对地弹的飞机把友方设施当目标打**。m2 的前进基地与虎鲸、m4 的护卫舰、m8 的整个上游编队、m11 的整支我方舰队都靠这一条（m5 的布缆船「准绳」是 `team: 2` 的中立单位，不在此列）。

15. **舰船的 `ttype` 用 `'ground'`，不要新造 `'ship'`。** 渲染（`js/ui/frame.js`）按 `MODELS[t.model]` 查表，`ttype` 只影响 HUD 文案（`'air'` → 浮空平台，其余 → 地面设施）与受损下沉分支。舰船不下沉，所以不能写 `'air'`。

16. **对地攻击要安排在低一些的高度。** 从 5 km 平飞打 6 km 外的海面目标，`vgt` 会在离目标还有几百米的地方到期（动力段撑不住）。3 km 上下进入才打得中 —— m8 的 VAC-14 攻击机就压在 2.6–3 km。m8 的 ROK-40 用 `strike` 段（`rangeK 0.8`、alt 4500），进 `Ent.aiReach` 才放 BOX-14；旧的 `bomberRelease`（舰前约 9 km 定点放弹，够不着）已删除。详见 [loadout.md](loadout.md#npc-的挂载)。

17. **随机波次不要在 `tick()` 里掷骰。** `sk1` 的六个批次在 `spawn()` 里一次性生成（`M3.pick` + `M3.rnd`），`tick()` 只读 `w.skQueue`。逐帧掷骰会让目标数抖动，也会让冒烟测试失去可复现性。

18. **`escort` 标签在 m3 已经失配。** m3 的护航（GAL-31 / ROK-27）都没有 `escort` 标签，属于"必须全部击落"；只有 m1 的两架 VAC-14 用了它。改这两关的目标计数时留意。

---

## 9. 加一关需要提供什么

1. 在 `js/missions/` 下新建 `<id>.js`，写 `Registry.mission({ order, id, … })`，字段照抄现有任何一关（见 §3 完整清单）。`order` 决定它在 `MISSIONS` 里的全局下标（追加在末尾就取比现有最大的 `order` 更大的数）；再把文件加进脚本顺序（`tools/build/gen-index.js` 会按目录收集，改完重新生成页面）。
2. 必须提供：`id` `no` `name` `en` `loc` `date` `altStart` `speedStart` `prose` `objectives` `threats` `intel` `map` `spawn()` `tick()` `win()` `lose()`。
3. 在 `js/data/voices.js` 的 `VOICES` 里加**同名 `id`** 的台词表，至少要有 `start`、`win`、`lose`（`startMission` 会 `Radio.play(mission.id, 'start')`）。关卡简报文字写进 `locales/zh-CN/text/missions/<id>.json`，代码里用 `T('missions.<id>.…')` 引用；台词文字同理（`locales/zh-CN/text/data/`）。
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
| 敌人技术水平 | `spawnEnemy` 的 `skill`（m1 测绘机 0.32，m3 王牌 0.96） |
| 敌机行为标签 | `spawnEnemy` 的 `behavior`（写进 `a.ai.cmd` 与 `a.behavior`） |
| 护航是否计入目标 | `spawnEnemy` 的 `escort`，以及 `tick()` / `win()` 里的 `a.ai.escort` 判断 |
| 敌机挂什么弹 / 吊舱 | `spawnEnemy` 的 `special` / `pods` |
| 那些弹画在哪几类挂点上 | `js/data/weapons/**` 的 `npcFits` + `Ent.mountPlan()` |
| 僚机队形与数量 | `spawnWingman(w, idx, slotX, slotY, slotZ)` |
| 目标物血量 / 半径 / 漂移 | `spawnTarget` 的 `hp` / `radius` / `drift` |
| 防空阵地武器与节奏 | `spawnTarget` 的 `weapon` / `fireCd`，开火逻辑在 `js/engine/game/combat.js` 的 `updateTargets()` |
| 必须保护的东西 | `w.baseTarget`（m2）与 `lose()` |
| 雷达探测高度下限 | m2 `tick()` 里的 `player.pos.y > 1500` 与 `w.dangerAltitude` |
| 伏击触发条件 | m2 `tick()` 里 `sites === 0 && !w.flags.ambushDone` |
| 王牌出场条件 | m3 `tick()` 里 `sowers <= 4` |
| 王牌死战阈值 | m3 `tick()` 里 `w.ace.hp < w.ace.maxHp * 0.5` |
| 播撒机投放警告高度 | m3 `tick()` 里的 `s.pos.y < 16000` |
| 播撒机逃跑判定高度 | m3 `lose()` 里的 `s.pos.y < 14000` |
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

- **`mission.retreat`**：`'off'`（缺省）/ `'on'`。`on` 时 AI 会按位格概率撤离：本队有整备点就去整备并回来，否则飞出战区边界后被移除（`retreated / leftBy='retreat' / escaped`，不计击杀）。`win()` 数 `team===1 && alive` 的关卡开启前要留意撤离的敌机会让胜利条件提前满足。13 关目前都没开。
- **`mission.ambient`**（批次 5f）：`[{ type: 'distress' | 'reinforce' | 'straggler' | 'distant', p, cooldown, max, team, n, ac, rank, side }]`，战场环境事件，缺省没有；见 [ai.md](ai.md) 与 `js/engine/ambient.js`。
- **`spawnEnemy` 新选项**：`temperament`（aggressive / cautious / sniper / loyal / steady；缺省由 `spawnEnemy` 随机保底抽一个，`steady` = 中性、关掉随机；前三种有无线电性格台词；规则见 ai.md「性格」）、`ward`（被护卫者，护航）、`fm`（`{ mode, lead, idx }` 巡航队形）、`jam`（v3.6.2，`{ wid?, skill?, trigK?, dur?, fadeTo?, rekey?, msg? }`，自由飞行的干扰机：要同时写 `ward` 与 `special` 吊舱，`behavior` 缺省 `recon`；目前没有关卡使用）。
- **`spawnAlly(w, o)`**（`_lib.js`）：`o` 同 `spawnEnemy`，team 固定 0、`role: 'ally'`，可写 `leader`；目前没有关卡使用。

## 批次 8：关卡流程辅助（`js/missions/_lib.js`）

长关（10–15 分钟、三四个阶段、两三波援军）的 `tick()` 仍是手写的，这里只提供几件小工具，**不是调度器**。实测与断言见 `tools/test/probes/probe-flow.js`。

| 名称 | 作用 |
|---|---|
| `compassDir(w, from)` | 罗盘方向（`'N'`…`'NW'` 或真方位角）→ 世界方向向量；按本关 `axis` 换算（`E = x·cosθ + z·sinθ`，`N = −x·sinθ + z·cosθ`） |
| `spawnWave(w, { from, n \| units, out, along, spacing, alt, speed, team, squad \| callsigns, … })` | **援军从战区边界外朝内飞入**：在边界外 `out`（缺省 5 km）处按 `from` 方向刷一排，朝内；其余参数原样传给 `spawnEnemy`（`team: 0` 走 `spawnAlly`）。实测：普通追击 AI 在边界外 5 km 刷出，约 17.6 s 进入边界并留在里面。路线型单位给 `units[i].route`，自己带航线 |
| `Wave.plan(w, [{ key, when, spec, onRelease }])` / `Wave.tick(w)` | 波次计划：条件到了才放、每波只放一次 |
| `Wave.pending / alive / cleared(w)` | `cleared` = 所有波次都已放出且全部倒下。**`win()` 要用它**，否则"一波打光、下一波还没放"的空档会被误判通关 |
| `Phase.set / is / since / once` | `w.phase` / `w.phaseT` 两个字段 + 一次性触发（`w.flags[key]`） |
| `spawnAlliedSquad(w, { word, x, y, z, … })` | 友军小队：长机 `WORD-1`（机型取自 `FRIEND_SQUADS[word]`，固定）+ 两架折翼 KA-7 `WORD-2 / WORD-3` |
| `Mission.win(w, key, params)` | 成功原因（成功收尾里"指挥官解释战况"）：写 `w.win`，文本在 `locales/zh-CN/text/win.json`（`win.<key>.reason / sub / who / radio[]`），缺省用 `win.default`；友军欢呼写在 `VOICES.<关>.win`，先于指挥官的话播 |
| `Mission.radarTick(w, { emitters })` | **低空突防让雷达瞎掉**（关卡脚本辅助，不是引擎机制）：每帧调一次；按活着的雷达体与玩家的距离、离海面高度算 `w.detected` 与 `t.lit`。探测距离 = `range × k`，`k` 在 ≤ 100 m 取 0.2，到 ≥ 1500 m 取 1，之间按平方根过渡。引擎里读 `w.detected` 的地方（`combat.js` / `turret.js` / HUD）不用动 |
| `mission.outro(w)`（可选） | 成功收尾开始时调用一次：让残余敌机撤退（`egress` 路线）之类 |

**成功收尾**（`js/engine/game/finish.js` 的 `beginWin`）：`win()` 达成后不立刻结算，复用失败用的 `$.failing`（加 `win:true`）停留 8–30 s（按台词真实播放时间估算）：输入冻结、玩家无敌、战绩快照，友军欢呼、指挥官解释当前情况，再进结算页；点"继续"或 Esc / H 可跳过。结算引言读 `missions.<关>.quote`。
