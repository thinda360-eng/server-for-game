'use strict';

// ============================================================================
// players.js
// ----------------------------------------------------------------------------
// Ik "Player" = ik connected game client.
//
// Eh file jaan boojh ke chhoti rakhi gayi hai. Player ke kol:
//   - socket       (network connection, is naal message bhejde han)
//   - id/name      (identity)
//   - room         (kis room vich hai, ya null)
//   - gameplay     (x, y, hp, alive, kills ...)
//
// Kyun class? Kyunki har player da apna data hunda hai. Class naal Eh data te
// ohde functions ikathe rehnde han, te galti naal ik player da data dooje te
// nahi chadhda.
// ============================================================================

const WebSocket = require('ws');
const config = require('./config');
const { encode } = require('./protocol');

// Har naye player nu unique id milni chahidi hai. Eh counter sirf wadhta hai.
// 1, 2, 3, 4 ... Is layi "playerId" hamesha unique rehnda hai.
let nextPlayerId = 1;

class Player {
  constructor(socket) {
    // Socket = os client naal gall karan da rasta (WebSocket connection).
    this.socket = socket;

    // Unique numeric id. Client nu "welcome" message vich eh milni hai.
    this.id = nextPlayerId++;

    // Default name. Client "hello" bhej ke apna asli naam dassda hai.
    this.name = `Player ${this.id}`;

    // Kis room vich hai? null = haale kise room vich nahi (main menu te hai).
    this.room = null;

    // Room vich uska slot (0..3). Slot toon spawn point decide hunda hai.
    this.slot = 0;

    // Connection status. Disconnect te false ho janda hai.
    this.connected = true;

    // Gameplay state. resetForLobby() initial values bhar dinda hai.
    this.resetForLobby();

    // Aakhri shot da time (milliseconds). Shot spam rokhan layi.
    this.lastShotAt = 0;
  }

  // ---------------------------------------------------------------
  // Gameplay state reset
  // ---------------------------------------------------------------

  // Lobby vich player di state. Match shuru hon teon pehla koi fight nahi.
  // Position sirf placeholder hai; asli position resetForMatch() set karega.
  resetForLobby() {
    this.hp = config.PLAYER_MAX_HP;
    this.alive = true;
    this.kills = 0;
    this.x = config.WORLD_WIDTH / 2;
    this.y = config.WORLD_HEIGHT / 2;
    this.aimX = 1;
    this.aimY = 0;
    this.moving = false;
    this.grounded = false;
    this.respawnAt = 0;
  }

  // Match shuru hunde time har player nu uske slot da spawn point dinda hai.
  // Eh spawn points config.js vich han, te client de arena.c naal match karde
  // han taan jo dono paase same jagah te player khada hove.
  resetForMatch(slot) {
    this.slot = slot;
    const spawn = config.SPAWNS[slot] || config.SPAWNS[0];

    this.hp = config.PLAYER_MAX_HP;
    this.alive = true;
    this.kills = 0;
    this.x = spawn.x;
    this.y = spawn.y;
    this.aimX = 1;
    this.aimY = 0;
    this.moving = false;
    this.grounded = true;
    this.respawnAt = 0;
    this.lastShotAt = 0;
  }

  // Client har frame apni position bhejda hai. Eh function us data nu safely
  // store karda hai. Number nahi hai? Default purani value. Range toon bahar?
  // Clamp. Is toon server crash ya map toon bahar player nahi hunda.
  applyNetworkState(msg) {
    const margin = config.WORLD_MARGIN;

    this.x = clampNumberSafe(msg.x, -margin, config.WORLD_WIDTH + margin, this.x);
    this.y = clampNumberSafe(msg.y, -margin, config.WORLD_HEIGHT + margin, this.y);
    this.aimX = clampNumberSafe(msg.aimX, -1, 1, this.aimX);
    this.aimY = clampNumberSafe(msg.aimY, -1, 1, this.aimY);
    this.moving = Boolean(msg.moving);
    this.grounded = Boolean(msg.grounded);
  }

  // Respawn: health wapas full, player jeevit, apne spawn point te.
  respawn() {
    const spawn = config.SPAWNS[this.slot] || config.SPAWNS[0];
    this.hp = config.PLAYER_MAX_HP;
    this.alive = true;
    this.x = spawn.x;
    this.y = spawn.y;
    this.aimX = 1;
    this.aimY = 0;
    this.moving = false;
    this.grounded = true;
    this.respawnAt = 0;
  }

  // ---------------------------------------------------------------
  // Messages bhejna
  // ---------------------------------------------------------------

  // Ik message is player nu bhejo. Agar socket band ho chuka hai taan chup
  // chhap ignore karo (server crash nahi hona chahida).
  send(type, payload) {
    if (this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(encode(type, payload));
  }

  // ---------------------------------------------------------------
  // Data shapes jo client nu bhejde han
  // ---------------------------------------------------------------

  // Lobby box layi zaroori data. Har player box te ehhi dikhaya janda hai.
  toLobbyInfo() {
    return {
      id: this.id,
      name: this.name,
      connected: this.connected
    };
  }

  // Snapshot = har tick te saare players di latest state. Client ise naal
  // doosre players nu smooth move karwanda hai.
  toSnapshot() {
    return {
      id: this.id,
      name: this.name,
      slot: this.slot,
      x: round2(this.x),
      y: round2(this.y),
      aimX: round2(this.aimX),
      aimY: round2(this.aimY),
      hp: this.hp,
      alive: this.alive,
      kills: this.kills,
      moving: this.moving,
      grounded: this.grounded
    };
  }

  // Match start te ik vaar poori roster bhejni hui taan jo client world bana
  // sake (naam, spawn position, health sab).
  toStartInfo() {
    return this.toSnapshot();
  }

  markDisconnected() {
    this.connected = false;
  }
}

// Chhoti helper: number safely clamp karo. protocol.js wale da simple version
// ethe hai taan jo players.js da import circle na bane.
function clampNumberSafe(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

// Network te 2 decimal kaafi han. Is toon JSON chhota rehnda hai te bandwidth
// bachdi hai. 123.456789 -> 123.46
function round2(value) {
  return Math.round(value * 100) / 100;
}

module.exports = { Player };
