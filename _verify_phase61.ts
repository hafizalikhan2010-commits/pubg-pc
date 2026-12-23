import WebSocket from 'ws';
import { ServerPhysicsWorld } from './server/physicsWorld.ts';
import { createBotRuntimeState, stepBotBrain } from './server/botBrain.ts';
import { BOT_DIFFICULTY_PROFILES } from './shared/bots.ts';
import { GRAPHICS_PRESETS } from './shared/graphicsPresets.ts';
import { INITIAL_WORLD_ITEMS, isWeaponItem } from './shared/items.ts';
import { getGroundHeightAt, STATIC_OBSTACLES } from './shared/worldConfig.ts';
import { WEAPON_CATALOG } from './shared/weapons.ts';
import { getAircraftExitWorldPos } from './shared/flightSystem.ts';
import type { NetPlayerState, ServerMessage, WorldItem } from './shared/types.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function runHitboxTests() {
  console.log('\n--- TEST 1: BUG 3 — Segmented Body Hitboxes (Standing & Crouching, Occlusion, Self-Exclude) ---');
  const physics = await ServerPhysicsWorld.create();
  const basePos = { x: 0, y: getGroundHeightAt(0, -10), z: -10 };
  const shooterPos = { x: 0, y: basePos.y, z: -2 };
  physics.addPlayer('shooter', shooterPos);
  physics.addPlayer('target', basePos);

  const testRay = (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, shooterId = 'shooter') => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    return physics.castBulletRay(shooterId, from, { x: dx / len, y: dy / len, z: dz / len }, len + 4);
  };

  // Standing target at (0, basePos.y, -10), yaw = 0 (facing -Z, so +X is target's right, -X is target's left)
  const standOrigin = { x: 0, y: basePos.y + 1.35, z: -2 };
  physics.syncPlayerHitboxes('target', basePos, 0, false);

  const standHead = testRay({ x: 0, y: basePos.y + 1.62, z: -2 }, { x: 0, y: basePos.y + 1.62, z: -10 });
  const standTorso = testRay(standOrigin, { x: 0, y: basePos.y + 1.15, z: -10 });
  const standArmL = testRay({ x: -0.34, y: basePos.y + 1.12, z: -2 }, { x: -0.34, y: basePos.y + 1.12, z: -10 });
  const standArmR = testRay({ x: 0.34, y: basePos.y + 1.12, z: -2 }, { x: 0.34, y: basePos.y + 1.12, z: -10 });
  const standLegL = testRay({ x: -0.14, y: basePos.y + 0.42, z: -2 }, { x: -0.14, y: basePos.y + 0.42, z: -10 });
  const standLegR = testRay({ x: 0.14, y: basePos.y + 0.42, z: -2 }, { x: 0.14, y: basePos.y + 0.42, z: -10 });

  console.log('Standing hits:', {
    head: standHead?.kind,
    torso: standTorso?.kind,
    armL: standArmL?.kind,
    armR: standArmR?.kind,
    legL: standLegL?.kind,
    legR: standLegR?.kind,
  });

  assert(standHead?.kind === 'player_head' && standHead.entityId === 'target', `Expected standing head hit, got ${standHead?.kind}`);
  assert(standTorso?.kind === 'player_body' && standTorso.entityId === 'target', `Expected standing torso hit, got ${standTorso?.kind}`);
  assert(standArmL?.kind === 'player_arm' && standArmL.entityId === 'target', `Expected standing left arm hit, got ${standArmL?.kind}`);
  assert(standArmR?.kind === 'player_arm' && standArmR.entityId === 'target', `Expected standing right arm hit, got ${standArmR?.kind}`);
  assert(standLegL?.kind === 'player_leg' && standLegL.entityId === 'target', `Expected standing left leg hit, got ${standLegL?.kind}`);
  assert(standLegR?.kind === 'player_leg' && standLegR.entityId === 'target', `Expected standing right leg hit, got ${standLegR?.kind}`);

  // Crouching target
  physics.syncPlayerHitboxes('target', basePos, 0, true);
  const crouchHead = testRay({ x: 0, y: basePos.y + 1.18, z: -2 }, { x: 0, y: basePos.y + 1.18, z: -10 });
  const crouchMissAbove = testRay({ x: 0, y: basePos.y + 1.62, z: -2 }, { x: 0, y: basePos.y + 1.62, z: -10 });
  const crouchTorso = testRay({ x: 0, y: basePos.y + 0.80, z: -2 }, { x: 0, y: basePos.y + 0.80, z: -10 });
  const crouchArmR = testRay({ x: 0.34, y: basePos.y + 0.78, z: -2 }, { x: 0.34, y: basePos.y + 0.78, z: -10 });
  const crouchLegL = testRay({ x: -0.14, y: basePos.y + 0.30, z: -2 }, { x: -0.14, y: basePos.y + 0.30, z: -10 });

  console.log('Crouching hits:', {
    head: crouchHead?.kind,
    aboveHead: crouchMissAbove?.kind ?? 'miss',
    torso: crouchTorso?.kind,
    armR: crouchArmR?.kind,
    legL: crouchLegL?.kind,
  });

  assert(crouchHead?.kind === 'player_head', `Expected crouching head hit, got ${crouchHead?.kind}`);
  assert(!crouchMissAbove || crouchMissAbove.entityId !== 'target', 'Ray above crouching head should NOT hit target!');
  assert(crouchTorso?.kind === 'player_body', `Expected crouching torso hit, got ${crouchTorso?.kind}`);
  assert(crouchArmR?.kind === 'player_arm', `Expected crouching arm hit, got ${crouchArmR?.kind}`);
  assert(crouchLegL?.kind === 'player_leg', `Expected crouching leg hit, got ${crouchLegL?.kind}`);

  // Self-exclusion check
  const selfHit = testRay(
    { x: shooterPos.x, y: shooterPos.y + 1.15, z: shooterPos.z },
    { x: shooterPos.x, y: shooterPos.y + 1.15, z: shooterPos.z - 2 },
    'shooter'
  );
  assert(!selfHit || selfHit.entityId !== 'shooter', 'Shooter must not hit own hitboxes');

  // Occlusion check: pick a real wall obstacle and put target behind it
  const wall = STATIC_OBSTACLES.find((o) => o.kind === 'wall' && o.size.x >= 2.5 && o.size.y >= 2.0);
  assert(wall, 'Need a static wall obstacle for occlusion test');
  const behind = { x: wall.position.x, y: getGroundHeightAt(wall.position.x, wall.position.z - 4), z: wall.position.z - 4 };
  const inFront = { x: wall.position.x, y: getGroundHeightAt(wall.position.x, wall.position.z + 4), z: wall.position.z + 4 };
  physics.syncPlayerHitboxes('target', behind, 0, false);
  const occHit = testRay(
    { x: inFront.x, y: behind.y + 1.15, z: inFront.z },
    { x: behind.x, y: behind.y + 1.15, z: behind.z }
  );
  console.log('Occlusion hit behind wall:', wall.id, occHit?.kind, occHit?.entityId);
  assert(occHit && occHit.kind === 'world', `Wall must occlude ray to target, got ${occHit?.kind}`);

  // Verify disabled collider (aircraft/eliminated) is ignored
  physics.setPlayerColliderEnabled('target', false);
  physics.syncPlayerHitboxes('target', basePos, 0, false);
  const disabledHit = testRay(standOrigin, { x: 0, y: basePos.y + 1.15, z: -10 });
  assert(!disabledHit || disabledHit.entityId !== 'target', 'Disabled player hitbox must not register hits');

  console.log('PASS: BUG 3 hitbox tests passed.');
  return physics;
}

async function runBotAiAndBalanceTests(physics: ServerPhysicsWorld) {
  console.log('\n--- TEST 2: BUG 1 & BUG 4 — Bot Movement, Loot, FOV Cone, Bot-vs-Bot Combat & Balanced TTK ---');
  // 2a. Vision cone test: bot facing -Z (yaw = 0), target directly behind at +Z (15m)
  const makeEntity = (id: string, x: number, z: number, yaw: number, isBot: boolean, teamId: string): NetPlayerState => ({
    id,
    callsign: id,
    accentColor: '#ffaa00',
    platform: 'pc',
    isBot,
    teamId,
    position: { x, y: getGroundHeightAt(x, z), z },
    velocity: { x: 0, y: 0, z: 0 },
    yaw,
    pitch: 0,
    grounded: true,
    sprinting: false,
    crouching: false,
    health: 100,
    maxHealth: 100,
    stamina: 100,
    flightPhase: 'ground',
    parachuteOpen: 0,
    altitudeAGL: 0,
    weapons: [{ weaponId: 'kestrel_55', ammoInMag: 30, fireMode: 'auto' }, null],
    activeWeaponSlot: 0,
    isReloading: false,
    reloadEndsAt: null,
    inventory: [{ kind: 'ammo_556', label: '5.56mm', quantity: 90, icon: 'ammo' }],
  });

  // Reset obstacles area cleanly around (10, 10)
  const botBehind = makeEntity('bot_fov', 0, -24, 0, true, 'team_a'); // facing -Z (north)
  const humanBehind = makeEntity('human_rear', 0, -10, Math.PI, false, 'team_h'); // 14m behind bot (+Z)
  physics.addPlayer('bot_fov', botBehind.position);
  physics.addPlayer('human_rear', humanBehind.position);

  let rearShots = 0;
  const brainFov = createBotRuntimeState('bot_fov', botBehind.position, 0, 0, 0);
  const entitiesFov = [
    { id: botBehind.id, state: botBehind, isBot: true },
    { id: humanBehind.id, state: humanBehind, isBot: false },
  ];
  for (let i = 0; i < 60; i++) {
    stepBotBrain(
      brainFov,
      botBehind,
      'normal',
      i / 30,
      1 / 30,
      physics,
      {
        getAllEntities: () => entitiesFov,
        getWorldItems: () => [],
        pickupItem: () => {},
        useItem: () => {},
        switchWeapon: () => {},
        reload: () => {},
        fire: () => {
          rearShots++;
        },
      }
    );
  }
  console.log('Rear target (14m behind facing-away bot) shots fired in 2s:', rearShots, 'behavior:', brainFov.behavior);
  assert(rearShots === 0, 'Unalerted bot MUST NOT shoot a target 14m behind its FOV cone!');
  physics.removePlayer('bot_fov');
  physics.removePlayer('human_rear');

  // 2b. Multi-bot simulation (6 bots on open ground around Crossroad with loot, stepping 20s @ 30Hz)
  const simBots: Array<{ state: NetPlayerState; brain: ReturnType<typeof createBotRuntimeState>; startX: number; startZ: number; dirChanges: number; lastMoveAngle: number | null; pickedUp: number; shotsFired: number }> = [];
  const simItems: WorldItem[] = [
    { id: 'sim_w1', kind: 'weapon_kestrel', position: { x: 8, y: getGroundHeightAt(8, 22), z: 22 }, quantity: 1 },
    { id: 'sim_w2', kind: 'weapon_vortex', position: { x: -8, y: getGroundHeightAt(-8, 22), z: 22 }, quantity: 1 },
    { id: 'sim_w3', kind: 'weapon_kestrel', position: { x: 18, y: getGroundHeightAt(18, 28), z: 28 }, quantity: 1 },
    { id: 'sim_w4', kind: 'weapon_vortex', position: { x: -18, y: getGroundHeightAt(-18, 28), z: 28 }, quantity: 1 },
  ];
  const simStartCoords = [
    { x: 6, z: 24, yaw: 0.4, team: 't1' },
    { x: -6, z: 24, yaw: -0.4, team: 't2' },
    { x: 16, z: 30, yaw: 0.9, team: 't3' },
    { x: -16, z: 30, yaw: -0.9, team: 't4' },
    { x: 0, z: 42, yaw: 0, team: 't5' },
    { x: 10, z: 48, yaw: 0.2, team: 't6' },
  ];
  let totalBotShots = 0;
  let totalBotPickups = 0;
  let totalBotHits = 0;

  simStartCoords.forEach((c, idx) => {
    const id = `sim_bot_${idx}`;
    const s = makeEntity(id, c.x, c.z, c.yaw, true, c.team);
    s.weapons = [null, null];
    s.inventory = [];
    physics.addPlayer(id, s.position);
    const b = createBotRuntimeState(id, s.position, c.yaw, 0, idx * 0.04);
    simBots.push({ state: s, brain: b, startX: c.x, startZ: c.z, dirChanges: 0, lastMoveAngle: null, pickedUp: 0, shotsFired: 0 });
  });

  const simDt = 1 / 30;
  for (let tick = 0; tick < 600; tick++) {
    const nowSec = tick * simDt;
    const allViews = simBots.map((b) => ({ id: b.state.id, state: b.state, isBot: true }));
    for (const bot of simBots) {
      if (bot.state.health <= 0) continue;
      const input = stepBotBrain(bot.brain, bot.state, 'normal', nowSec, simDt, physics, {
        getAllEntities: () => allViews,
        getWorldItems: () => simItems,
        pickupItem: (botId, itemId) => {
          const idx = simItems.findIndex((i) => i.id === itemId);
          if (idx === -1) return;
          const item = simItems[idx];
          simItems.splice(idx, 1);
          if (item.kind === 'weapon_kestrel') {
            bot.state.weapons[0] = { weaponId: 'kestrel_55', ammoInMag: 30, fireMode: 'auto' };
            bot.state.inventory.push({ kind: 'ammo_556', label: '5.56mm', quantity: 60, icon: 'ammo' });
          } else if (item.kind === 'weapon_vortex') {
            bot.state.weapons[0] = { weaponId: 'vortex_9', ammoInMag: 32, fireMode: 'auto' };
            bot.state.inventory.push({ kind: 'ammo_9mm', label: '9mm', quantity: 64, icon: 'ammo' });
          }
          bot.pickedUp++;
          totalBotPickups++;
        },
        useItem: () => {},
        switchWeapon: (id, slot) => {
          bot.state.activeWeaponSlot = slot;
        },
        reload: () => {
          const w = bot.state.weapons[bot.state.activeWeaponSlot];
          if (w) w.ammoInMag = WEAPON_CATALOG[w.weaponId].magSize;
        },
        fire: (botId, yaw, pitch) => {
          const w = bot.state.weapons[bot.state.activeWeaponSlot];
          if (!w || w.ammoInMag <= 0) return;
          w.ammoInMag--;
          bot.shotsFired++;
          totalBotShots++;
          const dir = {
            x: -Math.sin(yaw) * Math.cos(pitch),
            y: Math.sin(pitch),
            z: -Math.cos(yaw) * Math.cos(pitch),
          };
          const hit = physics.castBulletRay(botId, { x: bot.state.position.x, y: bot.state.position.y + 1.5, z: bot.state.position.z }, dir, 90);
          if (hit?.entityId) {
            const target = simBots.find((t) => t.state.id === hit.entityId);
            if (target && target.state.health > 0) {
              target.state.health = Math.max(0, target.state.health - 12);
              totalBotHits++;
            }
          }
        },
      });
      if (input) {
        const res = physics.stepPlayer(bot.state.id, input, bot.state.grounded, bot.state.crouching, simDt);
        bot.state.position = res.position;
        bot.state.velocity = res.velocity;
        bot.state.grounded = res.grounded;
        bot.state.yaw = input.yaw;
        bot.state.pitch = input.pitch;
        const speed = Math.hypot(res.velocity.x, res.velocity.z);
        if (speed > 0.6) {
          const ang = Math.atan2(res.velocity.x, res.velocity.z);
          if (bot.lastMoveAngle !== null) {
            let diff = Math.abs(ang - bot.lastMoveAngle);
            if (diff > Math.PI) diff = Math.PI * 2 - diff;
            if (diff > 1.8) bot.dirChanges++; // harsh reversal (>103 deg)
          }
          bot.lastMoveAngle = ang;
        }
      }
    }
  }

  const displacements = simBots.map((b) => Math.hypot(b.state.position.x - b.startX, b.state.position.z - b.startZ));
  const maxReversals = Math.max(...simBots.map((b) => b.dirChanges));
  console.log('20s bot sim:', {
    displacements: displacements.map((d) => Number(d.toFixed(1))),
    maxHarshReversals: maxReversals,
    totalBotPickups,
    totalBotShots,
    totalBotHits,
    survivors: simBots.filter((b) => b.state.health > 0).length,
  });

  assert(displacements.every((d) => d > 4.0), `Every bot should move meaningfully (>4m), got ${displacements.map((d) => d.toFixed(1))}`);
  assert(totalBotPickups >= 3, `Expected unarmed bots to loot nearby weapons, got ${totalBotPickups}`);
  assert(totalBotShots > 0, `Expected bot-vs-bot combat shots after looting, got ${totalBotShots}`);
  assert(maxReversals < 15, `Bots appear to be oscillating (harsh reversals=${maxReversals})`);

  // 2c. Balanced TTK estimate check on BOT_DIFFICULTY_PROFILES
  const normalProfile = BOT_DIFFICULTY_PROFILES.normal;
  const kestrel = WEAPON_CATALOG.kestrel_55;
  const dmgPerBotBodyShot = kestrel.damageBody * normalProfile.damageMult;
  const shotsToKill100Hp = Math.ceil(100 / dmgPerBotBodyShot);
  const theoreticalMinTtk = normalProfile.reactionMinSec + (shotsToKill100Hp - 1) * kestrel.fireInterval * normalProfile.fireCadenceScale;
  console.log('Normal bot balance:', {
    visionFovDeg: normalProfile.visionFovDeg,
    reactionSec: `${normalProfile.reactionMinSec}-${normalProfile.reactionMaxSec}`,
    firstShotMissDeg: normalProfile.firstShotMissDeg,
    aimErrorDeg: normalProfile.aimErrorDeg,
    dmgPerBodyShot: Number(dmgPerBotBodyShot.toFixed(1)),
    shotsToKill100Hp,
    theoreticalMinTtkSec: Number(theoreticalMinTtk.toFixed(2)),
  });
  assert(theoreticalMinTtk > 1.2, `Normal bot theoretical min TTK too fast: ${theoreticalMinTtk}`);
  assert(normalProfile.visionFovDeg <= 145, 'Bot FOV should be forward cone, not 360°');

  // Cleanup sim players
  for (const b of simBots) physics.removePlayer(b.state.id);
  console.log('PASS: BUG 1 & BUG 4 bot AI and balance tests passed.');
}

async function runGraphicsPresetAndLootChecks() {
  console.log('\n--- TEST 3: BUG 5 Graphics Presets & BUG 2 World Loot Distribution ---');
  const keys = Object.keys(GRAPHICS_PRESETS).sort();
  console.log('Preset keys:', keys);
  assert(keys.length === 3 && keys[0] === 'high' && keys[1] === 'low' && keys[2] === 'ultra', `Expected low/high/ultra presets, got ${keys}`);
  const low = GRAPHICS_PRESETS.low;
  const high = GRAPHICS_PRESETS.high;
  const ultra = GRAPHICS_PRESETS.ultra;
  assert(low.textureSize <= 512 && high.textureSize <= 512 && ultra.textureSize <= 512, 'textureSize must stay <= 512');
  assert(low.maxPixelRatio <= high.maxPixelRatio && high.maxPixelRatio <= ultra.maxPixelRatio, 'pixelRatio must progress monotonically');
  assert(low.shadowMapSize < high.shadowMapSize && high.shadowMapSize < ultra.shadowMapSize, 'shadowMapSize must progress monotonically');
  assert(low.fogFar < high.fogFar && high.fogFar < ultra.fogFar, 'fogFar must progress monotonically');
  assert(low.farClip < high.farClip && high.farClip < ultra.farClip, 'farClip must progress monotonically');
  assert(low.grassDensity < high.grassDensity && high.grassDensity < ultra.grassDensity, 'grassDensity must progress monotonically');
  assert(low.foliageDensity < high.foliageDensity && high.foliageDensity < ultra.foliageDensity, 'foliageDensity must progress monotonically');
  assert(low.cloudLayers <= high.cloudLayers && high.cloudLayers <= ultra.cloudLayers, 'cloudLayers must progress monotonically');

  const weaponSpawns = INITIAL_WORLD_ITEMS.filter((i) => isWeaponItem(i.kind));
  console.log('Initial world loot:', { total: INITIAL_WORLD_ITEMS.length, weapons: weaponSpawns.length });
  assert(weaponSpawns.length >= 20, `Expected plentiful world weapon spawns across POIs, got ${weaponSpawns.length}`);
  console.log('PASS: BUG 5 preset bounds & loot distribution checks passed.');
}

async function runLiveWsAndPhase6Regression() {
  console.log('\n--- TEST 4: Live WS — BUG 2 Empty Start/Respawn/Pickup & Phase 6 Aircraft/Parachute/Land Regression ---');
  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:3000/ws');
    let myId = '';
    let latestState: ServerMessage | null = null;
    let worldItems: WorldItem[] = [];
    let phase = 'wait_welcome';
    let jumpAttempted = false;
    let deployAttempted = false;
    let respawnChecked = false;
    let pickupChecked = false;
    let sprintStartPos: { x: number; z: number } | null = null;
    let inputSeq = 0;

    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`WS regression timed out at phase=${phase}`));
    }, 22000);

    const finish = (err?: Error) => {
      clearTimeout(timer);
      ws.close();
      if (err) reject(err);
      else resolve();
    };

    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'client:join', callsign: 'TestRunner', platform: 'pc' }));
    });

    ws.on('error', (err) => finish(err));

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as ServerMessage;
      latestState = msg;
      try {
        if (msg.type === 'server:welcome') {
          myId = msg.playerId;
          worldItems = msg.worldItems;
          const me = msg.players.find((p) => p.id === myId);
          const bots = msg.players.filter((p) => p.isBot);
          assert(me, 'Local player missing in welcome');
          assert(me.weapons[0] === null && me.weapons[1] === null, `Human started with weapons: ${JSON.stringify(me.weapons)}`);
          assert(me.inventory.length === 0, `Human started with inventory: ${JSON.stringify(me.inventory)}`);
          assert(bots.length > 0, 'Expected active bots on server');
          const armedBotsOnSpawn = bots.filter((b) => b.weapons[0] !== null || b.weapons[1] !== null || b.inventory.length > 0);
          console.log('Welcome check:', {
            myFlightPhase: me.flightPhase,
            myWeapons: me.weapons,
            myInv: me.inventory.length,
            botCount: bots.length,
            armedBotsOnSpawn: armedBotsOnSpawn.length,
            aircraftActive: msg.aircraft?.active,
            worldItems: msg.worldItems.length,
          });
          assert(armedBotsOnSpawn.length === 0, `Bots should start empty, found ${armedBotsOnSpawn.length} armed`);
          assert(msg.aircraft?.active === true, 'Expected active aircraft on Phase 6 join');
          assert(me.flightPhase === 'aircraft', `Expected initial flightPhase=aircraft, got ${me.flightPhase}`);
          phase = 'wait_jump_window';
        } else if (msg.type === 'server:state') {
          worldItems = msg.worldItems;
          const me = msg.players.find((p) => p.id === myId);
          if (!me) return;

          if (phase === 'wait_jump_window' && msg.aircraft?.active && msg.aircraft.progress >= 0.14 && !jumpAttempted) {
            jumpAttempted = true;
            ws.send(JSON.stringify({ type: 'client:jumpAircraft' }));
            phase = 'verify_freefall';
          } else if (phase === 'verify_freefall' && me.flightPhase === 'freefall') {
            console.log('Phase 6 freefall verified:', { altAGL: Number((me.altitudeAGL ?? 0).toFixed(1)) });
            if (!deployAttempted && (me.altitudeAGL ?? 999) >= 18) {
              deployAttempted = true;
              ws.send(JSON.stringify({ type: 'client:deployParachute' }));
              phase = 'verify_parachute';
            }
          } else if (phase === 'verify_parachute' && me.flightPhase === 'parachute') {
            console.log('Phase 6 parachute verified:', { open: Number((me.parachuteOpen ?? 0).toFixed(2)), altAGL: Number((me.altitudeAGL ?? 0).toFixed(1)) });
            // Test respawn resets to ground with empty inventory & weapons!
            ws.send(JSON.stringify({ type: 'client:respawn' }));
            phase = 'verify_respawn';
          } else if (phase === 'verify_respawn' && me.flightPhase === 'ground' && !respawnChecked) {
            respawnChecked = true;
            assert(me.weapons[0] === null && me.weapons[1] === null, 'Respawn must clear weapons');
            assert(me.inventory.length === 0, 'Respawn must clear inventory');
            sprintStartPos = { x: me.position.x, z: me.position.z };
            console.log('Respawn empty loadout verified! Testing sprint movement...');
            phase = 'verify_sprint';
          } else if (phase === 'verify_sprint' && sprintStartPos) {
            ws.send(
              JSON.stringify({
                type: 'client:input',
                input: {
                  seq: ++inputSeq,
                  dt: 1 / 30,
                  moveX: 0,
                  moveZ: 1,
                  yaw: 0,
                  pitch: 0,
                  jump: false,
                  sprint: true,
                  crouch: false,
                },
              })
            );
            const moved = Math.hypot(me.position.x - sprintStartPos.x, me.position.z - sprintStartPos.z);
            if (moved >= 1.5) {
              console.log('Sprint regression verified! Moved:', Number(moved.toFixed(2)), 'm');
              // Confirm server rejects pickup when far away from items
              const farWeapon = worldItems.find((i) => isWeaponItem(i.kind));
              if (farWeapon && !pickupChecked) {
                pickupChecked = true;
                ws.send(JSON.stringify({ type: 'client:pickup', itemId: farWeapon.id }));
                phase = 'verify_pickup_distance_guard';
                setTimeout(() => {
                  finish();
                }, 400);
              } else {
                finish();
              }
            }
          } else if (phase === 'verify_pickup_distance_guard') {
            assert(me.weapons[0] === null && me.weapons[1] === null, 'Server must reject pickup beyond pickup radius');
          }
        }
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
  console.log('PASS: Live WS BUG 2 & Phase 6 regression checks passed.');
}

async function main() {
  const physics = await runHitboxTests();
  await runBotAiAndBalanceTests(physics);
  await runGraphicsPresetAndLootChecks();
  await runLiveWsAndPhase6Regression();
  console.log('\nALL PHASE 6.1 AUTOMATED VERIFICATION SUITES PASSED!');
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
