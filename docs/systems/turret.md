# 旋转炮塔

代码：`js/engine/turret.js` · 数据：`js/data/turret-guns/<id>.js`（`Registry.turretGun`，封存成 `TURRET_GUNS`）、舰船文件 `js/data/ships/<id>.js` 的 `mounts` / `launchers`（原 `SHIP_MOUNTS` / `SHIP_LAUNCHERS` 已并入）、机型文件 `js/data/aircraft/<id>.js` 的 `mounts` · 模型：`js/models/ships/turrets.js`（`tur50 / tur75 / tur120` 及 `MODELS.composeTurrets`；带 `r` 的是下游涂装）· 探针：`tools/test/probes/probe-turret.js`

来源：docs/2-0IMPL.md 阶段 3（v2.2）。

---

## 谁有炮塔

| 宿主 | 炮位 |
|---|---|
| Orca | 75 mm ×1（实体）、近防炮 ×2 |
| Spermwhale | 75 mm ×1、近防炮 ×2、50 mm ×2（实体） |
| Dunkleosteus | 120 mm ×1（实体）、近防炮 ×1、50 mm ×2 |
| Dolphin | 75 mm ×1 |
| Ammonite | 75 mm ×1、近防炮 ×1 |
| Bluewhale | 近防炮 ×2、50 mm ×2 |
| Humpback | 近防炮 ×4、50 mm ×2 |
| Cameroceras | 近防炮 ×2 |
| Trilobite | 30 mm 遥控炮 ×1 |
| Seascorpion | 30 mm 遥控炮 ×2 |
| Daplu | 20 mm 遥控炮 ×1 |
| Relay（高空中继平台，`js/data/targets/relay.js`，批次 6.6） | 旋转架舰空弹 ×1（`rotSam`，弹 `dl9`）、近防炮 ×2（机头 / 机尾各一座，射界各留约 50° 死角） |
| ROK-40（飞机，`js/data/aircraft/boulder.js`） | 20 mm 尾炮 ×1（`tail20a`，机载版），管后半球，没有实体 |

**武装浮空平台（批次 6.6）**：设施 `TARGETS[model]`（`js/data/targets/<id>.js`）可以像舰船一样写 `mounts` / `launchers`，再用 `sam` 指定舰空弹 id。`js/missions/_lib.js` 的 `spawnTarget` 在 `Ent.makeTarget` 之后，只要 `TARGETS[o.model]` 带 `mounts` 或 `launchers`，就调 `Turret.attach(t, d.mounts, d.launchers)`，并在 `t.weapon` 为空时把 `t.weapon` 设为 `d.sam`、`t.fireCd` 抽 3–8 s。关卡实例写 `armed: false` 可以关掉（缺省挂）。中立单位（team 2）挂了也不开火（`updateTargets` 只让 `team !== 2` 的目标跑炮塔），所以没写 `mounts` 的调节单元不受影响，高原 relay（team 1）对被发现的玩家才会开火。探针：`probe-relay.js`。因为 relay 开始抽 `fireCd`（`M3.rnd`），当时的 m2 golden 回放从第 6 秒起有意分歧，基线已重存（那是旧 m2，关卡重写后以 `tools/test/baseline/golden.json` 现状为准）。

炮位数量必须和 `SHIPS[].arms` 的文本一致（`tools/test/smoke.js` 断言）。近防炮、遥控炮、尾炮没有实体，从炮位点直接射出。

## 数据

`TURRET_GUNS`（NPC 专用，不进 `WEAPONS`，也就不进挂载图鉴；一门炮一个文件，在 `js/data/turret-guns/`）：

| id | rpm | 初速 | dmg | 射程 | cal | 对空散布 | 对海散布 | `drag` | 战斗部 |
|---|---|---|---|---|---|---|---|---|---|
| ciws20 | 750 | 1100 | 4 | 1800（对飞机 1200） | 20 | 0.006 | 同左 | 0.00024 | — |
| aa30 | 300 | 1000 | 9 | 2500 | 30 | 0.005 | 同左 | 0.0002 | — |
| tail20 | 300 | 900 | 5 | 1200 | 20 | 0.006 | 同左 | 0.00024 | — |
| tail20a | 150 | 900 | 5 | 1200 | 20 | 0.006 | 同左 | 0.00024 | —（ROK-40 机载版，射速是 `tail20` 的一半；`AIM_BY_GUN` 没有它的条目，走缺省火控） |
| n50 | 80 | 1050 | 12 | 4500（对飞机 4000） | 50 | 0.008 | 0.002 | 0.00011 | prox：fuze 4 / blast 8 / core 1.5；he：fuze 0，其余同；也打海面 |
| n75 | 24 | 900 | 30 | 8000（对飞机 6000） | 75 | 0.010 | 0.0025 | 0.000075 | prox：fuze 6 / blast 13 / core 2；he：fuze 0，其余同 |
| n120 | 8 | 800 | 80 | 14000（对飞机 8000） | 120 | 0.013 | 0.003 | 0.00005 | prox：fuze 8 / blast 18 / core 3；he：fuze 0，其余同 |

**弹种**：n50 / n75 / n120 各有两种弹，写在炮数据的 `ammo` 表里，由 `shellAir` / `shellSurface` 指定默认选择。炮塔每发弹开火时按**这一发的瞄准目标**选弹种，不是按炮塔或开火前的状态。

| 弹种 | id | 何时用 | 起爆 |
|---|---|---|---|
| 近炸引信高爆 | `prox` | 瞄准飞机 | 定时空爆（`life` = 预计飞行时间）+ 擦过敌机近炸（`fuze` > 0） |
| 高爆 | `he` | 瞄准舰船 / 地面 | `fuze` = 0：只在直接撞上或落水时起爆，**不会**被路上的飞机引爆 |

两种弹的爆炸半径和核心半径相同，目前只差引信。没有 `ammo` 表的炮（近防炮、遥控炮、尾炮）仍按顶层的 `fuze` / `blast` / `blastCore` 走。弹种是内部 id，不进图鉴 / HUD，也没有玩家手动切换。

`drag` 是海平面的 1/m 阻力系数，按 `k × ρ/ρ0 × |v|·v` 作用在炮弹上（`js/engine/ballistics.js`，Heun 积分；火控也用同一份积分解仰角）。航空机炮（CEL 系）没写 `drag`，仍然只有重力。

13 种炮塔用炮里，除上面 7 种炮，另外 6 种是发射架（`kind: 'launcher'`）：

| id | 弹 `weapon` | cd | ammo | loft | launchSpeed | 备注 |
|---|---|---|---|---|---|---|
| lnchSam | vlar（CLA-12） | 6 | 8 | 0.15 | 160 | 对空 |
| lnchSsm | ssm（SPO-30） | 8 | 4 | 0.05 | 60 | 对海，`reload [10, 30]` |
| vlsSam | —（`cued`，由 cue 指定） | 0.5 | 0（不限） | — | 40 | 对空垂发 |
| rotSam | —（`cued`） | 0.5 | 0（不限） | 0.15 | 160 | 对空，旋转架 |
| vlsSsm | ssm | 3 | 4 | — | 40 | 对海，`salvo` 齐射 |
| railSsm | ssm | 3 | 4 | — | 60 | 对海，`salvo` 齐射，斜置架 |

其他字段：`gravity`（重力倍率，缺省 1）、`air`（缺省 true）、`surface`、`airRange`（对飞机的开火距离上限；上表只有 ciws20 / n50 / n75 / n120 写了）、`spreadSurface`（打舰船 / 设施时的散布，缺省同 `spread`）。

**平衡思路**：伤害保持原计划，不削。平衡靠的是：

- **射速**：近防炮砍得最多（1800 → 750；一度砍到 450，但炮塔转动和弹速已经削掉了一截实际威力，又提回来一些）。尾炮和 30 mm 遥控炮比近防炮还慢。50 / 75 / 120 mm 只略降，因为它们射速一慢一眼就看得出。
- **对空火控门槛**：敌方（team 1）的炮和舰空弹同一条规矩 —— 本方被对空雷达截获（`world.detected`）后才打飞机，或者目标低于 `dangerAltitude` 且在 5.2 km 内（目视 / 光电）。近防炮自带雷达，不受限制；我方舰船不设门槛。中大口径炮对空另有 `airRange`，比舰空弹的射程近：接近时先挨舰空弹，再进炮的射程。
- **散布**：中大口径对空散得很开，天上炸成一片，气氛要足，但很少真打中机动目标。对海面的散布另算，小得多，对地还是打得准。
- **迟钝的火控**：口径越大越迟钝，见 `js/engine/turret.js` 的 `AIM_BY_GUN`：
  - 速度滤波 `lag` 从 0.6 s 到 1.3 s。
  - 瞄准漂移 `err` 从 0.003 到 0.006。
  - 定时引信有相对误差 `fuzeErr`，5–7%（只有带近炸的 n50 / n75 / n120）。
  - 索敌间隔 `react` 从 0.5 s 到 1.0 s。

  | 炮 | err | lag | react | fuzeErr |
  |---|---|---|---|---|
  | ciws20 | 0.003 | 0.6 | 0.5 | — |
  | aa30 | 0.0035 | 0.7 | 0.6 | — |
  | tail20 | 0.004 | 0.7 | 0.6 | — |
  | n50 | 0.004 | 0.9 | 0.7 | 0.05 |
  | n75 | 0.005 | 1.1 | 0.8 | 0.06 |
  | n120 | 0.006 | 1.3 | 1.0 | 0.07 |

  没有条目的（`tail20a`、发射架）走 `DEF_AIM`：`err 0.003 / lag 0.7 / react 0.6`。

效果：平直飞过去必死，稍微机动就大大降低，大幅机动几乎不掉。

**发射架**：`kind: 'launcher'` + `weapon`（`WEAPONS` 的 id）、`cd`、`ammo`（0 = 不限）、`loft`（按距离抬高瞄准点的比例）、`launchSpeed`。同一套索敌与转动，不算提前量，对准就 `Ent.makeMissile`。现在已有多艘舰船 / 浮台装了（`js/data/turret-guns/` 里有 `lnchSam` `lnchSsm` `rotSam` `vlsSam` `vlsSsm` `railSsm`，舰船文件的 `launchers` 字段引用；`Turret.attach(host, mounts, launchers)` 把发射器接在炮位后面一起跑）。

炮位 `mounts[]`：`{ id, gun, pos:[x,y,z], yaw0, arc:{yawMin,yawMax,pitchMin,pitchMax}, model, role }`，可选 `slew`、`aim` 覆盖缺省值。`pos` 是宿主模型空间（+z 船头、+x 右、+y 上），实体炮塔的 `pos` 是甲板上的座圈位置。

## 每帧（`Turret.step`）

（每帧驱动：舰船 / 设施在 `engine/game/combat.js` 的 `updateTargets`，飞机在 `engine/game/update.js` 的 `update()`，都调 `Turret.stepAll`。）

1. **索敌**：每 `react`（按炮 0.5–1.0 s，缺省 0.6 s，带 ±20% 抖动）一次。射程 + 1.5 km 内没有敌人就整门休眠。候选按"转过去要多久 + 距离"打分，海面目标加 3 分（两用炮先打飞机），手上的目标减 0.6（滞回）。中立（team 2）不打。
2. **提前量**：不读目标的真实速度和加速度，而是读滤过的：
   - `vEst` 是一阶滤波后的速度，时间常数 `lag`（按炮 0.6–1.3 s，见 `AIM_BY_GUN`）。
   - `aEst` 是 `vEst` 的变化率再滤一次，只信 15%。
   - 拦截点迭代两次，用的是相对宿主的速度，再补上炮弹下坠。
   - 瞄准方向叠一个 OU 噪声（σ = `err`，按炮 0.003–0.006 rad，漂移时间常数 0.8 s）。带近炸的炮弹另有定时引信误差 `fuzeErr`。
3. **转动**：yaw 和 pitch 各一个角加速度受限的速度控制器，增益 6，外加前馈（瞄准点自己的角速度）。不加前馈的话，跟横穿目标会一直落后一截，炮管始终对不上。在"相对零位"的角度里转，越界就夹在射界边上。
4. **开火**：炮管和解算方向的夹角小于 max(0.006, 2.5 σ)，就从炮口 `Ent.fireGunFrom`。每发弹按瞄准目标选弹种：打飞机用 `prox`，`life` 设成预计飞行时间（定时引信，到点空爆）；打舰船用 `he`，不定时、不近炸，撞上或落水才炸。

偏航角速度缺省（rad/s，`DEF_SLEW`）：ciws20 2.2、aa30 1.6、tail20 1.4、n50 1.0、n75 0.7、n120 0.45（俯仰 1.8 / 1.3 / 1.2 / 0.9 / 0.6 / 0.4；角加速度 6.0 / 4.0 / 4.0 / 2.5 / 1.6 / 1.0 rad/s²）。

## 命中率（`node tools/test/probes/probe-turret.js`）

近防炮打 1.2 km 外横穿的目标，250 m/s，每种 30 s × 4 个种子（探针里临时去掉 `airRange`，考的是瞄准算法本身）：

| 目标运动 | 期望 | 实测 |
|---|---|---|
| 匀速直线 | 20–45% | 24.6% |
| 慢转 0.1 rad/s | 4–20% | 8.7% |
| 加速 15 m/s² | 5–25% | 9.1% |
| 随机急机动 | ≤ 7% | 约 3–5%（每次运行不同，重跑 4 次为 3.2 / 5.0 / 2.8 / 3.9%） |

前三行是确定性的（每次运行结果相同），随机急机动一行含随机成分。

贴近通场：Dunkleosteus 全部炮位，飞机 300 m 高、从舷侧 500 m 外以 250 m/s 掠过，4 个种子：

| 飞法 | 期望 | 实测平均 |
|---|---|---|
| 平直 | ≥ 120 hp（必死） | 222.8 hp（243 / 273 / 154 / 221，确定性） |
| 2 g 随机变向 | ≤ 60 | 约 7–59（重跑 5 次平均 28 / 59 / 7 / 7 / 23，单次 0–159，波动大） |
| 6 g 随机变向 | ≤ 40 | 0–13.5（多数次为 0） |

另外检查射界外不开火、转速受限。

## 炮弹（`Ent.fireGunFrom`）

机炮和炮塔共用这一个函数：

- 炮弹带 `gw`（武器数据）、`grav`、`drag`、`fuze`、`blast`；每帧由 `Ballistics.step` 推进。
- `gw` 不放在 `b.w` 上，因为 `warheadK` 会把普通机炮当成战斗部打折。起爆时由 `Ent.detonateShell` 临时挂上 `b.w`，再走 `Combat.detonate`。
- `opt.shell` 指定弹种 id 时，这发弹的 `gw` 换成 `Ent.shellOf(炮, id)`：炮的 `ammo[id]` 覆盖 `fuze` / `blast` / `blastCore`，其余字段靠原型继承共用，并在弹上记 `b.shell`。
- **航空机炮的数据不写 fuze / blast，所以仍然只有直接命中。**

带战斗部的炮弹会在四种情况下起爆：

- 直接撞上：`Game` 的 `scanShot`（`engine/game/combat.js`）。
- 擦过敌机：`Ent.shellFuze`，本帧弹道线段离敌机的最近距离小于 fuze。只有 `fuze` > 0 的弹（`prox`）会走到这里；`he` 弹不会被路上的飞机引爆。
- 寿命到点：在空中自毁。
- 落水：就地起爆。

曳光：口径 30 mm 以上按 √(cal/20) 加粗，远处再放大，最多 2.5 倍。

## 渲染与预览

- 游戏里：`Turret.push(host, Renderer.pushModel)`（由 `ui/frame.js` 调）推两件，底座随方位转，炮身随方位和俯仰转。
- 预览：`MODELS.composeTurrets(base, mounts)` 按零位把实体炮塔合进船体网格，结果会缓存。用到它的有单位详情页（`js/ui/unitview.js`）和渲染侧的舰船 / 单位绘制。`tools/test/smoke.js` 断言合并后的面数。

## 发射架的动态射程（`launcherInEnvelope`）

- 发射架（`kind: 'launcher'`）开火前，制导弹还要过 `Ent.envelopeCached` 的包线闸门：`d ≤ min(lockDist, rmax) × 余量`（空中 0.9，地面 / 海面 0.8）。
- 缓存挂在炮位 `tu` 上，0.2 s 刷新；发射速度取 `gun.launchSpeed`（缺省 140）。
- 只改开火判定，不改目标选择（`pickTargetFor`、`samReach`，在 `engine/game/combat.js`，仍是静态射程，用于决定"谁会被盯上"）。
