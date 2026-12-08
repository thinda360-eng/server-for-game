'use strict';

// ============================================================================
// rooms.js
// ----------------------------------------------------------------------------
// Eh file multiplayer da dil hai. Ethe pata lagda hai:
//   - kaun kis room vich hai
//   - kaun host hai
//   - match shuru hoya ya nahi
//   - goli kis nu lagi, health kitni bachi
//   - kaun mar gaya te kadon respawn hovega
//   - kaun jeeta
//
// Room = ik chhota "lobby + match". Har room da apna code hunda hai (AB12).
// Ik server te kai rooms ho sakde han, te ohna da data bilkul alag rehnda hai.
// ============================================================================

const config = require('./config');

// Har naye room nu unique code chahida hai. Eh function random code bananda
// hai te RoomManager check karda hai ke oh code pehla toon use nahi hoya.
let nextRoomSerial = 1;

class Room {
  constructor(code, hostId) {
    this.code = code;           // "AB12" warga code
    this.hostId = hostId;       // Host player di id (sirf ohhi start/kick karda)
    this.players = new Map();   // playerId -> Player object
    this.started = false;       // Match chal reha hai?
    this.matchOver = false;     // Match khatam ho chuka hai (winner aa gaya)?
    this.createdAt = Date.now();
  }

  // Kitne players ethe han.
  get count() {
    return this.players.size;
  }

  get isFull() {
    return this.players.size >= config.MAX_PLAYERS_PER_ROOM;
  }

  // Player nu room vich shamil karo. Khali slot labho (0..3).
  // Slot hi decide karda hai ke player kis spawn point te khadega.
  add(player) {
    if (this.isFull) return false;

    const slot = this.findFreeSlot();
    if (slot < 0) return false;

    player.slot = slot;
    player.resetForLobby();
    player.room = this;
    this.players.set(player.id, player);
    return true;
  }

  findFreeSlot() {
    const used = new Set();
    for (const p of this.players.values()) used.add(p.slot);

    for (let slot = 0; slot < config.MAX_PLAYERS_PER_ROOM; slot++) {
      if (!used.has(slot)) return slot;
    }
    return -1;
  }

  // Player nu room toon kaddo. Agar host gaya taan next player host ban janda
  // hai, taan jo room dead na ho jave.
  remove(playerId) {
    const player = this.players.get(playerId);
    if (!player) return null;

    player.room = null;
    this.players.delete(playerId);

    if (this.hostId === playerId && this.players.size > 0) {
      this.hostId = this.players.keys().next().value; // sab toon pehla bacha player
    }
    return player;
  }

  // Room de saare players nu ik message bhejo.
  broadcast(type, payload) {
    for (const player of this.players.values()) {
      player.send(type, payload);
    }
  }

  // Lobby di latest halat sab nu bhejo. Client ise naal 4 boxes bharda hai.
  // "started" bhi bhejde han taan jo client nu pata lage match chal reha hai.
  sendLobby() {
    this.broadcast('lobby', {
      code: this.code,
      hostId: this.hostId,
      started: this.started,
      matchOver: this.matchOver,
      players: Array.from(this.players.values()).map((p) => p.toLobbyInfo())
    });
  }

  // Match shuru karo. Har player nu uske slot da spawn point do, health reset,
  // kills 0, phir "start" message vich poori roster bhejo.
  startMatch() {
    if (this.started && !this.matchOver) return false;
    if (this.players.size === 0) return false;

    this.started = true;
    this.matchOver = false;

    for (const player of this.players.values()) {
      player.resetForMatch(player.slot);
    }

    this.broadcast('start', {
      code: this.code,
      players: Array.from(this.players.values()).map((p) => p.toStartInfo())
    });
    return true;
  }

  // ---------------------------------------------------------------
  // Combat (server authoritative health)
  // ---------------------------------------------------------------
  // "Authoritative" da matlab: health te death da faisla CLIENT nahi karda,
  // server karda hai. Client sirf "meri goli is player nu lagi" dassda hai.
  // Server khud damage laganda hai, khud death te respawn decide karda hai.
  // Eh simple hai te cheating vi thodi mushkil karda hai.
  handleHit(shooter, targetId, now) {
    if (!this.started || this.matchOver) return;
    if (!shooter || !this.players.has(shooter.id)) return;

    const target = this.players.get(targetId);
    if (!target) return;
    if (target.id === shooter.id) return;      // khud nu goli nahi maar sakde
    if (!shooter.alive || !target.alive) return; // dead player fight nahi karda

    // Damage hamesha config toon aunda hai, client toon nahi. Is toon koi
    // "meri goli 999 damage kardi hai" nahi keh sakda.
    target.hp -= config.BULLET_DAMAGE;

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      target.respawnAt = now + config.RESPAWN_SECONDS * 1000;
      shooter.kills += 1;

      this.broadcast('kill', {
        killerId: shooter.id,
        victimId: target.id,
        kills: shooter.kills
      });

      if (shooter.kills >= config.WIN_KILLS) {
        this.endMatch(shooter.id);
      }
    }
  }

  // Dead players jinna da time ho gaya, ohna nu wapas jeevit karo.
  // Eh har server tick te chalda hai (20 vaar per second).
  respawnDead(now) {
    for (const player of this.players.values()) {
      if (!player.alive && player.respawnAt > 0 && now >= player.respawnAt) {
        player.respawn();
      }
    }
  }

  // Har tick te saare players da latest state bhejo. Client ise naal doosre
  // players di position update karda hai.
  broadcastSnapshot() {
    this.broadcast('snapshot', {
      players: Array.from(this.players.values()).map((p) => p.toSnapshot())
    });
  }

  // Match khatam. Ik final snapshot bhejo (taan jo last health state pahunch
  // jave), phir game_over message jis vich winner di id hai.
  endMatch(winnerId) {
    this.matchOver = true;
    this.broadcastSnapshot();
    this.broadcast('game_over', { winnerId });
  }

  // Host "Back to Lobby" dabbda hai taan match reset karo.
  // Players wapas lobby vich, health full, kills 0, lobby dobara bhejo.
  returnToLobby() {
    this.started = false;
    this.matchOver = false;

    for (const player of this.players.values()) {
      player.resetForLobby();
    }
    this.sendLobby();
  }
}

// ============================================================================
// RoomManager
// ----------------------------------------------------------------------------
// Saare rooms da boss. Room banao, room labho, room delete karo.
// Server.js sirf ehde functions call karda hai, taan jo server.js vich room
// logic na ho (eh file alag responsibility hai).
// ============================================================================

class RoomManager {
  constructor() {
    this.rooms = new Map(); // "AB12" -> Room
  }

  // Nava room banao. Host pehla player hunda hai.
  createRoom(host) {
    if (host.room) return { room: null, error: 'You are already in a room.' };

    let code = null;
    // Loop chalde rehnde han jab tak unique code na mil jave. 32^4 = ~1 million
    // codes han, is layi practically ik do try vich hi mil janda hai.
    for (let attempt = 0; attempt < 100; attempt++) {
      code = generateRoomCode();
      if (!this.rooms.has(code)) break;
      code = null;
    }
    if (!code) return { room: null, error: 'Server is busy. Please try again.' };

    const room = new Room(code, host.id);
    if (!room.add(host)) {
      return { room: null, error: 'Could not create the room.' };
    }

    this.rooms.set(code, room);
    room.sendLobby(); // host nu turant lobby dikhao
    return { room, error: null };
  }

  // Code naal room vich shamil ho.
  joinRoom(code, player) {
    if (player.room) return { room: null, error: 'You are already in a room.' };

    const room = this.rooms.get(code);
    if (!room) return { room: null, error: 'Room not found. Check the code.' };
    if (room.started) {
      return { room: null, error: 'That match has already started. Ask the host to return to lobby.' };
    }
    if (room.isFull) return { room: null, error: 'That room is full (4/4).' };

    if (!room.add(player)) {
      return { room: null, error: 'Could not join the room.' };
    }

    room.sendLobby();

    // Requirement: chaar slots bhar jaan te game khud shuru ho jave.
    if (room.isFull) {
      room.startMatch();
    }

    return { room, error: null };
  }

  // Player room toon nikle (Leave button, kick, ya disconnect).
  leaveRoom(player) {
    const room = player.room;
    if (!room) return;

    room.remove(player.id);
    player.room = null;

    if (room.players.size === 0) {
      // Koi nahi bacha taan room vi khatam karo, taan jo memory waste na hove.
      this.rooms.delete(room.code);
      return;
    }

    // Baaki players nu batao ke eh player chala gaya.
    room.broadcast('player_left', { playerId: player.id });
    room.sendLobby();
  }

  // Har server tick te chalao. Sirf chal rahe matches da kaam.
  tick(now) {
    for (const room of this.rooms.values()) {
      if (!room.started || room.matchOver) continue;
      room.respawnDead(now);
      room.broadcastSnapshot();
    }
  }
}

// Random room code banao, example "AB12". config.ROOM_CODE_ALPHABET vicho
// characters chunde han taan jo confusing 0/O/1/I na aayen.
function generateRoomCode() {
  let code = '';
  for (let i = 0; i < config.ROOM_CODE_LENGTH; i++) {
    const index = Math.floor(Math.random() * config.ROOM_CODE_ALPHABET.length);
    code += config.ROOM_CODE_ALPHABET[index];
  }
  return code;
}

module.exports = { Room, RoomManager };
