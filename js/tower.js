/* ============================================================
   Aetherholm — tower.js
   THE TOWER OF DOOM: a rhythm-aim boss gauntlet.
   A dark tower at the SOUTH end of the kingsroad. Inside, the
   HERO alone faces a boss: hit squares appear on a grid at a
   set BPM in linear sweeps (and occasional triples). Click them
   (mouse or Z/X over the square) as their approach ring closes.
   On-time hits deal more damage; misses wound the hero — he CAN
   die (10 minutes, same as a Rift defeat). Every floor slightly
   raises BPM & approach rate and shrinks the squares.
   Rewards scale with the floor. Floors reset on Ascension.
   ============================================================ */

'use strict';

/* ---------------- tuning ---------------- */

const TOWER_GATE_TILE = [80, 116];     // south end of the vertical kingsroad
const TW_COLS = 6, TW_ROWS = 4;        // note grid
const TW_WIN = { perfect: 0.09, great: 0.18, ok: 0.28 }; // timing windows (s)
const TW_DMG_MULT = { perfect: 4, great: 2, ok: 1 };
const TW_MISS_HP = 0.12;               // a miss costs 12% of the hero's max HP
const TW_TRIPLE_CHANCE = 0.15;         // chance a step becomes a 3-note burst
const TW_NOTES_TO_KILL = 35;           // ~notes of GREAT damage to fell floor-1 boss

/* per-floor difficulty: each boss is VERY slightly meaner */
function towerParams(floorN) {
  return {
    bpm: Math.min(220, 88 + 2.5 * (floorN - 1)),
    approach: Math.max(0.45, 1.5 - 0.022 * (floorN - 1)),
    size: Math.max(26, 64 - 1.1 * (floorN - 1)),
  };
}

function towerBoss(floorN, clickDmg) {
  const type = BOSS_TYPES[(floorN - 1) % BOSS_TYPES.length];
  return {
    name: type.name + ' — Floor ' + floorN,
    sprite: type.sprite,
    hp: Math.ceil(clickDmg * TW_DMG_MULT.great * (TW_NOTES_TO_KILL + 2 * (floorN - 1))),
  };
}

/* ---------------- state ---------------- */

function towerEnsure(s) {
  if (!s.tower) s.tower = {};
  const t = s.tower;
  if (t.floor === undefined) t.floor = 0;   // floors cleared this ascension
  if (t.best === undefined) t.best = 0;
  if (t.wins === undefined) t.wins = 0;
  if (t.losses === undefined) t.losses = 0;
  return s;
}

function towerFloorN() { return state.tower.floor + 1; }

/* ---------------- modal plumbing ---------------- */

let twr = null;          // live fight
let towerScreen = 'lobby';

function openTower() {
  towerEnsure(state);
  portalEnsure(state); // hero death is shared with the Rift
  showTowerScreen('lobby');
  $('tower-modal').classList.remove('hidden');
}

function closeTower() {
  if (twr && !twr.over) { towerAbort(); return; }
  twStopFight();
  $('tower-modal').classList.add('hidden');
  if (typeof save === 'function') save();
}

function twStopFight() {
  if (twr && twr.raf) cancelAnimationFrame(twr.raf);
  twr = null;
}

function showTowerScreen(name) {
  towerScreen = name;
  for (const id of ['tower-lobby', 'tower-play', 'tower-result'])
    $(id).classList.toggle('hidden', id !== 'tower-' + name);
  $('tower-title').textContent = 'THE TOWER OF DOOM — FLOOR ' + towerFloorN() +
    (state.tower.best > 0 ? '  (BEST: ' + state.tower.best + ')' : '');
  if (name === 'lobby') renderTowerLobby();
}

/* ---------------- lobby ---------------- */

function renderTowerLobby() {
  const box = $('tower-lobby');
  box.innerHTML = '';
  const floorN = towerFloorN();
  const par = towerParams(floorN);
  const clickDmg = Math.max(1, C ? C.click : 1);
  const boss = towerBoss(floorN, clickDmg);
  const heroDead = portalUnitDead('hero');
  const heroHp = portalUnitStats('hero').hp;

  const secB = document.createElement('div');
  secB.className = 'pl-section';
  secB.innerHTML = '<div class="pl-head tw-head">THE FLOOR ' + floorN + ' OVERLORD</div>';
  const bossCard = document.createElement('div');
  bossCard.className = 'tw-bosscard';
  bossCard.appendChild(spriteCanvas(boss.sprite, 6));
  const bi = document.createElement('div');
  bi.className = 'tw-bossinfo';
  bi.innerHTML = '<b>' + boss.name + '</b><br>HP ' + fmt(boss.hp) +
    '<br><span class="dim2">Felled by rhythm alone — only the HERO\'s blade (' + fmt(clickDmg) + ' click damage) counts here.</span>';
  bossCard.appendChild(bi);
  secB.appendChild(bossCard);
  const chips = document.createElement('div');
  chips.className = 'pl-pots';
  chips.innerHTML =
    '<div class="pl-pot" title="Squares spawn on this beat — no music, pure rhythm.">♩ TEMPO: <b>' + par.bpm.toFixed(0) + ' BPM</b></div>' +
    '<div class="pl-pot" title="How long the approach ring takes to close. Lower = faster.">◎ APPROACH: <b>' + par.approach.toFixed(2) + 's</b></div>' +
    '<div class="pl-pot" title="Hit square size. Shrinks each floor.">□ SIZE: <b>' + par.size.toFixed(0) + 'px</b></div>' +
    '<div class="pl-pot" title="Your hero\'s health. Each miss costs ' + (TW_MISS_HP * 100).toFixed(0) + '% of it.">❤ HERO HP: <b>' + fmt(heroHp) + '</b></div>';
  secB.appendChild(chips);
  box.appendChild(secB);

  const secH = document.createElement('div');
  secH.className = 'pl-section';
  secH.innerHTML = '<div class="pl-head tw-head">HOW TO FIGHT</div>' +
    '<div class="pl-note" style="text-align:left">' +
    'Squares appear in lines across the grid, sometimes in quick TRIPLES. ' +
    'Click each one (LEFT MOUSE, or hover + <b>Z</b>/<b>X</b>) exactly when its ring closes.<br>' +
    'PERFECT = x' + TW_DMG_MULT.perfect + ' damage · GREAT = x' + TW_DMG_MULT.great + ' · OK = x' + TW_DMG_MULT.ok +
    ' · MISS = the boss strikes YOU (-' + (TW_MISS_HP * 100).toFixed(0) + '% HP).<br>' +
    'Combos add up to +50% damage. If the hero falls he is DEAD for 10 minutes — in the city too.</div>';
  box.appendChild(secH);

  const secS = document.createElement('div');
  secS.className = 'pl-section';
  secS.style.textAlign = 'center';
  const start = document.createElement('button');
  start.id = 'tw-start';
  start.textContent = heroDead ? 'THE HERO IS DEAD' : '⚔ CLIMB THE TOWER';
  start.disabled = heroDead;
  start.onclick = towerStartFight;
  secS.appendChild(start);
  if (heroDead) {
    const cd = document.createElement('div');
    cd.className = 'pl-note';
    cd.innerHTML = 'He recovers in <b style="color:var(--hp)">' +
      fmtClock(Math.ceil((portalDeadUntil('hero') - Date.now()) / 1000)) + '</b>.';
    secS.appendChild(cd);
  }
  box.appendChild(secS);
}

/* ---------------- fight setup ---------------- */

function towerStartFight() {
  if (portalUnitDead('hero')) return;
  const floorN = towerFloorN();
  const par = towerParams(floorN);
  const clickDmg = Math.max(1, C ? C.click : 1);
  const boss = towerBoss(floorN, clickDmg);
  const heroHp = portalUnitStats('hero').hp;
  twr = {
    floorN, clickDmg,
    bpm: par.bpm, approach: par.approach, size: par.size,
    boss: { ...boss, maxHp: boss.hp },
    hero: { hp: heroHp, maxHp: heroHp },
    queue: [], notes: [],
    gen: { t: par.approach + 0.9 },   // lead-in before the first note
    combo: 0, maxCombo: 0,
    counts: { perfect: 0, great: 0, ok: 0, miss: 0 },
    mouse: { x: 0, y: 0 },
    over: false, t0: performance.now(), raf: 0,
  };
  buildTowerDom();
  showTowerScreen('play');
  twr.raf = requestAnimationFrame(twLoop);
}

function buildTowerDom() {
  const bh = $('tw-bosshud');
  bh.innerHTML = '';
  bh.appendChild(spriteCanvas(twr.boss.sprite, 4));
  const bw = document.createElement('div');
  bw.className = 'tw-hudcol';
  bw.innerHTML = '<div class="tw-hudname">' + twr.boss.name + '</div>' +
    '<div class="tw-bar tw-bosshp"><div></div><span></span></div>';
  bh.appendChild(bw);

  const hh = $('tw-herohud');
  hh.innerHTML = '';
  hh.appendChild(spriteCanvas('hero', 3));
  const hw = document.createElement('div');
  hw.className = 'tw-hudcol';
  hw.innerHTML = '<div class="tw-hudname">Hero Aldric</div>' +
    '<div class="tw-bar tw-herohp"><div></div><span></span></div>';
  hh.appendChild(hw);
  const stats = document.createElement('div');
  stats.className = 'tw-hudstats';
  stats.innerHTML = '<span id="tw-combo">0x</span><span id="tw-acc">100%</span>';
  hh.appendChild(stats);

  const field = $('tw-field');
  field.innerHTML = '';
  field.onmousemove = ev => { if (twr) { twr.mouse.x = ev.clientX; twr.mouse.y = ev.clientY; } };
}

/* ---------------- pattern generation ---------------- */

function towerGenLine() {
  const r = Math.random();
  const cells = [];
  if (r < 0.38) {            // row sweep
    const row = Math.floor(Math.random() * TW_ROWS);
    const dir = Math.random() < 0.5 ? 1 : -1;
    for (let c = dir === 1 ? 0 : TW_COLS - 1; c >= 0 && c < TW_COLS; c += dir) cells.push([c, row]);
  } else if (r < 0.76) {     // column sweep (shorter, so double it across two columns)
    const col = Math.floor(Math.random() * TW_COLS);
    const dir = Math.random() < 0.5 ? 1 : -1;
    for (let rw = dir === 1 ? 0 : TW_ROWS - 1; rw >= 0 && rw < TW_ROWS; rw += dir) cells.push([col, rw]);
    const col2 = (col + 1 + Math.floor(Math.random() * (TW_COLS - 1))) % TW_COLS;
    for (let rw = dir === 1 ? TW_ROWS - 1 : 0; rw >= 0 && rw < TW_ROWS; rw -= dir) cells.push([col2, rw]);
  } else {                   // diagonal walk
    let c = Math.floor(Math.random() * TW_COLS), rw = Math.random() < 0.5 ? 0 : TW_ROWS - 1;
    const dr = rw === 0 ? 1 : -1;
    let dc = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < 6; i++) {
      cells.push([c, rw]);
      rw += dr * (i % 2 ? 0 : 1);
      c += dc;
      if (c < 0 || c >= TW_COLS) { dc = -dc; c += 2 * dc; }
      if (rw < 0) rw = 0; if (rw >= TW_ROWS) rw = TW_ROWS - 1;
    }
  }
  return cells;
}

function towerScheduleMore() {
  const beat = 60 / twr.bpm;
  const line = towerGenLine();
  let i = 0;
  while (i < line.length) {
    if (Math.random() < TW_TRIPLE_CHANCE && i + 2 < line.length) {
      for (let k = 0; k < 3; k++)
        twr.queue.push({ cell: line[i + k], hitT: twr.gen.t + k * beat / 2 });
      i += 3;
      twr.gen.t += beat * 2;
    } else {
      twr.queue.push({ cell: line[i], hitT: twr.gen.t });
      i++;
      twr.gen.t += beat;
    }
  }
}

/* ---------------- note lifecycle ---------------- */

function twNoteXY(cell) {
  return {
    x: 7 + (cell[0] + 0.5) * (86 / TW_COLS),
    y: 8 + (cell[1] + 0.5) * (84 / TW_ROWS),
  };
}

function twSpawnNote(n) {
  const el = document.createElement('div');
  el.className = 'tw-note';
  const p = twNoteXY(n.cell);
  el.style.left = p.x + '%';
  el.style.top = p.y + '%';
  const sq = document.createElement('div');
  sq.className = 'tw-sq';
  sq.style.width = sq.style.height = twr.size + 'px';
  el.appendChild(sq);
  const ring = document.createElement('div');
  ring.className = 'tw-ring';
  ring.style.width = ring.style.height = (twr.size + 8) + 'px';
  el.appendChild(ring);
  el.onmousedown = ev => { ev.preventDefault(); ev.stopPropagation(); towerJudge(n, twNow()); };
  $('tw-field').appendChild(el);
  n.el = el;
  n.ring = ring;
  n.judged = false;
  twr.notes.push(n);
}

function twNow() { return twr ? (performance.now() - twr.t0) / 1000 : 0; }

function twFloat(n, text, cls) {
  const f = document.createElement('span');
  f.className = 'tw-judge ' + cls;
  f.textContent = text;
  f.style.left = n.el.style.left;
  f.style.top = n.el.style.top;
  $('tw-field').appendChild(f);
  setTimeout(() => f.remove(), 700);
}

function twRemoveNote(n) {
  n.judged = true;
  if (n.el) { n.el.remove(); n.el = null; }
}

/* ---------------- judgment & damage ---------------- */

function towerJudge(n, t) {
  if (!twr || twr.over || n.judged) return;
  const dt = t - n.hitT;
  if (dt < -TW_WIN.ok) return;          // way too early: the click whiffs harmlessly
  const adt = Math.abs(dt);
  const j = adt <= TW_WIN.perfect ? 'perfect' : adt <= TW_WIN.great ? 'great' : 'ok';
  twr.counts[j]++;
  twr.combo++;
  if (twr.combo > twr.maxCombo) twr.maxCombo = twr.combo;
  const comboMult = 1 + Math.min(0.5, twr.combo * 0.01);
  const dmg = twr.clickDmg * TW_DMG_MULT[j] * comboMult;
  twr.boss.hp -= dmg;
  twFloat(n, (j === 'perfect' ? 'PERFECT! ' : j === 'great' ? 'GREAT ' : 'OK ') + '-' + fmt(dmg), j);
  twRemoveNote(n);
  if (twr.boss.hp <= 0 && !twr.over) {
    twr.boss.hp = 0;
    twr.over = true;
    setTimeout(towerWin, 500);
  }
}

function towerMiss(n) {
  twr.counts.miss++;
  twr.combo = 0;
  twr.hero.hp -= twr.hero.maxHp * TW_MISS_HP;
  twFloat(n, 'MISS', 'miss');
  twRemoveNote(n);
  $('tw-field').classList.add('hurt');
  setTimeout(() => $('tw-field').classList.remove('hurt'), 180);
  if (twr.hero.hp <= 0 && !twr.over) {
    twr.hero.hp = 0;
    twr.over = true;
    setTimeout(() => towerLose(false), 500);
  }
}

/* Z/X: hit whatever square the cursor is over (earliest one) */
function towerKeyHit() {
  if (!twr || twr.over) return;
  const t = twNow();
  let best = null;
  for (const n of twr.notes) {
    if (n.judged || !n.el) continue;
    const r = n.el.getBoundingClientRect();
    if (twr.mouse.x >= r.left && twr.mouse.x <= r.right &&
        twr.mouse.y >= r.top && twr.mouse.y <= r.bottom) {
      if (!best || n.hitT < best.hitT) best = n;
    }
  }
  if (best) towerJudge(best, t);
}

/* ---------------- frame loop ---------------- */

function towerTick(t) {
  if (!twr || twr.over) return;
  if (twr.queue.length < 6) towerScheduleMore();
  /* spawn notes whose approach window has begun */
  while (twr.queue.length && twr.queue[0].hitT - twr.approach <= t) {
    twSpawnNote(twr.queue.shift());
  }
  /* shrink rings; expire stragglers */
  for (const n of twr.notes) {
    if (n.judged) continue;
    if (t > n.hitT + TW_WIN.ok) { towerMiss(n); continue; }
    if (n.ring) {
      const k = 1 + 1.5 * Math.max(0, (n.hitT - t) / twr.approach);
      n.ring.style.transform = 'translate(-50%, -50%) scale(' + k.toFixed(3) + ')';
      n.ring.style.opacity = Math.min(1, 0.35 + 0.65 * (1 - Math.max(0, (n.hitT - t) / twr.approach)));
    }
  }
  if (twr.notes.length > 60) twr.notes = twr.notes.filter(n => !n.judged);
}

function twUpdateHud() {
  if (!twr) return;
  const b = document.querySelector('.tw-bosshp');
  if (b) {
    b.firstChild.style.width = Math.max(0, twr.boss.hp / twr.boss.maxHp * 100).toFixed(1) + '%';
    b.lastChild.textContent = fmt(Math.max(0, twr.boss.hp)) + ' / ' + fmt(twr.boss.maxHp);
  }
  const h = document.querySelector('.tw-herohp');
  if (h) {
    h.firstChild.style.width = Math.max(0, twr.hero.hp / twr.hero.maxHp * 100).toFixed(1) + '%';
    h.lastChild.textContent = fmt(Math.max(0, twr.hero.hp)) + ' / ' + fmt(twr.hero.maxHp);
  }
  const c = twr.counts;
  const hits = c.perfect + c.great + c.ok;
  const acc = hits + c.miss ? (100 * hits / (hits + c.miss)) : 100;
  const ce = $('tw-combo'), ae = $('tw-acc');
  if (ce) ce.textContent = twr.combo + 'x';
  if (ae) ae.textContent = acc.toFixed(0) + '%';
}

function twLoop() {
  if (!twr || twr.over) return;
  towerTick(twNow());
  twUpdateHud();
  if (twr && !twr.over) twr.raf = requestAnimationFrame(twLoop);
}

/* ---------------- win / lose ---------------- */

function towerWin() {
  const floorN = twr ? twr.floorN : towerFloorN();
  const counts = twr ? twr.counts : { perfect: 0, great: 0, ok: 0, miss: 0 };
  const maxCombo = twr ? twr.maxCombo : 0;
  state.tower.floor++;
  state.tower.wins++;
  if (state.tower.floor > state.tower.best) state.tower.best = state.tower.floor;

  const lines = [];
  const g = Math.pow(ZONE_GOLD_GROWTH, floorN - 1);
  const goldGain = 6 * g * 40 * (C ? C.killMult : 1);
  earnGold(goldGain);
  lines.push('<span class="gold">+' + fmt(goldGain) + ' Gold</span>');
  if (C) {
    const wood = Math.max(10, C.prod.wood * 20), stone = Math.max(10, C.prod.stone * 20);
    state.wood += wood;
    state.stone += stone;
    lines.push('+' + fmt(wood) + ' Wood · +' + fmt(stone) + ' Stone');
  }
  if (Math.random() < Math.min(0.95, 0.6 * (C ? C.dropMult : 1))) {
    const d = rollDrop();
    invAdd(d.t, d.tier, 1, d.a);
    state.stats.itemsFound++;
    lines.push('<span class="item">' + itemName(d.t, d.tier, d.a) + '</span>');
  }
  lines.push('<span class="dim">' + counts.perfect + ' PERFECT · ' + counts.great + ' GREAT · ' +
    counts.ok + ' OK · ' + counts.miss + ' MISS — max combo ' + maxCombo + 'x</span>');

  twStopFight();
  showTowerResult(true, lines);
}

function towerLose(fled) {
  state.tower.losses++;
  /* the hero falls — same 10-minute death as a Rift defeat */
  state.portal.deadUntil.hero = Date.now() + PORTAL_DEATH_MS;
  const lines = [
    fled ? 'You fled the Tower...' : 'The boss strikes the final blow...',
    'Hero Aldric is <b style="color:var(--hp)">DEAD for 10:00</b> — no click damage, no aura, no item bonuses until he recovers.',
  ];
  twStopFight();
  showTowerResult(false, lines);
}

function towerAbort() {
  if (!twr || twr.over) return;
  twr.over = true;
  toast('You fled the Tower — the boss counts it as a kill!');
  towerLose(true);
}

function showTowerResult(won, lines) {
  const box = $('tower-result');
  box.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'pr-title ' + (won ? 'win' : 'lose');
  title.textContent = won ? '♪ FLOOR CLEARED ♪' : '✝ THE HERO FALLS ✝';
  box.appendChild(title);
  const body = document.createElement('div');
  body.className = 'pr-lines';
  body.innerHTML = lines.join('<br>');
  box.appendChild(body);
  const btn = document.createElement('button');
  btn.className = 'pr-btn';
  btn.textContent = 'CONTINUE';
  btn.onclick = () => showTowerScreen('lobby');
  box.appendChild(btn);
  showTowerScreen('result');
  if (typeof save === 'function') save();
}

/* ---------------- the gate on the map ---------------- */

function makeTowerGate() {
  if ($('tower-gate')) return;
  const [tx, ty] = TOWER_GATE_TILE;
  const el = document.createElement('div');
  el.id = 'tower-gate';
  el.style.left = ((tx + 0.5) / MAP_W * 100) + '%';
  el.style.top = ((ty + 1) / MAP_H * 100) + '%';
  el.title = 'The Tower of Doom — rhythm boss gauntlet! (Floor ' + towerFloorN() + ')';
  el.appendChild(spriteCanvas('tower', 3));
  el.onclick = (ev) => { ev.stopPropagation(); if (!mapDragged) openTower(); };
  $('map-world').appendChild(el);
}

/* ---------------- init (after game.js & portal.js) ---------------- */

document.addEventListener('DOMContentLoaded', () => {
  towerEnsure(state);
  makeTowerGate();
  $('close-tower').onclick = closeTower;
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'z' && ev.key !== 'x' && ev.key !== 'Z' && ev.key !== 'X') return;
    if ($('tower-modal').classList.contains('hidden') || towerScreen !== 'play') return;
    ev.preventDefault();
    towerKeyHit();
  });
});
