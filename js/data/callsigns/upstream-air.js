'use strict';

/* ============================================================
   上游空军非玩家编队的呼号与固定机型（批次 8）

   **每个呼号永远是同一个机型**（全战役不变，方便玩家记住"谁开什么"）：
   spawnAlliedSquad(w, { word: 'ALTAIR', … }) 只收呼号词，机型从这张表里取，写不出"某呼号换了机型"。
   词簇：航母侧取夏季大三角（ALTAIR / VEGA / DENEB），基地侧取亮星（CAPELLA / RIGEL / ARCTURUS / ANTARES）。
   预警机 SEXTANT 是仪器名、不是星，不在这里（CALLSIGN.awacs）；玩家 VESPER-1 与僚机 VESPER-2 / 3 同理。
   小队内编号从 1 起：长机 ALTAIR-1，两架折翼 KA-7 无人僚机 ALTAIR-2 / ALTAIR-3。

   只用六个旧的玩家机型：塘鹅 / 燕鸥 / 海马是批次 6 新增，只给玩家选，不作友军。
   special = 默认开火的那件弹（AI 开火前会按目标与射程重挑），必须在该机型的默认挂载里；
   ceil = 该机型升限（m），关卡派友军去高空时检查用 —— 鲣鸟只有 12 km，不能出现在 17 km 以上的关里。
   ============================================================ */
var FRIEND_SQUADS = {
  ALTAIR:   { side: 'carrier', model: 'frigatebird', special: 'srm', ceil: 18000 },    // DB-11 军舰鸟：舰载多用途，航母侧的主力
  VEGA:     { side: 'carrier', model: 'sailfish',    special: 'mrm', ceil: 21000 },    // D-14 旗鱼：平流层制空，高空关的主力
  DENEB:    { side: 'carrier', model: 'albatross',   special: 'wasp', ceil: 17000 },   // D-33 信天翁：格斗机，擅长低速缠斗
  CAPELLA:  { side: 'base',    model: 'petrel',      special: 'hva', ceil: 21000 },    // F-9 海燕：高空截击
  RIGEL:    { side: 'base',    model: 'booby',       special: 'asl', ceil: 12000 },    // G-6 鲣鸟：近距支援攻击
  ARCTURUS: { side: 'base',    model: 'skua',        special: 'lcm', ceil: 19000 },    // D-21 贼鸥：隐身多用途 / 电子战
  ANTARES:  { side: 'base',    model: 'frigatebird', special: 'srm', ceil: 18000 }     // 与 ALTAIR 同型；每个呼号仍永远是同一型号
};
