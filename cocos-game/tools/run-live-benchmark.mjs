// Official Cocos Creator 3.8.8 Live WebGL Benchmark + Sequential Animation Recorder via Edge CDP.
// Zero external npm dependencies (uses Node 22 native fetch + WebSocket + local msedge.exe + ffmpeg).
// Run from cocos-game: node tools/run-live-benchmark.mjs
import cp from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ARTIFACT_DIR = 'C:\\Users\\Administrator\\.gemini\\antigravity\\brain\\e4a0cfef-9218-4387-b34a-c4e8d08cdb53';
const FRAME_DIR = path.join('build', 'live-capture-frames');
const PORT = 9229;
const URL = 'http://127.0.0.1:8788/?previewStage=8';

fs.rmSync(FRAME_DIR, { recursive: true, force: true });
fs.mkdirSync(FRAME_DIR, { recursive: true });

const userDataDir = path.join(os.tmpdir(), 'edge-td-bench-' + Date.now());
fs.mkdirSync(userDataDir, { recursive: true });

const edge = cp.spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--remote-allow-origins=*',
  `--user-data-dir=${userDataDir}`,
  '--window-size=450,860',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--no-first-run',
  '--no-default-browser-check',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
edge.stderr.on('data', (d) => {
  const s = String(d);
  if (s.includes('DevTools listening')) console.log('EDGE:', s.trim());
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connectCDP() {
  let target = null;
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json());
      target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) break;
    } catch {}
    await sleep(200);
  }
  if (!target) throw new Error('Failed to connect to Edge CDP');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    ws.addEventListener('open', ok);
    ws.addEventListener('error', fail);
  });

  let nextId = 1;
  const pending = new Map();
  const consoleErrors = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) fail(new Error(msg.error.message));
      else ok(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(msg.params.exceptionDetails?.text || 'Runtime exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    }
  });

  const send = (method, params = {}) => new Promise((ok, fail) => {
    const id = nextId++;
    pending.set(id, { ok, fail });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const evalJs = async (expression) => {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  };

  const screenshot = async (outPath) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  };

  return { ws, send, evalJs, screenshot, consoleErrors };
}

try {
  const cdp = await connectCDP();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 450, height: 860, deviceScaleFactor: 1, mobile: true,
  });

  await cdp.send('Page.navigate', { url: URL });

  // Wait for real Cocos GameState + BattleRenderer to finish loading stage 8
  const envInfo = await cdp.evalJs(`(async () => {
    for (let i = 0; i < 120; i++) {
      const rt = window.__TD_RUNTIME__;
      if (rt && rt.getState() && rt.getRenderer()) break;
      await new Promise(r => setTimeout(r, 150));
    }
    const rt = window.__TD_RUNTIME__;
    if (!rt || !rt.getState() || !rt.getRenderer()) throw new Error('Runtime did not initialize');
    const canvas = document.querySelector('canvas');
    const cc = window.__TD_CC__;
    let glRenderer = 'unknown';
    try { glRenderer = cc?.director?.root?.device?.renderer || 'unknown'; } catch {}
    return {
      userAgent: navigator.userAgent,
      glRenderer,
      canvasW: canvas?.width || 0,
      canvasH: canvas?.height || 0,
      stage: rt.getState().run?.stage,
    };
  })()`);
  console.log('ENV:', JSON.stringify(envInfo));

  // Wait a bit for layered facility sprites & animations to settle
  await sleep(600);

  // 1. Build 4 layered towers & capture build drop + landing dust sequence + layered verification
  const buildInfo = await cdp.evalJs(`(() => {
    const st = window.__TD_RUNTIME__.getState();
    const rd = window.__TD_RUNTIME__.getRenderer();
    st.gold = 99999;
    if (st.run) st.run.mode = 'fight';
    const slots = st.mapData.towerSlots;
    st.buildTower(slots[0].id, 'prism');
    st.buildTower(slots[1].id, 'matrix');
    st.buildTower(slots[2].id, 'barracks', 'claude');
    st.buildTower(slots[3].id, 'superweapon');
    st.activeElement = 'fire';
    return { built: st.towers.length, slots: slots.slice(0, 4).map(s => s.id) };
  })()`);

  // Capture sequential frames during build drop & 0.28s landing dust + tower idle
  let frameNum = 0;
  const grabSeq = async (count, delayMs) => {
    for (let i = 0; i < count; i++) {
      const p = path.join(FRAME_DIR, `f_${String(frameNum++).padStart(3, '0')}.png`);
      await cdp.screenshot(p);
      await sleep(delayMs);
    }
  };

  await grabSeq(8, 70); // ~0.56s: covers airborne drop -> 0.28s landing dust -> elastic rebound
  await cdp.screenshot(path.join(ARTIFACT_DIR, 'cocos_live_layered_towers.png'));

  const layeredCheck = await cdp.evalJs(`(() => {
    const st = window.__TD_RUNTIME__.getState();
    const rd = window.__TD_RUNTIME__.getRenderer();
    return st.towers.map(t => {
      const v = rd.getTowerViewForTest(t.slotId);
      return {
        slot: t.slotId,
        facility: t.facility,
        hasPartPivot: Boolean(v?.partPivot),
        partActive: Boolean(v?.partPivot?.active),
      };
    });
  })()`);
  console.log('LAYERED_TOWERS:', JSON.stringify(layeredCheck));

  // 2. Spawn Wolves (role 6), Wolf Riders (role 7), Shield Goblins (role 2), Trolls (role 13)
  // Trigger active combat + hit-flash + articulated attack + element death bursts and capture frames!
  const combatCheck = await cdp.evalJs(`(() => {
    const st = window.__TD_RUNTIME__.getState();
    const rd = window.__TD_RUNTIME__.getRenderer();
    const lanes = ['left', 'right', 'center'];
    const roles = [6, 7, 2, 13, 5, 15];
    let uid = 50000;
    const spawned = [];
    for (let i = 0; i < 12; i++) {
      const lane = lanes[i % lanes.length];
      const pts = st.mapData.enemyRoutes[lane] || st.mapData.enemyRoutes.left;
      const pt = pts[Math.min(pts.length - 1, 2 + (i % 3))];
      const r = roles[i % roles.length];
      const e = {
        uid: uid++,
        configId: r === 2 ? 'shield-goblin' : r === 5 ? 'goblin-giant' : 'goblin-grunt',
        role: r,
        name: r === 6 ? '狂野战狼' : r === 15 ? '暴君' : '测试怪',
        damageType: 'physical',
        lane,
        waypointIndex: 2,
        moveState: 'MOVING',
        unitDomain: 'ground',
        x: pt[0] + ((i % 3) - 1) * 18,
        y: pt[1] + ((i % 2) - 0.5) * 16,
        hp: 450, maxHp: 450,
        baseSpeed: 58, baseAttack: 12, armor: 0, magicResist: 0,
        rewardGold: 12, xpReward: 10, baseDamage: 1,
        isBoss: r === 15, elite: false, renderScale: r === 15 ? 0.44 : 0.34,
        spawnWave: 1, routeProgress: 0.25, facingRight: true,
        animState: i % 3 === 0 ? 'attack' : 'move', animTimer: 0.45,
        attackTimer: 1, hasteCooldownTimer: 99,
        burnTimer: 0, burnDps: 0, slowTimer: 0, slowRatio: 0,
        freezeTimer: i === 4 ? 2.5 : 0, poisonStacks: i === 5 ? 2 : 0, poisonTickTimer: 1,
        darkMarkTimer: 0, commanderMarkTimer: 0, armorShredTimer: 0, armorShredAmount: 0,
        hasteTimer: 0, hasteBonus: 0, blockedByWallTimer: 0,
        dead: false, deathFadeTimer: 0,
      };
      st.enemies.push(e);
      spawned.push(e.uid);
    }
    return { count: st.enemies.length, firstUid: spawned[0] };
  })()`);

  await sleep(120);
  // Trigger strong crit hit-flash on first 4 enemies and verify real flashNode activation in live Cocos WebGL!
  const hitFlashLive = await cdp.evalJs(`(async () => {
    const st = window.__TD_RUNTIME__.getState();
    const rd = window.__TD_RUNTIME__.getRenderer();
    const targets = st.enemies.slice(0, 4);
    for (const t of targets) {
      st.applyDamageToEnemy(t, 120, true, true, { isCritOverride: true });
    }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const statuses = targets.map(t => {
      const v = rd.getEnemyViewForTest(t.uid);
      return {
        uid: t.uid,
        spriteColor: v ? [v.sprite.color.r, v.sprite.color.g, v.sprite.color.b] : null,
        flashActive: Boolean(v?.flashNode?.active),
        flashAlpha: v?.flashSprite?.color?.a ?? 0,
        pivotScale: v ? [Number(v.animPivot.scale.x.toFixed(3)), Number(v.animPivot.scale.y.toFixed(3))] : null,
      };
    });
    return statuses;
  })()`);
  console.log('LIVE_HIT_FLASH:', JSON.stringify(hitFlashLive));
  await cdp.screenshot(path.join(ARTIFACT_DIR, 'cocos_live_combat_hitflash.png'));
  await grabSeq(12, 85); // ~1.0s of active combat, towers firing, hit-flash, projectiles

  // Trigger fire & ice lethal kills + capture death sequence!
  await cdp.evalJs(`(() => {
    const st = window.__TD_RUNTIME__.getState();
    const targets = st.enemies.filter(e => !e.dead).slice(0, 4);
    if (targets[0]) st.applyDamageToEnemy(targets[0], 99999, true, true, { attackElement: 'fire' });
    if (targets[1]) st.applyDamageToEnemy(targets[1], 99999, true, true, { attackElement: 'ice' });
    if (targets[2]) st.applyDamageToEnemy(targets[2], 99999, true, true, { attackElement: 'electric' });
    if (targets[3]) st.applyDamageToEnemy(targets[3], 99999, true, true, { attackElement: 'poison' });
  })()`);
  await grabSeq(10, 80); // ~0.8s of articulated death & element bursts
  await cdp.screenshot(path.join(ARTIFACT_DIR, 'cocos_live_death_elements.png'));

  // 3. REAL 50 / 100 / 200 simultaneous enemies WebGL benchmark!
  const benchmarks = [];
  for (const targetCount of [50, 100, 200]) {
    const res = await cdp.evalJs(`(async () => {
      const st = window.__TD_RUNTIME__.getState();
      const rd = window.__TD_RUNTIME__.getRenderer();
      const cc = window.__TD_CC__;
      st.baseHp = 99999;
      st.baseMaxHp = 99999;
      st.phase = 'playing';
      if (st.run) st.run.mode = 'fight';
      st.enemies.length = 0;
      const lanes = Object.keys(st.mapData.enemyRoutes).filter(k => Array.isArray(st.mapData.enemyRoutes[k]) && st.mapData.enemyRoutes[k].length >= 2);
      const roles = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
      let uid = 70000 + ${targetCount} * 1000;
      for (let i = 0; i < ${targetCount}; i++) {
        const lane = lanes[i % lanes.length];
        const pts = st.mapData.enemyRoutes[lane];
        const maxSeg = Math.max(1, pts.length - 3);
        const segIdx = Math.min(maxSeg - 1, Math.floor((i / ${targetCount}) * maxSeg));
        const frac = (i * 0.37) % 1;
        const p0 = pts[segIdx], p1 = pts[segIdx + 1];
        const r = roles[i % roles.length];
        st.enemies.push({
          uid: uid++,
          configId: r === 1 ? 'swift-spider' : r === 2 ? 'shield-goblin' : r === 5 ? 'goblin-giant' : 'goblin-grunt',
          role: r,
          name: '压测怪',
          damageType: 'physical',
          lane,
          waypointIndex: Math.min(pts.length - 1, segIdx + 1),
          moveState: 'MOVING',
          unitDomain: 'ground',
          x: p0[0] + (p1[0] - p0[0]) * frac + ((i % 5) - 2) * 8,
          y: p0[1] + (p1[1] - p0[1]) * frac + ((i % 3) - 1) * 8,
          hp: 999999, maxHp: 999999,
          baseSpeed: 48, baseAttack: 8, armor: 0.1, magicResist: 0.1,
          rewardGold: 5, xpReward: 5, baseDamage: 1,
          isBoss: false, elite: i % 25 === 0, renderScale: 0.34,
          spawnWave: 1, routeProgress: 0.3, facingRight: true,
          animState: 'move', animTimer: 0, attackTimer: 1, hasteCooldownTimer: 99,
          burnTimer: i % 4 === 0 ? 5 : 0, burnDps: 5, slowTimer: i % 5 === 0 ? 5 : 0, slowRatio: 0.3,
          freezeTimer: 0, poisonStacks: i % 6 === 0 ? 2 : 0, poisonTickTimer: 1,
          darkMarkTimer: 0, commanderMarkTimer: 0, armorShredTimer: 0, armorShredAmount: 0,
          hasteTimer: 0, hasteBonus: 0, blockedByWallTimer: 0,
          dead: false, deathFadeTimer: 0,
        });
      }
      // Warmup 20 RAF frames
      for (let w = 0; w < 20; w++) await new Promise(r => requestAnimationFrame(r));

      // Measure 120 real RAF frames
      const dts = [];
      let dcSum = 0, partSum = 0, partMax = 0;
      let prev = performance.now();
      for (let f = 0; f < 120; f++) {
        await new Promise(r => requestAnimationFrame(r));
        const now = performance.now();
        dts.push(now - prev);
        prev = now;
        const dc = cc?.director?.root?.device?.numDrawCalls ?? 0;
        const pc = rd.particles.getActiveCount();
        dcSum += dc;
        partSum += pc;
        if (pc > partMax) partMax = pc;
      }
      dts.sort((a, b) => a - b);
      const avgMs = dts.reduce((s, x) => s + x, 0) / dts.length;
      const p95Ms = dts[Math.floor(dts.length * 0.95)];
      const heapMB = performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null;
      return {
        targetCount: ${targetCount},
        activeEnemies: st.enemies.length,
        avgFps: +(1000 / avgMs).toFixed(1),
        avgFrameMs: +avgMs.toFixed(2),
        p95FrameMs: +p95Ms.toFixed(2),
        avgDrawCalls: Math.round(dcSum / dts.length),
        avgParticles: +(partSum / dts.length).toFixed(1),
        peakParticles: partMax,
        heapMB,
        qualityReduced: rd.quality.reduced,
      };
    })()`);
    benchmarks.push(res);
    console.log('BENCH:', JSON.stringify(res));
    if (targetCount === 200) {
      await cdp.screenshot(path.join(ARTIFACT_DIR, 'cocos_live_bench_200.png'));
    }
  }

  console.log('CONSOLE_ERRORS:', JSON.stringify(cdp.consoleErrors));
  cdp.ws.close();

  // Stitch the 30 real sequential frames into an animated MP4 & GIF recording of the official Cocos game!
  const mp4Out = path.join(ARTIFACT_DIR, 'cocos_live_animation_demo.mp4');
  const gifOut = path.join(ARTIFACT_DIR, 'cocos_live_animation_demo.gif');
  cp.execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-framerate', '12',
    '-i', path.join(FRAME_DIR, 'f_%03d.png'),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22',
    mp4Out,
  ]);
  cp.execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-framerate', '10',
    '-i', path.join(FRAME_DIR, 'f_%03d.png'),
    '-vf', 'scale=360:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
    gifOut,
  ]);
  console.log('VIDEO_SAVED:', mp4Out, fs.statSync(mp4Out).size, 'bytes');
  console.log('GIF_SAVED:', gifOut, fs.statSync(gifOut).size, 'bytes');
} finally {
  edge.kill();
}
