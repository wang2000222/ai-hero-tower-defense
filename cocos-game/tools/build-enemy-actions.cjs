// Offline 8-frame attack & 8-frame death atlas compiler for rigged enemies (roles 2..15).
// Preserves goblin-grunt, swift-spider, and all 220 existing gait-*.png move poses untouched.
// Run from cocos-game: node tools/build-enemy-actions.cjs
const fs = require('node:fs');
const cp = require('node:child_process');
const crypto = require('node:crypto');

const dir = 'assets/resources/enemies/';
const manifestPath = dir + 'animations.json';
const json = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const units = [
  'goblin-grunt', 'swift-spider', 'shield-goblin', 'forest-3',
  'goblin-shaman', 'goblin-giant',
  ...Array.from({ length: 11 }, (_, i) => 'forest-' + (i + 6)),
];

fs.mkdirSync('build', { recursive: true });
cp.execFileSync(
  'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe',
  ['/nologo', '/optimize+', '/out:build\\EnemyActions.exe', 'tools\\EnemyActions.cs'],
  { stdio: 'inherit' },
);

let totalBytes = 0;
const atlasReport = [];

for (let i = 2; i < 16; i++) {
  const id = units[i];
  const unit = json.enemies.find((e) => e.id === id);
  if (!unit) throw new Error('Missing enemy in animations.json: ' + id);
  const source = id.startsWith('forest') ? 'forest/' + id : id + '/walk-1';

  for (const mode of ['attack', 'down']) {
    const tag = mode === 'attack' ? 'act-atk-' + i : 'act-down-' + i;
    const rel = 'forest/' + tag + '.png';
    const scratch = 'build/' + tag + '.png';
    cp.execFileSync('build/EnemyActions.exe', [String(i), mode, dir + source + '.png', scratch], { stdio: 'inherit' });
    cp.execFileSync('ffmpeg', [
      '-v', 'error', '-y', '-i', scratch,
      '-filter_complex', 'split[x][y];[x]palettegen=reserve_transparent=1[p];[y][p]paletteuse=dither=none:alpha_threshold=90',
      '-pix_fmt', 'pal8', '-frames:v', '1', dir + rel,
    ], { stdio: 'inherit' });

    const size = fs.statSync(dir + rel).size;
    totalBytes += size;
    atlasReport.push({ file: rel, size });

    // Generate Cocos Creator 3.8.8 .meta matching 640 x 384 (4x2 cells of 160x192)
    const metaPath = dir + rel + '.meta';
    const uuid = fs.existsSync(metaPath)
      ? JSON.parse(fs.readFileSync(metaPath, 'utf8')).uuid
      : crypto.randomUUID();
    const meta = JSON.parse(fs.readFileSync(dir + 'forest/forest-3.png.meta', 'utf8'));
    const f = meta.subMetas.f9941.userData;
    f.packable = false;
    f.width = f.rawWidth = 640;
    f.height = f.rawHeight = 384;
    const v = f.vertices;
    for (const k of ['maxPos', 'minPos', 'rawPosition']) {
      v[k] = v[k].map((x, j) => Math.sign(x) * (j % 3 === 0 ? 320 : 192));
    }
    v.uv = [0, 384, 640, 384, 0, 0, 640, 0];
    fs.writeFileSync(
      metaPath,
      JSON.stringify(meta, null, 2).replaceAll(meta.uuid, uuid).replaceAll('forest-3', tag) + '\n',
    );

    if (mode === 'attack') {
      const heavy = [5, 13, 14, 15].includes(i);
      const ms = heavy ? [70, 80, 75, 55, 60, 65, 65, 65] : [55, 60, 55, 50, 55, 55, 55, 55];
      unit.clips.attack = {
        loop: false,
        frames: Array.from({ length: 8 }, (_, cell) => ({
          sprite: 'enemies/' + rel,
          cell,
          ms: ms[cell],
          ...(cell === 1 ? { event: 'windup' } : {}),
          ...(cell === 3 ? { event: 'impact' } : {}),
        })),
      };
    } else {
      const heavy = [5, 13, 14, 15].includes(i);
      const ms = heavy ? [65, 70, 75, 80, 85, 90, 95, 120] : [50, 55, 60, 65, 65, 70, 75, 90];
      unit.clips.down = {
        loop: false,
        holdLastFrame: true,
        frames: Array.from({ length: 8 }, (_, cell) => ({
          sprite: 'enemies/' + rel,
          cell,
          ms: ms[cell],
          ...(cell === 5 ? { event: 'down' } : {}),
          ...(cell === 7 ? { event: 'animation_end' } : {}),
        })),
      };
    }
  }
}

fs.writeFileSync(manifestPath, JSON.stringify(json, null, 2) + '\n');
console.log(`Built ${atlasReport.length} articulated action atlases (224 frames), total ${(totalBytes / 1024).toFixed(1)} KB`);
