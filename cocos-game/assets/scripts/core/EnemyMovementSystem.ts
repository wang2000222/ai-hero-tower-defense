import { EnemyInstance, EnemyMoveState, Point2D, SlowEffect } from '../config/GameTypes';

/**
 * 《皇城突袭》风格“视觉一体、无痕宽路径（自由横向出兵）”移动与寻路配置
 * 底层统一采用「1 条中心基准路径 + 道路总宽度 roadWidth」模型，彻底取消固定子道轨道。
 */
export const MOVEMENT_CONFIG = {
  /** 道路总宽度（地图逻辑 px）：保持约 3 个单位并行的宽阔容量 */
  roadWidth: 96,
  /** 道路半宽（px = roadWidth / 2） */
  roadHalfWidth: 48,
  /** 路缘安全边距（px）：确保最大偏移单位不会踩出路肩草地，有效偏移范围 [-34, +34] */
  roadEdgeMargin: 14,
  /** 蓝噪声连续随机采样候选数：在 [-roadHalfWidth+margin, +roadHalfWidth-margin] 内自由分布并自动错开相邻单位 */
  blueNoiseCandidates: 10,
  /** 密集刷怪横向防重叠检测距离（px，沿路起点附近） */
  spawnSeparationLength: 135,
  /** 密集刷怪相邻单位理想横向间距（px） */
  spawnSeparationWidth: 30,
  /** 密集刷怪时间随机微扰范围（秒）：打散整齐排队的机械感 */
  spawnDelayJitterMin: 0.1,
  spawnDelayJitterMax: 0.28,
  /** 急转弯内弯防打结收缩系数（0~1，越小内弯收拢越明显，防止内圈敌军重叠倒退） */
  innerCornerCompression: 0.72,
  /** 终点城堡门口汇流过渡距离（px）：临近城门平滑收拢进门 */
  goalFunnelDistance: 46,
  /** 绕行前方慢速/卡位同伙时的最大平滑横移速度（px/s） */
  overtakeSteerSpeed: 42,
  /** 脱离近战卡位后平滑回归宽路径的归位速度（px/s） */
  rejoinSteerSpeed: 135,
  /** 近战接敌（ENGAGING -> BLOCKED）与拦截者的标准水平站位间距（px） */
  meleeSpacingX: 22,
  /** 近战站位纵向微错位步长（px），避免多名敌军围攻同一英雄时完全重叠 */
  meleeStaggerY: 5,
  /** 判定抵达近战卡位点（切入 BLOCKED 状态）的距离阈值（px） */
  meleeArrivalRadius: 5,
  /** 接敌走位（ENGAGING）期间的加速倍率（让敌人迅速跨步迎战） */
  engageSpeedMultiplier: 1.15,
  /** 水平速度 vx 触发朝向翻转的死区阈值（px/s），避免竖直路段左右抖动 */
  facingVxDeadzone: 10,
  /** 默认飞行单位视觉升空高度（地图逻辑 px；阴影仍贴地保留在路径点上） */
  defaultFlyHeight: 36,
  /** 减速模式：'max' 取最强减速（皇城突袭标准）；'multiplicative' 乘法衰减叠加 */
  slowCombineMode: 'max' as 'max' | 'multiplicative',
} as const;

/**
 * 预编译的宽路径数据结构（Center Path + roadWidth，整局只构建一次，热路径零内存分配）
 */
export interface CompiledPath {
  readonly points: readonly [number, number][];
  readonly count: number;
  /** 道路总宽度（逻辑 px） */
  readonly roadWidth: number;
  /** 有效最大横向偏移 = roadWidth * 0.5 - roadEdgeMargin */
  readonly effectiveHalfWidth: number;
  /** 各路点处归一化单位法线分量（保证外弯绝对不超出道路边缘） */
  readonly normalX: Float32Array;
  readonly normalY: Float32Array;
  /** 各路点处有符号弯曲度（sin(转角)，用于内弯防重叠微收缩） */
  readonly cornerTurn: Float32Array;
  /** 每段路程长度 segLen[i] = dist(points[i], points[i + 1]) */
  readonly segLen: Float32Array;
  /** 累计里程 cumDist[i] = 从起点到 points[i] 的总路程 */
  readonly cumDist: Float32Array;
  readonly totalLength: number;
}

/** 拦截者描述符（复用单对象传递，避免每帧分配） */
export interface BlockerTarget {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly dead: boolean;
}

const pathCache = new WeakMap<readonly [number, number][], CompiledPath>();

// 模块级复用坐标缓存，确保热路径 update(dt) 零临时对象分配（GC 友好）
const _sampleOut: Point2D = { x: 0, y: 0 };

/**
 * 预编译宽路径（中心基准路径 + 道路总宽度）：
 * 缓存段长、累计弧长、归一化平滑法线与拐角曲率，供 O(log N) 连续采样。
 */
export function compilePath(
  points: readonly [number, number][],
  roadWidth: number = MOVEMENT_CONFIG.roadWidth,
): CompiledPath {
  const cached = pathCache.get(points);
  if (cached && cached.roadWidth === roadWidth) return cached;

  const n = points.length;
  const normalX = new Float32Array(n);
  const normalY = new Float32Array(n);
  const cornerTurn = new Float32Array(n);
  const segLen = new Float32Array(Math.max(1, n - 1));
  const cumDist = new Float32Array(n);

  let total = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const dx = points[i][0] - points[i - 1][0];
      const dy = points[i][1] - points[i - 1][1];
      const len = Math.sqrt(dx * dx + dy * dy);
      segLen[i - 1] = len;
      total += len;
      cumDist[i] = total;
    }

    const prev = points[i > 0 ? i - 1 : 0];
    const curr = points[i];
    const next = points[i + 1 < n ? i + 1 : n - 1];
    let t0x = 0;
    let t0y = 0;
    let t1x = 0;
    let t1y = 0;
    let hasPrev = false;
    let hasNext = false;

    if (i > 0) {
      const dx0 = curr[0] - prev[0];
      const dy0 = curr[1] - prev[1];
      const l0 = Math.sqrt(dx0 * dx0 + dy0 * dy0);
      if (l0 > 1e-4) {
        t0x = dx0 / l0;
        t0y = dy0 / l0;
        hasPrev = true;
      }
    }
    if (i + 1 < n) {
      const dx1 = next[0] - curr[0];
      const dy1 = next[1] - curr[1];
      const l1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
      if (l1 > 1e-4) {
        t1x = dx1 / l1;
        t1y = dy1 / l1;
        hasNext = true;
      }
    }

    const tx = t0x + t1x;
    const ty = t0y + t1y;
    const tLen = Math.sqrt(tx * tx + ty * ty);
    if (tLen > 1e-4) {
      // 严格单位法线（长度 = 1.0），避免斜接放大导致外弯冲出路面踩草地
      normalX[i] = -ty / tLen;
      normalY[i] = tx / tLen;
    } else if (hasPrev) {
      normalX[i] = -t0y;
      normalY[i] = t0x;
    } else if (hasNext) {
      normalX[i] = -t1y;
      normalY[i] = t1x;
    } else {
      normalX[i] = 1;
      normalY[i] = 0;
    }

    // 有符号转向角 sin(theta) = cross(t0, t1)：用于识别拐角内侧并防打结
    if (hasPrev && hasNext) {
      cornerTurn[i] = t0x * t1y - t0y * t1x;
    }
  }

  // 对法线和曲率做一次轻度 3 点平滑滤波，消除相邻采样点微小折角抖动
  if (n >= 3) {
    const smNx = new Float32Array(n);
    const smNy = new Float32Array(n);
    const smTurn = new Float32Array(n);
    smNx[0] = normalX[0];
    smNy[0] = normalY[0];
    smNx[n - 1] = normalX[n - 1];
    smNy[n - 1] = normalY[n - 1];
    for (let i = 1; i < n - 1; i++) {
      const nx = normalX[i - 1] * 0.22 + normalX[i] * 0.56 + normalX[i + 1] * 0.22;
      const ny = normalY[i - 1] * 0.22 + normalY[i] * 0.56 + normalY[i + 1] * 0.22;
      const len = Math.sqrt(nx * nx + ny * ny);
      if (len > 1e-4) {
        smNx[i] = nx / len;
        smNy[i] = ny / len;
      } else {
        smNx[i] = normalX[i];
        smNy[i] = normalY[i];
      }
      smTurn[i] = cornerTurn[i - 1] * 0.25 + cornerTurn[i] * 0.5 + cornerTurn[i + 1] * 0.25;
    }
    normalX.set(smNx);
    normalY.set(smNy);
    cornerTurn.set(smTurn);
  }

  const effectiveHalfWidth = Math.max(8, roadWidth * 0.5 - MOVEMENT_CONFIG.roadEdgeMargin);
  const compiled: CompiledPath = {
    points,
    count: n,
    roadWidth,
    effectiveHalfWidth,
    normalX,
    normalY,
    cornerTurn,
    segLen,
    cumDist,
    totalLength: Math.max(1, total),
  };
  pathCache.set(points, compiled);
  return compiled;
}

/**
 * 连续采样：给定中心基准路径弧长 s (0..totalLength) 与横向偏移 lateralOffset，
 * 通过拐角平滑法线插值计算真实世界坐标：P(s) = Center(s) + SmoothNormal(s) * clampedOffset。
 * 返回当前所在段的末端路点索引（1..count-1），零内存分配。
 */
export function sampleWidePathAtDistance(
  path: CompiledPath,
  arcDist: number,
  lateralOffset: number,
  out: Point2D,
): number {
  const n = path.count;
  if (n <= 1) {
    out.x = path.points[0]?.[0] ?? 0;
    out.y = path.points[0]?.[1] ?? 0;
    return 0;
  }

  const s = arcDist <= 0 ? 0 : arcDist >= path.totalLength ? path.totalLength : arcDist;
  // 二分查找 s 所在路段 [lo, lo + 1]
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (path.cumDist[mid] <= s) lo = mid;
    else hi = mid;
  }

  const segL = path.segLen[lo] > 1e-4 ? path.segLen[lo] : 1e-4;
  const t = Math.max(0, Math.min(1, (s - path.cumDist[lo]) / segL));
  // 平滑 Hermite 权重用于法线过渡，避免经过路点时法线方向突变
  const smoothT = t * t * (3 - 2 * t);

  const p0 = path.points[lo];
  const p1 = path.points[lo + 1];
  const cx = p0[0] + (p1[0] - p0[0]) * t;
  const cy = p0[1] + (p1[1] - p0[1]) * t;

  // 平滑插值并严格归一化单位法线：确保外弯单位永远不会超出 [-effectiveHalfWidth, +effectiveHalfWidth]
  let nx = path.normalX[lo] + (path.normalX[lo + 1] - path.normalX[lo]) * smoothT;
  let ny = path.normalY[lo] + (path.normalY[lo + 1] - path.normalY[lo]) * smoothT;
  const nLen = Math.sqrt(nx * nx + ny * ny);
  if (nLen > 1e-4) {
    nx /= nLen;
    ny /= nLen;
  } else {
    nx = path.normalX[lo];
    ny = path.normalY[lo];
  }

  // 边界约束：先夹紧到有效路宽内，再对内弯做防重叠微收拢、临近城门平滑汇流
  const maxOff = path.effectiveHalfWidth;
  let effOff = lateralOffset < -maxOff ? -maxOff : lateralOffset > maxOff ? maxOff : lateralOffset;

  const turn = path.cornerTurn[lo] + (path.cornerTurn[lo + 1] - path.cornerTurn[lo]) * smoothT;
  // 正法线 N = (-ty, tx) 指向路径右侧；当 turn * effOff > 0 表示位于弯道内侧
  if (turn * effOff > 0) {
    const tightness = Math.min(1, Math.abs(turn) * 1.45);
    effOff *= 1 - tightness * (1 - MOVEMENT_CONFIG.innerCornerCompression);
  }

  const remain = path.totalLength - s;
  if (remain < MOVEMENT_CONFIG.goalFunnelDistance) {
    const f = remain / MOVEMENT_CONFIG.goalFunnelDistance;
    effOff *= f * f * (3 - 2 * f);
  }

  out.x = cx + nx * effOff;
  out.y = cy + ny * effOff;
  return lo + 1;
}

/**
 * 写入指定路点加上平滑法线横向偏移后的坐标到 out（兼容既有接口，零内存分配）
 */
export function writeOffsetWaypoint(
  path: CompiledPath,
  waypointIndex: number,
  lateralOffset: number,
  out: Point2D,
): void {
  const idx = waypointIndex < 0 ? 0 : waypointIndex >= path.count ? path.count - 1 : waypointIndex;
  sampleWidePathAtDistance(path, path.cumDist[idx], lateralOffset, out);
}

/**
 * 将任意世界坐标 (x, y) 投影到中心基准路径上，返回最近弧长里程 s (0..totalLength)
 */
export function projectPointToPathDistance(path: CompiledPath, x: number, y: number, hintWaypoint = 1): number {
  const n = path.count;
  if (n <= 1) return 0;
  // 优先在提示路点附近窗口搜索，找不到再全路径搜索
  const startSeg = Math.max(0, Math.min(n - 2, hintWaypoint - 3));
  const endSeg = Math.min(n - 2, hintWaypoint + 3);
  let bestDistSq = Infinity;
  let bestS = 0;

  const scan = (from: number, to: number) => {
    for (let i = from; i <= to; i++) {
      const ax = path.points[i][0];
      const ay = path.points[i][1];
      const bx = path.points[i + 1][0];
      const by = path.points[i + 1][1];
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq > 1e-4 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lenSq)) : 0;
      const px = ax + dx * t;
      const py = ay + dy * t;
      const dSq = (x - px) * (x - px) + (y - py) * (y - py);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestS = path.cumDist[i] + path.segLen[i] * t;
      }
    }
  };

  scan(startSeg, endSeg);
  if (bestDistSq > 140 * 140) {
    scan(0, n - 2);
  }
  return bestS;
}

/**
 * 自由连续随机横向出怪偏移分配（彻底取消固定 3 道/5 道纵队轨道）：
 * 在 [-roadHalfWidth + margin, +roadHalfWidth - margin] 连续区间内，
 * 使用蓝噪声多候选采样，既保证完全连续随机，又自动错开密集刷出的邻近敌人，形成自然大军压境感。
 */
export function pickFreeLateralOffset(
  path: CompiledPath,
  existingEnemies: readonly EnemyInstance[],
  lane: string,
  uid: number,
  rng?: () => number,
): number {
  const maxOff = path.effectiveHalfWidth;
  // 确定性混合随机源（优先使用战斗 rng；未传入时用基于 uid 的黄金比例哈希）
  let hashState = ((uid * 2654435761) ^ (existingEnemies.length * 2246822519) ^ 0x9e3779b9) >>> 0;
  const nextRand = (): number => {
    if (rng) return rng();
    hashState = (Math.imul(hashState, 1664525) + 1013904223) >>> 0;
    return hashState / 4294967296;
  };

  const sx = path.points[0][0];
  const sy = path.points[0][1];
  const sepLen = MOVEMENT_CONFIG.spawnSeparationLength;
  const sepW = MOVEMENT_CONFIG.spawnSeparationWidth;
  const candidateCount = MOVEMENT_CONFIG.blueNoiseCandidates;

  let bestCandidate = (nextRand() * 2 - 1) * maxOff;
  let bestPenalty = Infinity;

  for (let c = 0; c < candidateCount; c++) {
    // 在连续有效路宽 [-maxOff, +maxOff] 内完全自由随机采样（无固定车道离散化）
    const candidate = (nextRand() * 2 - 1) * maxOff;
    let penalty = 0;

    for (let i = 0; i < existingEnemies.length; i++) {
      const other = existingEnemies[i];
      if (other.dead || other.lane !== lane) continue;
      const otherS = other.pathDistance ?? Math.hypot(other.x - sx, other.y - sy);
      if (otherS > sepLen) continue;
      const otherOff = other.lateralOffset ?? other.roadOffset ?? 0;
      const latGap = Math.abs(otherOff - candidate);
      const longWeight = 1 - otherS / sepLen;
      if (latGap < sepW) {
        const overlap = (sepW - latGap) / sepW;
        penalty += overlap * overlap * (1 + longWeight * 4.5);
      } else {
        // 轻微鼓励自然铺满整条道路全宽（3路并行容量），避免连续多只全挤在同一半边
        penalty += (1 / (latGap + 12)) * longWeight * 0.45;
      }
    }

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestCandidate = candidate;
    }
  }

  return bestCandidate < -maxOff ? -maxOff : bestCandidate > maxOff ? maxOff : bestCandidate;
}

/** 兼容旧函数名：直接委托给自由连续随机横向采样器 */
export function pickInitialLateralOffset(
  path: CompiledPath,
  existingEnemies: readonly EnemyInstance[],
  lane: string,
  uid: number,
  rng?: () => number,
): number {
  return pickFreeLateralOffset(path, existingEnemies, lane, uid, rng);
}

/**
 * 施加或刷新带 ID 的减速效果（零重复叠加，自动同步 legacy slowRatio/slowTimer）
 */
export function applySlowEffect(
  e: EnemyInstance,
  id: string,
  ratio: number,
  duration: number,
): void {
  if (ratio <= 0 || duration <= 0) return;
  const clamped = ratio > 0.85 ? 0.85 : ratio;
  let list = e.slowEffects;
  if (!list) {
    list = [];
    e.slowEffects = list;
  }
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item.id === id) {
      if (clamped > item.ratio) item.ratio = clamped;
      if (duration > item.remaining) item.remaining = duration;
      return;
    }
  }
  list.push({ id, ratio: clamped, remaining: duration });
}

/**
 * 每帧推进所有减速计时器（原地压缩数组，零内存分配）并返回当前有效减速比例
 */
export function tickSlowEffects(e: EnemyInstance, dt: number): number {
  const list = e.slowEffects;
  if (list && list.length > 0) {
    let writeIdx = 0;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      item.remaining -= dt;
      if (item.remaining > 0) {
        if (writeIdx !== i) list[writeIdx] = item;
        writeIdx++;
      }
    }
    list.length = writeIdx;
  }
  return computeEffectiveSlow(e);
}

/**
 * 计算当前综合减速比例（兼容直接写入 e.slowRatio/e.slowTimer 的既有技能）
 */
export function computeEffectiveSlow(e: EnemyInstance): number {
  const list = e.slowEffects;
  let maxSlow = e.slowTimer > 0 ? e.slowRatio : 0;
  if (list && list.length > 0) {
    if (MOVEMENT_CONFIG.slowCombineMode === 'multiplicative') {
      let factor = 1 - maxSlow;
      for (let i = 0; i < list.length; i++) {
        factor *= 1 - list[i].ratio;
      }
      return Math.min(0.85, Math.max(0, 1 - factor));
    }
    for (let i = 0; i < list.length; i++) {
      if (list[i].ratio > maxSlow) maxSlow = list[i].ratio;
    }
  }
  return maxSlow;
}

/**
 * 更新敌人精确的弧长进度 pathProgress (0.0~1.0) 与剩余终点距离 remainingDistance (px)
 */
export function updatePathProgress(e: EnemyInstance, path: CompiledPath): void {
  const s =
    e.pathDistance !== undefined
      ? e.pathDistance
      : projectPointToPathDistance(path, e.x, e.y, e.waypointIndex);
  const clamped = s < 0 ? 0 : s > path.totalLength ? path.totalLength : s;
  const prog = clamped / path.totalLength;
  e.routeProgress = prog;
  e.pathProgress = prog;
  e.remainingDistance = Math.max(0, path.totalLength - clamped);
}

/**
 * 击退/路径回退：沿中心基准路径向后强制回退 distancePx，自动重新定位 pathDistance、waypointIndex 与平滑法线坐标。
 */
export function knockbackAlongPath(
  e: EnemyInstance,
  route: readonly [number, number][],
  distancePx: number,
): void {
  if (e.dead || distancePx <= 0 || route.length < 2) return;
  const path = compilePath(route);
  const currentWalked =
    e.pathDistance !== undefined
      ? e.pathDistance
      : projectPointToPathDistance(path, e.x, e.y, e.waypointIndex);
  const targetWalked = Math.max(0, currentWalked - distancePx);
  teleportToArcDistance(e, path, targetWalked);
}

/**
 * 传送到指定路径进度 progress (0.0 ~ 1.0)
 */
export function teleportAlongPath(
  e: EnemyInstance,
  route: readonly [number, number][],
  progress: number,
): void {
  if (e.dead || route.length < 2) return;
  const path = compilePath(route);
  const clamped = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  teleportToArcDistance(e, path, clamped * path.totalLength);
}

function teleportToArcDistance(e: EnemyInstance, path: CompiledPath, targetDist: number): void {
  const s = Math.max(0, Math.min(path.totalLength, targetDist));
  const off = e.lateralOffset ?? e.roadOffset ?? 0;
  const wpIdx = sampleWidePathAtDistance(path, s, off, _sampleOut);

  e.pathDistance = s;
  e.x = _sampleOut.x;
  e.y = _sampleOut.y;
  e.waypointIndex = wpIdx;
  // 解除近战卡位状态，准备重新沿宽路径前进
  e.blockerId = undefined;
  if (e.moveState === EnemyMoveState.BLOCKED || e.moveState === EnemyMoveState.ENGAGING) {
    e.moveState = EnemyMoveState.MOVING;
  }
  e.vx = 0;
  e.vy = 0;
  updatePathProgress(e, path);
}

/**
 * 敌人核心单帧移动状态机更新（GC 友好：热路径零对象/数组分配）
 * 实时位置严格遵循：CenterPath(s) + SmoothNormal(s) * lateralOffset（带转弯防出界与内弯防打结约束）。
 * 返回 true 表示本帧抵达终点（REACHED_GOAL），由 GameState 结算基地扣血。
 */
export function stepEnemyMovement(
  e: EnemyInstance,
  route: readonly [number, number][],
  dt: number,
  minSpeedMult: number,
  maxSpeedMult: number,
  baseX: number,
  baseY: number,
  baseCaptureRadius: number,
  blocker: BlockerTarget | null,
  allEnemies: readonly EnemyInstance[],
  elapsedTime: number,
  isRangedEngaged: boolean,
): boolean {
  const path = compilePath(route);
  const prevX = e.x;
  const prevY = e.y;

  // 1. 死亡状态
  if (e.dead) {
    e.moveState = EnemyMoveState.DEAD;
    e.blockerId = undefined;
    e.vx = 0;
    e.vy = 0;
    return false;
  }

  // 2. 眩晕 / 冰冻状态：移速强制为 0，暂停位移
  if (e.freezeTimer > 0 || (e.stunTimer ?? 0) > 0) {
    if ((e.stunTimer ?? 0) > 0) {
      e.stunTimer = Math.max(0, (e.stunTimer ?? 0) - dt);
    }
    e.moveState = EnemyMoveState.STUNNED;
    e.vx = 0;
    e.vy = 0;
    return false;
  }

  // 初始化连续弧长里程（兼容外部手动修改坐标或存档恢复的单位）
  if (e.pathDistance === undefined) {
    e.pathDistance = projectPointToPathDistance(path, e.x, e.y, e.waypointIndex);
  }
  if (e.lateralOffset === undefined) {
    e.lateralOffset = e.roadOffset ?? 0;
  }

  // 3. 飞行单位无视一切地面拦截与盾墙，始终保持 MOVING
  const isFlying = e.unitDomain === 'flying';
  const effectiveSlow = computeEffectiveSlow(e);
  const rawMult = 1 - effectiveSlow + e.hasteBonus;
  const speedMult = rawMult < minSpeedMult ? minSpeedMult : rawMult > maxSpeedMult ? maxSpeedMult : rawMult;
  const effectiveSpeed = e.baseSpeed * speedMult;

  // 4. 地面单位接敌走位（ENGAGING）与交战卡位（BLOCKED）
  if (!isFlying && blocker && !blocker.dead) {
    e.blockerId = blocker.id;
    e.facingRight = blocker.x >= e.x;

    // 远程敌军停在当前位置射击，不强行贴脸
    if (isRangedEngaged) {
      e.moveState = EnemyMoveState.BLOCKED;
      e.vx = 0;
      e.vy = 0;
      updatePathProgress(e, path);
      return false;
    }

    const side = e.x >= blocker.x ? 1 : -1;
    const duelX = blocker.x + side * MOVEMENT_CONFIG.meleeSpacingX;
    const duelY = blocker.y + ((e.uid % 3) - 1) * MOVEMENT_CONFIG.meleeStaggerY;
    const dx = duelX - e.x;
    const dy = duelY - e.y;
    const distToDuel = Math.sqrt(dx * dx + dy * dy);

    if (distToDuel <= MOVEMENT_CONFIG.meleeArrivalRadius) {
      e.moveState = EnemyMoveState.BLOCKED;
      e.vx = 0;
      e.vy = 0;
      e.pathDistance = projectPointToPathDistance(path, e.x, e.y, e.waypointIndex);
      updatePathProgress(e, path);
      return false;
    }

    // ENGAGING：短暂脱离宽路径，迅速跨步到面对面近战站位
    e.moveState = EnemyMoveState.ENGAGING;
    const step = Math.min(distToDuel, effectiveSpeed * MOVEMENT_CONFIG.engageSpeedMultiplier * dt);
    if (step > 0 && distToDuel > 1e-4) {
      e.x += (dx / distToDuel) * step;
      e.y += (dy / distToDuel) * step;
    }
    e.vx = dt > 1e-4 ? (e.x - prevX) / dt : 0;
    e.vy = dt > 1e-4 ? (e.y - prevY) / dt : 0;
    e.pathDistance = projectPointToPathDistance(path, e.x, e.y, e.waypointIndex);
    updatePathProgress(e, path);
    return false;
  }

  // 拦截者已死亡或脱离范围：立即切回 MOVING 并清空锁位
  e.blockerId = undefined;

  // 龙鳞盾墙等纯阻挡效果（飞行单位免疫）
  if (!isFlying && e.blockedByWallTimer > 0) {
    e.moveState = EnemyMoveState.BLOCKED;
    e.vx = 0;
    e.vy = 0;
    return false;
  }

  // 5. MOVING（连续宽路径行军）：沿中心基准路径平滑前进 + 平滑法线横向偏移 + 局部自然绕行避让
  e.moveState = EnemyMoveState.MOVING;
  const maxOff = path.effectiveHalfWidth;
  if (effectiveSpeed > 0) {
    const home = e.homeOffset ?? e.lateralOffset ?? 0;
    let currentOff = e.lateralOffset ?? home;

    // 地面单位轻度横向避让前方慢速/受阻同伙，同时严格约束在 [-maxOff, +maxOff] 道路边界内
    if (!isFlying && elapsedTime >= (e.shiftAt ?? 0)) {
      e.shiftAt = elapsedTime + 0.16 + (e.uid % 5) * 0.015;
      const wpIdx = Math.max(1, Math.min(path.count - 1, e.waypointIndex));
      const ax = path.points[wpIdx - 1][0];
      const ay = path.points[wpIdx - 1][1];
      const bx = path.points[wpIdx][0];
      const by = path.points[wpIdx][1];
      const segL = Math.max(1, path.segLen[wpIdx - 1]);
      const ux = (bx - ax) / segL;
      const uy = (by - ay) / segL;
      let push = 0;
      for (let k = 0; k < allEnemies.length; k++) {
        const a = allEnemies[k];
        if (a === e || a.dead || a.unitDomain === 'flying') continue;
        const adx = a.x - e.x;
        const ady = a.y - e.y;
        if (adx > 64 || adx < -64 || ady > 64 || ady < -64) continue;
        const front = adx * ux + ady * uy;
        if (front < 2 || front > 46) continue;
        const otherOff = a.lateralOffset ?? a.roadOffset ?? 0;
        const gap = currentOff - otherOff;
        if (gap < 22 && gap > -22) {
          const dir = gap > -2 && gap < 2 ? (e.uid % 2 === 0 ? 1 : -1) : gap > 0 ? 1 : -1;
          push += dir * (22 - Math.abs(gap)) * (1 - front / 48) * 0.45;
        }
      }
      const clampedPush = push < -18 ? -18 : push > 18 ? 18 : push;
      const desired = Math.max(-maxOff, Math.min(maxOff, home + clampedPush));
      const maxShift = MOVEMENT_CONFIG.overtakeSteerSpeed * 0.16;
      const delta = desired - currentOff;
      currentOff = currentOff + (delta < -maxShift ? -maxShift : delta > maxShift ? maxShift : delta);
      e.lateralOffset = currentOff;
      e.roadOffset = currentOff;
    }

    // 沿中心基准路径推进弧长 s
    const nextS = Math.min(path.totalLength, e.pathDistance + effectiveSpeed * dt);
    const wpIdx = sampleWidePathAtDistance(path, nextS, currentOff, _sampleOut);
    e.pathDistance = nextS;
    e.waypointIndex = wpIdx;

    // 正常行军紧贴平滑宽路径曲线；刚脱离近战交锋（或被技能外推）时平滑归位避免瞬移
    const dx = _sampleOut.x - e.x;
    const dy = _sampleOut.y - e.y;
    const gapDist = Math.sqrt(dx * dx + dy * dy);
    const maxStep = Math.max(effectiveSpeed, MOVEMENT_CONFIG.rejoinSteerSpeed) * dt + 4;
    if (gapDist <= maxStep) {
      e.x = _sampleOut.x;
      e.y = _sampleOut.y;
    } else {
      const blend = maxStep / gapDist;
      e.x += dx * blend;
      e.y += dy * blend;
    }
  }

  // 根据水平速度 vx 自动更新朝向（含竖直路段防抖死区）
  e.vx = dt > 1e-4 ? (e.x - prevX) / dt : 0;
  e.vy = dt > 1e-4 ? (e.y - prevY) / dt : 0;
  const absVx = e.vx < 0 ? -e.vx : e.vx;
  const absVy = e.vy < 0 ? -e.vy : e.vy;
  if (absVx > MOVEMENT_CONFIG.facingVxDeadzone && absVx > absVy * 0.24) {
    e.facingRight = e.vx > 0;
  }

  updatePathProgress(e, path);

  // 6. 抵达终点城堡判定
  const bdx = e.x - baseX;
  const bdy = e.y - baseY;
  if (e.pathDistance >= path.totalLength - 1e-3 || bdx * bdx + bdy * bdy <= baseCaptureRadius * baseCaptureRadius) {
    e.moveState = EnemyMoveState.REACHED_GOAL;
    e.vx = 0;
    e.vy = 0;
    return true;
  }
  return false;
}
