import {
  EnemyInstance,
  Point2D,
  PrismDynamicRole,
  PrismNetworkMode,
  TowerInstance,
} from '../config/GameTypes';
import { dist } from './MathUtils';

export interface PrismNetworkConfig {
  /** 联动模式：'global' 全场共享一网 | 'proximity' 按 linkRange 进行 BFS 连通分网 */
  networkMode: PrismNetworkMode;
  /** 邻近互联模式下的联动半径（逻辑 px） */
  linkRange: number;
  /** 单座光棱塔基础伤害 D */
  baseDamage: number;
  /** 攻击周期（秒） */
  attackInterval: number;
  /**
   * 充能能量转化系数：
   * - 1.0 = 纯等比叠加（4 座 100 伤总火力 400：K=1 打 400、K=2 各打 200、K=4 各打 100）
   * - < 1.0（如 0.65）= 加权衰减防后期爆炸：单主体 D*(1+(N-1)*boostRate)，多主体按均摊分流
   */
  boostRate: number;
}

export interface PrismActiveShot {
  tower: TowerInstance;
  target: EnemyInstance;
  /** 该攻击主体本轮分摊到的最终基础伤害（未含护甲克制与局内卡片乘区） */
  distributedDamage: number;
  /** 该攻击主体本轮等效倍率（同级且 boostRate=1 时精确等于 N/K） */
  damageMultiplier: number;
  /** 向该攻击主体汇流能量的空闲充能塔（N - K 中的最近绑定者） */
  supportTowers: TowerInstance[];
  /** 所属联动网络总塔数 N */
  networkSize: number;
  /** 本轮同时开火的攻击主体数 K */
  activeCount: number;
}

export interface PrismNetworkSnapshot {
  /** 连通网络唯一标识（由成员 slotId 排序拼接，用于跨帧保持统一攻击周期） */
  networkId: string;
  /** 网络内全部光棱塔（数量 N） */
  members: TowerInstance[];
  /** 本轮有目标的攻击主体（数量 K） */
  activeTowers: TowerInstance[];
  /** 本轮无目标的空闲充能塔（数量 N - K） */
  supportTowers: TowerInstance[];
  /** 邻近互联边（供待机态绘制弱共振连线） */
  edges: Array<[TowerInstance, TowerInstance]>;
  /** 剩余到下一次全网同步开火的时间（秒） */
  cooldown: number;
}

export interface PrismFireCallbackArgs {
  shot: PrismActiveShot;
  network: PrismNetworkSnapshot;
}

/**
 * 光棱塔动态联动管理器（PrismNetworkManager）
 *
 * 核心规则：
 * 1. 无固定“主塔/副塔”预设：每轮依据攻击范围内是否存在目标，动态划分 Active（攻击主体，K座）与 Support（空闲充能塔，N-K座）。
 * 2. 统一周期同步结算：同一网络共享攻击周期，同帧收集 N 与 K 并均摊总能量，避免各塔独立结算导致同步错乱。
 * 3. 支持 Mode A（全场联动 global）与 Mode B（邻近互联 proximity，BFS 连通分量）热切换。
 */
export class PrismNetworkManager {
  /** 按网络拓扑保存统一的攻击周期冷却计时，切换网络拓扑时继承成员最小冷却，避免卡顿或重置偷帧 */
  private readonly networkCooldowns = new Map<string, number>();
  private lastSnapshots: PrismNetworkSnapshot[] = [];

  public reset(): void {
    this.networkCooldowns.clear();
    this.lastSnapshots = [];
  }

  public getSnapshots(): readonly PrismNetworkSnapshot[] {
    return this.lastSnapshots;
  }

  /**
   * 按配置模式将场上全部光棱塔划分为若干独立联动网络（连通分量）：
   * - 'global': 全部光棱塔归属同一网络
   * - 'proximity': 通过 BFS 按 linkRange 划分无向连通分量
   */
  public buildNetworks(
    towers: readonly TowerInstance[],
    mode: PrismNetworkMode,
    linkRange: number,
  ): Array<{ id: string; members: TowerInstance[]; edges: Array<[TowerInstance, TowerInstance]> }> {
    const prisms: TowerInstance[] = [];
    for (let i = 0; i < towers.length; i++) {
      if (towers[i].facility === 'prism') prisms.push(towers[i]);
    }
    if (prisms.length === 0) return [];

    if (mode === 'global') {
      const sorted = [...prisms].sort((a, b) => a.slotId.localeCompare(b.slotId));
      const edges: Array<[TowerInstance, TowerInstance]> = [];
      for (let i = 0; i + 1 < sorted.length; i++) {
        edges.push([sorted[i], sorted[i + 1]]);
      }
      return [{ id: sorted.map((t) => t.slotId).join('+'), members: sorted, edges }];
    }

    // Mode B: BFS connected components within linkRange
    const visited = new Uint8Array(prisms.length);
    const groups: Array<{ id: string; members: TowerInstance[]; edges: Array<[TowerInstance, TowerInstance]> }> = [];
    const queue: number[] = [];

    for (let start = 0; start < prisms.length; start++) {
      if (visited[start]) continue;
      visited[start] = 1;
      queue.length = 0;
      queue.push(start);
      const members: TowerInstance[] = [];
      const edges: Array<[TowerInstance, TowerInstance]> = [];

      let head = 0;
      while (head < queue.length) {
        const curIdx = queue[head++];
        const cur = prisms[curIdx];
        members.push(cur);
        for (let next = 0; next < prisms.length; next++) {
          if (next === curIdx) continue;
          const other = prisms[next];
          if (dist(cur.x, cur.y, other.x, other.y) <= linkRange) {
            if (curIdx < next) edges.push([cur, other]);
            if (!visited[next]) {
              visited[next] = 1;
              queue.push(next);
            }
          }
        }
      }

      members.sort((a, b) => a.slotId.localeCompare(b.slotId));
      groups.push({
        id: members.map((t) => t.slotId).join('+'),
        members,
        edges,
      });
    }

    return groups;
  }

  /**
   * 计算单座攻击主体分摊到的伤害与等效倍率：
   * - 每座空闲充能塔 s 贡献 D_s * boostRate
   * - 全部空闲充能塔总能量平均分摊给 K 座攻击主体
   * - 同级且 boostRate = 1.0 时：
   *     K = 1 -> D * N
   *     K = 2 -> D * N / 2
   *     K = N -> D
   */
  public static computeDistributedPower(
    activeBaseDamage: number,
    supportBaseDamagesSum: number,
    activeCount: number,
    boostRate: number,
  ): { distributedDamage: number; multiplier: number } {
    if (activeCount <= 0 || activeBaseDamage <= 0) {
      return { distributedDamage: 0, multiplier: 0 };
    }
    const clampedBoost = Math.max(0, boostRate);
    const sharedSupportEnergy = (supportBaseDamagesSum * clampedBoost) / activeCount;
    const distributedDamage = activeBaseDamage + sharedSupportEnergy;
    const multiplier = distributedDamage / activeBaseDamage;
    return { distributedDamage, multiplier };
  }

  /**
   * 评估并同步当前帧全部光棱塔网络的动态主体/充能状态、连线归属与实时倍率；
   * 若传入 dt > 0 且提供 onFire，则在同一攻击周期内统一收集 N 与 K 并同步分发全部主体的伤害。
   */
  public step(
    towers: readonly TowerInstance[],
    cfg: PrismNetworkConfig,
    dt: number,
    getTowerBaseDamage: (tower: TowerInstance) => number,
    findTarget: (tower: TowerInstance) => EnemyInstance | null,
    onFire?: (args: PrismFireCallbackArgs) => void,
  ): PrismNetworkSnapshot[] {
    const groups = this.buildNetworks(towers, cfg.networkMode, cfg.linkRange);
    const activeIds = new Set<string>();
    const snapshots: PrismNetworkSnapshot[] = [];

    for (const group of groups) {
      activeIds.add(group.id);
      const N = group.members.length;

      // 1. 初始化或继承该连通网络的统一攻击计时器（若测试或外部技能手动清零某塔冷却则立即响应）
      let minMemberTimer = cfg.attackInterval;
      for (let i = 0; i < group.members.length; i++) {
        const mt = group.members[i].attackTimer;
        if (mt < minMemberTimer) minMemberTimer = mt;
      }
      let cooldown = this.networkCooldowns.get(group.id);
      if (cooldown === undefined) {
        cooldown = Math.max(0, minMemberTimer);
      } else if (minMemberTimer <= 0) {
        cooldown = 0;
      }
      if (dt > 0) {
        cooldown = Math.max(0, cooldown - dt);
      }

      // 2. 动态判定本轮主体（有目标 -> Active）与充能塔（无目标 -> Support）
      const activePairs: Array<{ tower: TowerInstance; target: EnemyInstance; baseDmg: number }> = [];
      const supportTowers: TowerInstance[] = [];
      let supportBaseSum = 0;

      for (const t of group.members) {
        const target = findTarget(t);
        const baseDmg = getTowerBaseDamage(t);
        if (target) {
          activePairs.push({ tower: t, target, baseDmg });
        } else {
          supportTowers.push(t);
          supportBaseSum += baseDmg;
        }
      }

      const K = activePairs.length;

      // 3. 清空旧连线并按“最近攻击主体”动态绑定空闲充能塔
      const supportMap = new Map<string, TowerInstance[]>();
      for (const a of activePairs) supportMap.set(a.tower.slotId, []);

      if (K === 0) {
        // K = 0：全网待机
        for (const t of group.members) {
          t.prismRole = 'idle';
          t.isPrismMain = false;
          t.prismNetworkSize = N;
          t.prismActiveCount = 0;
          t.prismSupportTargetId = undefined;
          t.linkedFeeders = [];
          // 待机状态下展示单主体满充能潜力（若仅1座激活可获得的倍率）方便玩家规划，或显示基础1.0
          t.prismMultiplier = 1;
          t.attackTimer = cooldown;
        }
      } else {
        // K >= 1：为每座空闲充能塔（N - K）绑定距离最近的攻击主体
        for (const sup of supportTowers) {
          let nearest = activePairs[0].tower;
          let bestDist = dist(sup.x, sup.y, nearest.x, nearest.y);
          for (let i = 1; i < activePairs.length; i++) {
            const cand = activePairs[i].tower;
            const d = dist(sup.x, sup.y, cand.x, cand.y);
            if (d < bestDist) {
              bestDist = d;
              nearest = cand;
            }
          }
          supportMap.get(nearest.slotId)!.push(sup);
          sup.prismRole = 'support';
          sup.isPrismMain = false;
          sup.prismNetworkSize = N;
          sup.prismActiveCount = K;
          sup.prismSupportTargetId = nearest.slotId;
          sup.linkedFeeders = [];
          sup.prismMultiplier = 0;
          sup.attackTimer = cooldown;
        }

        // 计算每座攻击主体的均摊伤害与等效倍率
        const shots: PrismActiveShot[] = [];
        for (const a of activePairs) {
          const boundSupports = supportMap.get(a.tower.slotId)!;
          const { distributedDamage, multiplier } = PrismNetworkManager.computeDistributedPower(
            a.baseDmg,
            supportBaseSum,
            K,
            cfg.boostRate,
          );
          a.tower.prismRole = 'active';
          a.tower.isPrismMain = true;
          a.tower.prismNetworkSize = N;
          a.tower.prismActiveCount = K;
          a.tower.prismSupportTargetId = undefined;
          a.tower.linkedFeeders = boundSupports.map((s) => s.slotId);
          a.tower.prismMultiplier = multiplier;
          a.tower.attackTimer = cooldown;

          shots.push({
            tower: a.tower,
            target: a.target,
            distributedDamage,
            damageMultiplier: multiplier,
            supportTowers: boundSupports,
            networkSize: N,
            activeCount: K,
          });
        }

        // 4. 攻击周期就绪：全网 K 座攻击主体在同一帧同步开火并重置整网周期
        if (dt > 0 && cooldown <= 0 && onFire) {
          cooldown = cfg.attackInterval;
          for (const t of group.members) {
            t.attackTimer = cooldown;
          }
          const snap: PrismNetworkSnapshot = {
            networkId: group.id,
            members: group.members,
            activeTowers: activePairs.map((p) => p.tower),
            supportTowers,
            edges: group.edges,
            cooldown,
          };
          for (const shot of shots) {
            onFire({ shot, network: snap });
          }
          this.networkCooldowns.set(group.id, cooldown);
          snapshots.push(snap);
          continue;
        }
      }

      this.networkCooldowns.set(group.id, cooldown);
      snapshots.push({
        networkId: group.id,
        members: group.members,
        activeTowers: activePairs.map((p) => p.tower),
        supportTowers,
        edges: group.edges,
        cooldown,
      });
    }

    // 清理已拆毁/合并的旧网络计时器
    for (const id of this.networkCooldowns.keys()) {
      if (!activeIds.has(id)) this.networkCooldowns.delete(id);
    }

    this.lastSnapshots = snapshots;
    return snapshots;
  }
}

export function getPrismRoleLabel(
  role: PrismDynamicRole | undefined,
  networkSize: number,
  activeCount: number,
  multiplier: number,
): string {
  if (role === 'active') {
    return networkSize > 1
      ? `联动${activeCount}/${networkSize} x${multiplier.toFixed(2)}`
      : `光棱 x${multiplier.toFixed(2)}`;
  }
  if (role === 'support') {
    return `充能中(${networkSize}塔)`;
  }
  return networkSize > 1 ? `待机(${networkSize}塔联动)` : '光棱塔';
}

export function getTowerScreenLinks(
  snapshots: readonly PrismNetworkSnapshot[],
): {
  supportBeams: Array<{ from: Point2D; to: Point2D; activePower: number }>;
  idleEdges: Array<{ from: Point2D; to: Point2D }>;
} {
  const supportBeams: Array<{ from: Point2D; to: Point2D; activePower: number }> = [];
  const idleEdges: Array<{ from: Point2D; to: Point2D }> = [];
  for (const snap of snapshots) {
    if (snap.activeTowers.length === 0) {
      for (const [a, b] of snap.edges) {
        idleEdges.push({ from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y } });
      }
      continue;
    }
    for (const active of snap.activeTowers) {
      for (const supId of active.linkedFeeders) {
        const sup = snap.members.find((m) => m.slotId === supId);
        if (sup) {
          supportBeams.push({
            from: { x: sup.x, y: sup.y },
            to: { x: active.x, y: active.y },
            activePower: active.prismMultiplier || 1,
          });
        }
      }
    }
  }
  return { supportBeams, idleEdges };
}
