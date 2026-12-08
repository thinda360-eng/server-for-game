'use strict';

// ============================================================================
// config.js
// ----------------------------------------------------------------------------
// Eh file SIRF numbers te settings rakhti hai. Logic ethe nahi hai.
// Kyun? Kyunki jeh tusi port badalna chahnde ho, ya health/damage tweak karna
// chahnde ho, taan tuhanu 5 files vich numbers labhna na pave. Ikko jagah badlo,
// poora server nava behaviour use karega.
// ============================================================================

const config = {
  // Server kis port te sunega. Game client ise port te connect karega.
  PORT: 7777,

  // Ik room vich maximum kitne players bait sakde han (game da UI vi 4 boxes
  // dikhaunda hai, is layi dono paase same number hona zaroori hai).
  MAX_PLAYERS_PER_ROOM: 4,

  // Server kitni vaar per second players da state (health, position) bhejda hai.
  // 20 da matlab har 50ms baad. Zyada = smooth par traffic zyada.
  TICK_RATE: 20,

  // Room code kinne characters da hovega. AB12 = 4 characters.
  ROOM_CODE_LENGTH: 4,

  // Room code layi alphabet. 0/O te 1/I hataa ditte ne kyunki confuse hunde
  // han te player galti naal wrong code type kar dinda hai.
  ROOM_CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',

  // Player name di maximum length. Is toon wadha name kat ditta janda hai.
  MAX_NAME_LENGTH: 16,

  // ---------------------------------------------------------------
  // Gameplay numbers (client di config.h naal match karde han)
  // ---------------------------------------------------------------

  // Har player di total health.
  PLAYER_MAX_HP: 100,

  // Ik bullet kitni damage karda hai. 4 bullets = 100 damage = death.
  BULLET_DAMAGE: 25,

  // Marde toon baad kitne seconds baad respawn hovega.
  RESPAWN_SECONDS: 3,

  // Kitne kills te match khatam ho javega (winner announce hovega).
  WIN_KILLS: 10,

  // Server-side shot rate limit (milliseconds). Ik player itne time vich
  // sirf ik shot bhej sakda hai. Eh spam/cheat nu rokda hai.
  MIN_SHOT_INTERVAL_MS: 120,

  // Map da size. Client da arena vi 900x550 hai.
  WORLD_WIDTH: 900,
  WORLD_HEIGHT: 550,

  // Player body da size (client config.h naal same).
  PLAYER_WIDTH: 32,
  PLAYER_HEIGHT: 44,

  // Player position server kinne door tak accept karega. Eh safety clamp hai
  // taan jo koi buggy client player nu map toon bahar na bhej de.
  WORLD_MARGIN: 120,

  // Char spawn points. SPAWNS[0] = Player 1, SPAWNS[1] = Player 2, etc.
  // Eh values client de arena.c vich ARENA_SPAWNS naal EXACT match kardiyan
  // han. Jeh tusi ethe badlo, client vich vi badlo.
  // x/y = player body de top-left corner di position.
  SPAWNS: [
    { x: 70,  y: 376 }, // Player 1 - Left Side (main floor te)
    { x: 798, y: 376 }, // Player 2 - Right Side (main floor te)
    { x: 200, y: 266 }, // Player 3 - Upper Platform (left platform te)
    { x: 670, y: 266 }  // Player 4 - Upper Platform (right platform te)
  ],

  // Ik WebSocket message maximum kitna bada ho sakda hai. Is toon wadha
  // message aaya taan server ignore kar dinda hai (memory attack toon bachav).
  MAX_MESSAGE_BYTES: 4096,

  // Kitne milliseconds tak dead connection detect karan layi ping bhejni hai.
  HEARTBEAT_MS: 30000
};

module.exports = config;
