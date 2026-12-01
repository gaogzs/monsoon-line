# 模块公开接口表

批次 1（v3.0.0 底层重构）之后，`js/` 里没有"一个文件一个巨型闭包"了：每个命名空间拆成按职责命名的小文件，
共享状态放在 `NS.$`。**只许该命名空间自己的文件读写 `NS.$`；跨命名空间只能走下面的公开函数。**
`tools/test/smoke.js`（「挂载系统」段）有静态检查，详见 [tools.md](tools.md#21-个可选段)。

## 命名空间

### `Ent` —— 实体、飞行模型、导弹、粒子、伤害

文件：`engine/entities/_state.js`、`engine/entities/aircraft.js`、`engine/entities/damage.js`、`engine/entities/deck.js`、`engine/entities/ecm.js`、`engine/entities/guns.js`、`engine/entities/missile.js`、`engine/entities/mounts.js`、`engine/entities/particles.js`、`engine/entities/physics.js`、`engine/entities/psm.js`、`engine/entities/radiation.js`、`engine/entities/range.js`、`engine/entities/targets.js`、`engine/entities/vtol.js`、`engine/entities/warhead.js`、`engine/entities/zz-api.js`

公开接口（`Ent.xxx`）：`airDensity`、`airDragK`、`qOf`、`ctrlFactor`、`turnFactor`、`makeAircraft`、`stepAircraft`、`stepPSM`、`stepDeck`、`stepVtol`、`deckSlot`、`deckPose`、`putOnDeck`、`DECK`、`psmGate`、`psmStart`、`psmAbort`、`psmEnergy`、`PSM_SAFE_AGL`、`PSM_LEVEL_AGL`、`hostile`、`fitsKind`、`mountPlan`、`storePos`、`storeHy`、`nozzlesOf`、`surfaceBelow`、`STORE_HY`、`forEachStoreSlot`、`storeForSlot`、`chooseWeapon`、`setWeapon`、`targetClass`、`curLoadFactor`、`contactScan`、`weaponMatchesTarget`、`mountIssues`、`clearMountIssues`、`makeMissile`、`stepMissile`、`effectiveLife`、`breakLock`、`breakLockFor`、`openEcm`、`passiveEffects`、`setEcm`、`setStealth`、`ECM_LEAD_K`、`fireGun`、`fireGunFrom`、`shellFuze`、`detonateShell`、`gunMuzzle`、`flashRings`、`stepBullet`、`SLOT_EMPTY`、`spawnParticle`、`stepParticles`、`explode`、`damage`、`kill`、`killGround`、`explode2`、`detonate`、`wakeSpray`、`effRange`、`glideReach`、`maxReach`、`flyTo`、`envelopeRange`、`envelopeCached`、`displayRange`、`naturalPoint`、`gunLead`、`groundY`、`terrainY`、`isLand`、`agl`、`SEA_Y`、`setTerrain`、`finFootprint`、`aiReach`、`AI_RANGE_K`、`lockOff`、`isHard`、`warheadK`、`hitAny`、`isRadiating`、`jamState`、`jamShown`、`jamDuty`、`jamRanges`、`jamPress`、`jamLockOK`、`jamLockK`、`JAM_BURN_R`、`JAM_SURF_K`、`JAM_BURN_SURF`、`gunResistK`、`SMALL_CAL`、`setTargetHitHandler`、`hitSurface`、`makeTarget`、`stepTarget`、`randUnit`

`$` 私有状态在 `js/engine/entities/_state.js`。`physics`（大气 / 控制因子 / 地形钩子）、`psm`（过失速机动，见 [flight-model.md](flight-model.md#过失速机动psm玩家侧)）、`mounts`（挂点适配与 NPC 挂载分配）、`aircraft`、`missile`、`range`（有效射程与发射包线）、`radiation`（反辐射与烧穿干扰）、`warhead`（加固与战斗部）、`guns`、`particles`、`damage`、`ecm`（被动吊舱）、`targets`、`deck`（批次 6.1b 通用甲板起飞：`stepAircraft` 开头判 `a.deck` 非空就整个交给 `stepDeck`；`deckSlot` 找宿主上空闲的跑道，`deckPose` 算甲板上的位姿，`putOnDeck` 把飞机放上去）、`vtol`（批次 6.2 垂直起降分支：带 `ac.vtol` 的机型速度低于 `有效 vStall × transK` 后 `stepAircraft` 末尾的 `vtolWatch` 置 `a.vtolOn`，之后每帧由 `stepVtol` 接管；只有 `stepVtol` 导出，`vtolWatch` / `vtolWingK` 是 `Ent.$` 私有）。

### `AI` —— AI 控制律与行为

文件：`engine/ai/_state.js`、`engine/ai/brain.js`、`engine/ai/director.js`、`engine/ai/retreat.js`、`engine/ai/skill.js`、`engine/ai/steer.js`、`engine/ai/support.js`、`engine/ai/tactics.js`、`engine/ai/util.js`、`engine/ai/zz-api.js`

公开接口（`AI.xxx`）：`attach`、`update`、`steerTo`、`findIncoming`、`nearestEnemy`、`leadTo`、`strafeTarget`

批次 5a 新增的 `$.SKILL / $.DIR / $.director / $.weaponClass / $.retreatWatch / $.retreatDir / $.retreatProb / $.rnd01 / $.aimStep` 都是私有（`AI.$`），没有导出；探针直接读 `AI.$`。

`support`（批次 6.4 战略制空支援机行为：`role === 'support'` 且无 `a.route` 的飞机，`brain.js` 调私有的 `$.supportDir`（守在友机质心后方游走 / 脱离）与 `$.supportFire`（定时对多个目标齐射），没有导出到 `AI.xxx`；参数表 `$.SUPPORT`）、`util`（索敌与工具）、`steer`（把期望方向翻译成三轴杆量）、`brain`（attach / update 主决策）、`tactics`（追击 / 规避 / 对地）。

### `Ambient` —— 战场环境事件（批次 5f，独立全局）

文件：`engine/ambient.js`。`Ambient.update(world, mission, dt)`（`engine/game/update.js` 在 `mission.tick` 之后调）；只读 `mission.ambient`，缺省什么都不做；私有 LCG；类型 `distress / reinforce / straggler / distant`。探针：`probe-ambient`。

### `FovWatch` —— 视场 / 锥的进出调度（批次 5c，独立全局）

文件：`engine/fovwatch.js`。`FovWatch.watch({obs, tgt, cone, hyst, onEnter, onExit}) → h`（`h.inside`）、`unwatch`、`step(now)`（`engine/game/update.js` 每帧调）、`subscribe(fn) / lock / unlock`（锁定状态翻转广播口）、`clear()`（`mission-start.js` 开局清空）、`stats`。保守调度：下次检查时间 = 现在 + 离边界余量 / 最大角速度上界（`(|v_观察者|+|v_目标|)/距离 + turnMax`），所以不漏事件；迟滞：进 0.85 倍锥、出 1.0 倍锥。目前只接入 AI 照射（`ai/illum.js`）；玩家 `updateLock` 的锥计算、导弹导引头不走它。探针：`probe-fovwatch`。

### `Chatter` —— 条件触发的无线电（批次 5b，独立全局）

文件：`engine/chatter.js`。公开接口：`Chatter.update(world, dt)`（`engine/game/update.js` 每帧调）、`emit(world, type, unit)`、`fox(world, actor)`（`world.fireMissile` 里调）、`rearmed(world, unit)`（`Resupply.reappear` 里调）；`ai/retreat.js` 在撤离开始时调 `emit(world, 'rtb', a)`。事件：`bingoAmmo / winchester / rtb / rearmed / splash / damaged / fox / defensive`；说话人 = 单位呼号（`label`，没有就不播）；同（事件，说话人）有冷却，全场 10 s 内最多 3 条，敌方台词只在离玩家 20 km 内播；私有 LCG，不碰 `Math.random`、不改世界状态（golden 不变）。台词在 `locales/zh-CN/text/radio.json`（`radio.<事件>.<ally|foe>.variants`）。

### `HUD` —— 平显

文件：`ui/hud/_state.js`、`ui/hud/aids.js`、`ui/hud/base.js`、`ui/hud/hover.js`、`ui/hud/instruments.js`、`ui/hud/panels.js`、`ui/hud/radar.js`、`ui/hud/targeting.js`、`ui/hud/text.js`、`ui/hud/zz-api.js`

公开接口（`HUD.xxx`）：`draw`、`banner`、`hitMark`、`computeNEZ`、`computeEnvelope`、`radarXY`、`offscreenRect`、`drawAlerts`、`ALERT_ORDER`、`thrPercent`、`THR_IDLE`、`THR_MAX`、`GREEN`、`AMBER`、`CY`、`RED`

`base`（配色、布局、主入口 draw）、`instruments`（指南针 / 速度高度带 / 推力 / 舵面）、`radar`（雷达与威胁环）、`targeting`（目标框与锁定框）、`aids`（CCIP / 瞄准圈 / 屏外标记）、`hover`（批次 6.2 垂直起降悬停 HUD：`base.js` 的主入口里调私有的 `$.drawHover`，只在 `p.vtolOn` 时画速度矢量菱形 / 垂直速度尺 / 模式字，没有导出）、`panels`（武器面板 / 告警栈 / 目标方位尺）、`text`。

### `Game` —— 状态机、主循环、屏幕、输入、相机

文件：`engine/game/_state.js`、`engine/game/vars.js`、`engine/game/world.js`、`engine/game/launch.js`、`engine/game/mission-start.js`、`engine/game/control.js`、`engine/game/lock.js`、`engine/game/combat.js`、`engine/game/update.js`、`engine/game/finish.js`、`engine/game/loadout.js`、`ui/camera.js`、`ui/frame.js`、`ui/input.js`、`ui/screens/nav.js`、`ui/screens/settings.js`、`ui/screens/hangar.js`、`ui/screens/hardpoints.js`、`ui/screens/brief.js`、`ui/screens/codex.js`、`ui/screens/pause.js`、`ui/screens/changelog.js`、`boot/main.js`、`boot/zz-api-game.js`

公开接口（`Game.xxx`）：`init`、`startMission`、`__player`、`__world`、`__pushStores`、`__updateTargets`、`__update`、`__render`、`__updateLock`、`__cycleTarget`、`__scanShot`、`__camFrame`、`__thr`、`__camPitch`

文件按职责分在 `js/engine/game/`（世界侧：vars、world、launch、mission-start、control、lock、combat、update、finish、loadout）、`js/ui/`（input、camera、frame）、`js/ui/screens/`（nav、settings、hangar、hardpoints、brief、codex、pause、changelog）、`js/boot/main.js`（主循环、开机自检、初始化）；公开接口集中在 `js/boot/zz-api-game.js`。`__` 开头的是测试 / 回归钩子（`__render` 只画一帧、`__update` 只推进逻辑，供 `tools/lib/sim.js` 与 `golden*.js` 用）。

### `PLANFORM` —— 平面识别图

文件：`render/planform/_state.js`、`render/planform/paint.js`、`render/planform/planes.js`、`render/planform/stores.js`、`render/planform/zz-api.js`

公开接口（`PLANFORM.xxx`）：`planes`、`draw`、`paint`、`paintStore`

### `RenderEnv` —— GL 环境层（天空 / 海面 / 云 / 粒子）

文件：`render/env/_state.js`、`render/env/build.js`、`render/env/create.js`、`render/env/shaders.js`、`render/env/zz-api.js`

公开接口（`RenderEnv.xxx`）：`create`、`PERIOD`

### 其余模块

| 全局 | 文件 | 公开接口 |
|---|---|---|
| `Registry` | `core/registry.js` | `aircraft` `ship` `platform` `weapon` `turretGun` `target` `model` `modelGroup` `mission` `campaign` `codexEntry`（注册）；`list` `byId` `seal` `sealData` `sealModels` `sealMissions` `sealCodex` `isSealed` |
| `Tags` | `core/registry.js`（声明在 `core/tags.js`） | `declare` `expand` `has` `declared` |
| `Text` / `T` | `core/text.js` | `T(key[, ctx])` `T.pick` `T.has`；`Text.load` `lang` `keys` `unused` `missing` `flatten` |
| `Loadout` | `engine/loadout.js` | `defaults(ac)` `resolve(ac, lo)` `mass(ac, lo)` `passive(ac, lo)` `apply(ent, ac, lo[, wl])` —— 机库、开局（以及批次 4 的整备点）共用 |
| `ModelLib` | `models/_lib.js` 等 | 模型构建器：`V` `C` `MB` `mast` `house` `done` `orientClosed` `seaBase` `jacket` `pDeck`，收尾遍 `finish` |
| `M3` | `core/math3d.js` | 见 [math3d.md](math3d.md) |
| `Shading` | `core/shading.js` | `LIGHT`（同一对象，原地改）`AMBIENT` `DIFFUSE` `FOG_*` `SKY` `SEA` `CLOUD` `brightness` `fog` `quant`；关卡天色：`setEnv(env, axis)` `sunAt(hour)` `envVersion` `DEFAULT_LIGHT` / `DEFAULT_AMBIENT` / `DEFAULT_DIFFUSE`（见 [rendering.md](rendering.md#关卡时间与天色shadingsetenv)） |
| `Arena` | `engine/world/arena.js` | `state(arena, pos)` → `{ zone: 'in'|'warn'|'out', depth, edgeDist }`；`inEdge(arena, pos, side)`；`validate(arena)` |
| `Resupply` | `engine/world/resupply.js` | `init(world, mission)` `update(world, p, dt)` `suppressesArena(world, p)` `refill(p, ac, lo)` `resetPose(world, entry, a)` `applyPose(a, pose)` `launched(world, entry)` `leaderOf(world, a)` `wingmenOf(world, leader)` `squadRearm(world, entry, leader)` `validate(mission, world)`；NPC 整备周期在 `update` 里 |
| `Combat` `Turret` `Route` `Ballistics` `SFX` | `engine/*.js` | 见各自的 systems 文档 |
| `Renderer` `RenderGL` | `render/render.js` `render/render-gl.js` | 见 [rendering.md](rendering.md) |
| `UnitView` `HudFx` `Radio` `SysNote` `CODEX` | `ui/` | 见 [unitview.md](unitview.md)、[hud.md](hud.md)、[codex.md](codex.md) |
| `WorldMap` | `ui/worldmap.js` | `draw(canvas, { markers, focus, climate })`：画世界地图（经纬网 / 气候叠加层 / 旧、现海岸线 / 分水群岛与环礁 / 北纬 12° 季风线 / 十字标记）。独立 IIFE 全局，无 `$`、不进 `zz-api`；数据读 `WORLD_GEO`，只在函数体内读。简报页的 `drawWorld`（`#worldCv`，全图）、`drawRegion`（`#regionCv`，固定框住分水群岛、横向 8° 的地区放大图）与资料库 `geo1` 共用 |
| `WORLD_GEO` | `data/geo/world.js` | **纯常量**，不走 `Registry`（不是"一个单位一个文件"的数据）：`window` `seaRise` `old` / `now`（旧 / 现海岸线的平铺环）`isles` `atolls` `monsoon`。轮廓由 [GEOGRAPHY.md](../world/GEOGRAPHY.md) 的"板块骨架 + 高程场"生成，固定种子 11；**生成物**，由 `tools/build/gen-geo.js` 生成，不要手改 |

## 机库视图（`Game.$.hangarView`）

`buildHangar(view)` / `buildHardpointEditor(ac, lo, view)` 不再读写全局的 `selectedAC` / `activeHpGroup`，
只读一个视图对象：`ac`（机型下标）、`group`（选中的挂载点组）、`ids`（元素 id 表，键缺省时用键名本身）、
`rebuild`（改动之后怎么重画）。整备界面（`js/ui/screens/rearm.js`）就是这么复用的：`Game.$.rearmView = { ac, group, ids, rebuild }`，元素 id 全带 `rearm` 前缀；机型列表 / 描述 / 3D 预览是可选元素，没有就跳过。

`Arena` / `Resupply` 是 v3.5.0 新增的两个独立全局（IIFE，不进别的命名空间的 `$`），在 `engine` 层新建的 `js/engine/world/` 里。`gen-index.js` 的 `LAYERS` 不用改：层内规则是 `_` 开头最先、`zz` 开头最后、其余按目录再按文件名，所以 `world/*` 自动排在 `game/*` 之后、`zz-api` 之前；它们只在函数体内引用 `Ent` / `Loadout`。
`Ent.rebuildMounts(a)`（`entities/mounts.js`，v3.5.0 导出）：清空 NPC 的 `ammoPool / slotCd` 后重新 `buildNpcMounts`，`loadModel` 一并重算；整备点给 NPC 补满用。

## 旧文件 → 新位置

| 旧文件 | 现在 |
|---|---|
| `data.js` | `data/{aircraft,weapons,ships,platforms,targets,turret-guns,callsigns}/<id>.js`、`data/rules.js`、`data/voices.js`；武器原来分在 `STORE_ATTR` `STORE_LOOK` `STORE_ROLE` `STORE_NEEDS` `STORE_COOLDOWN` `MISSILE_LEAD` `FLARE_RD` 里的字段并进各自的武器文件（`attr` / `look` / `role` / `needs` / `cd` / `lead` / `flareRD`）；`SHIP_MOUNTS` / `SHIP_LAUNCHERS` 并进各舰文件的 `mounts` / `launchers`；`HARD_MODELS` / `GUN_RESIST_MODELS` 并进 `data/targets/` |
| `models.js` | `models/_lib.js`（`ModelLib`）+ 每个模型一个文件 + `models/_passes.js`（收尾遍） |
| `missions.js` | `missions/_lib.js`（共享生成器）+ 每关一个文件 + `missions/campaigns.js`（按关卡 id 引用） |
| `entities.js` `ai.js` `hud.js` `planform.js` `render-env.js` | 同名命名空间下的目录，见上 |
| `game.js` | `Game` 按职责分在 `engine/game/` `ui/` `ui/screens/` `boot/`；`Radio` → `ui/radio.js`，`SysNote` → `ui/sysnote.js` |
| `codex.js` | `ui/codex/entries/<id>.js`（一条一个文件）+ `ui/codex/_lib.js` + `ui/codex/zz-seal.js` |

武器 id：五门机炮 `k1 k2 k3 k7 k11` 改名为 `cel1 cel3v cel3 cel7 tca11`，与玩家看到的 CEL-n 对应。
