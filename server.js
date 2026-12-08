'use strict';

// ============================================================================
// server.js
// ----------------------------------------------------------------------------
// Eh poore multiplayer server da entry point hai.
//
// Server da kaam:
//   1. Port open karna te players da wait karna.
//   2. Har WebSocket message nu padhna (hello, create_room, input, shoot ...).
//   3. Sahi module nu kaam dena (rooms.js / players.js).
//   4. Har tick te players nu latest snapshot bhejna.
//
// Server gameplay nu POORA simulate nahi karda. Eh jaan boojh ke simple hai:
//   - Movement/physics client karda hai, te apni position server nu bhejda hai.
//   - Health, death, respawn, winner server karda hai (authoritative).
//
// Kyun aisa? Kyunki seekhna asaan rehnda hai. Peer-to-peer physics + server
// authority da mix ik beginner layi readable hai. Future vich tusi poori
// server-side simulation vi kar sakde ho (README vich samjhaya hai).
// ============================================================================

const http = require('http');
const { WebSocketServer } = require('ws');

const config = require('./config');
const { MessageTypes, decode, sanitizeName, normalizeRoomCode } = require('./protocol');
const { Player } = require('./players');
const { RoomManager } = require('./rooms');

// Saare connected players. Key = player id, value = Player object.
// Eh Map sirf "kaun online hai" layi hai. Kaun kis room vich hai, eh
// Player.room te Room.players dassde han.
const players = new Map();

// Saare rooms da manager. Ethe room create/join/leave/tick da kaam hunda hai.
const roomManager = new RoomManager();

// ----------------------------------------------------------------------------
// HTTP server + WebSocket server
// ----------------------------------------------------------------------------
// HTTP server sirf status page layi hai. Browser vich http://localhost:7777
// kholo taan pata chalega server chal reha hai. WebSocket usi server te
// attach hunda hai, taan jo ik hi port use hove.
const httpServer = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(
    'Server Manage is running!\n' +
    `Players online: ${players.size}\n` +
    `Active rooms: ${roomManager.rooms.size}\n`
  );
});

const wss = new WebSocketServer({ server: httpServer });

// ----------------------------------------------------------------------------
// Chhoti helpers
// ----------------------------------------------------------------------------

// Ik player nu friendly error bhejo. Client ise screen te dikha sakda hai.
function sendError(player, message) {
  player.send(MessageTypes.ERROR, { message });
}

// Log likho taan jo terminal te pata lage ki ho ki reha hai. Beginner layi
// logs bohat zaroori han: "server sun reha hai? player aaya? room banya?"
function log(...args) {
  const time = new Date().toLocaleTimeString();
  console.log(`[${time}]`, ...args);
}

// ----------------------------------------------------------------------------
// Naya connection
// ----------------------------------------------------------------------------
wss.on('connection', (socket, request) => {
  const player = new Player(socket);
  players.set(player.id, player);

  const ip = request.socket.remoteAddress || 'unknown';
  log(`Player #${player.id} connected from ${ip}. Online: ${players.size}`);

  // Heartbeat: dead connections nu detect karan layi. Agar client ne ping da
  // jawab nahi ditta, server connection band kar dinda hai.
  socket.isAlive = true;
  socket.on('pong', () => {
    socket.isAlive = true;
  });

  // Har message ethe aunda hai. Eh function message nu sahi jagah bhejda hai.
  socket.on('message', (raw) => {
    const msg = decode(raw);

    // Kharab / bohat bada / invalid JSON message: chup chhap ignore karo.
    // Server crash nahi hona chahida sirf ghalat message naal.
    if (!msg) return;

    try {
      handleMessage(player, msg);
    } catch (err) {
      // Koi bhi unexpected bug aave taan server zinda rahe, sirf log karo.
      console.error(`Error while handling message from player #${player.id}:`, err);
      sendError(player, 'Server error. Please try again.');
    }
  });

  // Connection band. Player nu room toon kaddo, baaki players nu batao, te
  // online list toon hatao.
  socket.on('close', () => {
    player.markDisconnected();
    roomManager.leaveRoom(player);
    players.delete(player.id);
    log(`Player #${player.id} (${player.name}) disconnected. Online: ${players.size}`);
  });

  socket.on('error', (err) => {
    log(`Socket error for player #${player.id}:`, err.message);
  });
});

// ----------------------------------------------------------------------------
// Message router
// ----------------------------------------------------------------------------
// Har message da "type" dekh ke sahi kaam karo. Eh switch hi poora server
// protocol hai - ethe toon pata chalta hai kaunsi cheez allowed hai.
function handleMessage(player, msg) {
  switch (msg.type) {

    // ------------------------------------------------------------------
    // Identity
    // ------------------------------------------------------------------
    case MessageTypes.HELLO: {
      player.name = sanitizeName(msg.name);
      player.send(MessageTypes.WELCOME, {
        playerId: player.id,
        name: player.name
      });
      log(`Player #${player.id} is now "${player.name}"`);
      break;
    }

    // ------------------------------------------------------------------
    // Rooms
    // ------------------------------------------------------------------
    case MessageTypes.CREATE_ROOM: {
      if (player.room) {
        sendError(player, 'You are already in a room. Leave it first.');
        break;
      }

      const result = roomManager.createRoom(player);
      if (result.error) {
        sendError(player, result.error);
        break;
      }

      log(`Player #${player.id} created room ${result.room.code}`);
      break;
    }

    case MessageTypes.JOIN_ROOM: {
      if (player.room) {
        sendError(player, 'You are already in a room. Leave it first.');
        break;
      }

      const code = normalizeRoomCode(msg.code);
      if (!code) {
        sendError(player, 'Room code must be 4 letters/numbers (Example: AB12).');
        break;
      }

      const result = roomManager.joinRoom(code, player);
      if (result.error) {
        sendError(player, result.error);
        break;
      }

      log(`Player #${player.id} joined room ${code}`);
      break;
    }

    case MessageTypes.LEAVE_ROOM: {
      roomManager.leaveRoom(player);
      break;
    }

    // ------------------------------------------------------------------
    // Lobby actions (sirf host)
    // ------------------------------------------------------------------
    case MessageTypes.START_GAME: {
      const room = player.room;
      if (!room) {
        sendError(player, 'You are not in a room.');
        break;
      }
      if (room.hostId !== player.id) {
        sendError(player, 'Only the host can start the game.');
        break;
      }
      if (room.started && !room.matchOver) {
        sendError(player, 'The game has already started.');
        break;
      }
      if (room.players.size === 0) {
        sendError(player, 'Room is empty.');
        break;
      }

      room.startMatch();
      log(`Room ${room.code} started by host #${player.id} (${room.players.size} players)`);
      break;
    }

    case MessageTypes.KICK: {
      const room = player.room;
      if (!room) {
        sendError(player, 'You are not in a room.');
        break;
      }
      if (room.hostId !== player.id) {
        sendError(player, 'Only the host can kick players.');
        break;
      }

      const targetId = Number(msg.playerId);
      if (!Number.isInteger(targetId) || targetId === player.id) {
        sendError(player, 'Invalid player to kick.');
        break;
      }

      const target = room.players.get(targetId);
      if (!target) {
        sendError(player, 'That player is not in your room.');
        break;
      }

      // Player nu room toon kaddo, ohnu reason batao, baaki nu lobby bhejo.
      room.remove(targetId);
      target.room = null;
      target.send(MessageTypes.KICKED, { reason: 'The host removed you from the room.' });
      room.broadcast(MessageTypes.PLAYER_LEFT, { playerId: targetId });
      room.sendLobby();
      log(`Player #${targetId} was kicked from room ${room.code} by host #${player.id}`);
      break;
    }

    case MessageTypes.RETURN_LOBBY: {
      const room = player.room;
      if (!room) {
        sendError(player, 'You are not in a room.');
        break;
      }
      if (room.hostId !== player.id) {
        sendError(player, 'Only the host can return everyone to the lobby.');
        break;
      }

      room.returnToLobby();
      log(`Room ${room.code} returned to lobby by host #${player.id}`);
      break;
    }

    // ------------------------------------------------------------------
    // Gameplay
    // ------------------------------------------------------------------
    case MessageTypes.INPUT: {
      const room = player.room;
      if (!room || !room.started || room.matchOver) break;
      if (!player.alive) break; // dead player di movement ignore karo

      player.applyNetworkState(msg);
      break;
    }

    case MessageTypes.SHOOT: {
      const room = player.room;
      if (!room || !room.started || room.matchOver) break;
      if (!player.alive) break;

      // Shot rate limit. Client normally 0.18s cooldown rakhta hai, par
      // server khud vi check karda hai taan jo koi fast script na chala sake.
      const now = Date.now();
      if (now - player.lastShotAt < config.MIN_SHOT_INTERVAL_MS) break;
      player.lastShotAt = now;

      // Direction normalize karo. Zero vector ho taan right side maan lo.
      let dx = Number(msg.dx);
      let dy = Number(msg.dy);
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
        dx = 1;
        dy = 0;
      }
      const length = Math.hypot(dx, dy);
      if (length < 0.0001) {
        dx = 1;
        dy = 0;
      } else {
        dx /= length;
        dy /= length;
      }

      // Shooter nu chhod ke baaki saare players nu bullet spawn karwao.
      // Shooter ne apni bullet pehla hi locally spawn kar li si, taan
      // duplicate bullet nahi banti.
      const shootPayload = {
        playerId: player.id,
        x: Number(msg.x) || 0,
        y: Number(msg.y) || 0,
        dx,
        dy
      };
      for (const other of room.players.values()) {
        if (other.id !== player.id) {
          other.send(MessageTypes.SHOOT, shootPayload);
        }
      }
      break;
    }

    case MessageTypes.HIT: {
      const room = player.room;
      if (!room || !room.started || room.matchOver) break;

      const targetId = Number(msg.targetId);
      if (!Number.isInteger(targetId)) break;

      room.handleHit(player, targetId, Date.now());
      break;
    }

    case MessageTypes.PING: {
      player.send(MessageTypes.PONG, { time: msg.time || 0 });
      break;
    }

    default:
      // Anjaan message type: ignore. Eh future messages nu backward-compatible
      // rakhda hai (purana server naye message nu ignore kar dinda hai).
      break;
  }
}

// ----------------------------------------------------------------------------
// Tick loop
// ----------------------------------------------------------------------------
// Tick = dil di dhadkan. Har 1/TICK_RATE second te eh chalde hai.
// Kamm: dead players nu respawn karna, te saare players nu snapshot bhejna.
// setInterval da time milliseconds vich hunda hai.
const tickInterval = 1000 / config.TICK_RATE;
setInterval(() => {
  roomManager.tick(Date.now());
}, tickInterval).unref();

// ----------------------------------------------------------------------------
// Heartbeat loop
// ----------------------------------------------------------------------------
// Har 30 seconds te saare sockets nu ping bhejo. Jeh kise ne jawab nahi
// ditta (computer band ho gaya, internet gaya), taan usnu terminate kar do.
const heartbeatInterval = setInterval(() => {
  for (const socket of wss.clients) {
    if (socket.isAlive === false) {
      log('Terminating a dead connection (no heartbeat).');
      socket.terminate();
      continue;
    }
    socket.isAlive = false;
    socket.ping();
  }
}, config.HEARTBEAT_MS);
heartbeatInterval.unref();

// ----------------------------------------------------------------------------
// Server start
// ----------------------------------------------------------------------------
httpServer.listen(config.PORT, () => {
  console.log('');
  console.log('============================================================');
  console.log('  SERVER MANAGE - Multiplayer Server');
  console.log('============================================================');
  console.log(`  Port:          ${config.PORT}`);
  console.log(`  Max players:   ${config.MAX_PLAYERS_PER_ROOM} per room`);
  console.log(`  Tick rate:     ${config.TICK_RATE} snapshots/second`);
  console.log(`  Status page:   http://localhost:${config.PORT}`);
  console.log('');
  console.log('  Waiting for players... (Ctrl+C to stop)');
  console.log('============================================================');
  console.log('');
});

// ----------------------------------------------------------------------------
// Clean shutdown
// ----------------------------------------------------------------------------
// Ctrl+C dabaya taan saaf shut down karo, taan jo port turant free ho jave.
function shutdown(signal) {
  log(`Received ${signal}. Shutting down...`);
  clearInterval(tickInterval);
  clearInterval(heartbeatInterval);
  wss.close();
  httpServer.close(() => {
    log('Server stopped.');
    process.exit(0);
  });

  // Agar 2 second vich server band nahi hoya taan force exit.
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
