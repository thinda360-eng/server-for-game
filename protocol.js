'use strict';

// ============================================================================
// protocol.js
// ----------------------------------------------------------------------------
// "Protocol" da matlab: client te server ik dooje nu ki ki messages bhejde han
// te ohna da shape ki hunda hai.
//
// Eh file ethe hai taan jo message names ("hello", "lobby", "snapshot" ...)
// sirf ik jagah likhe hon. Jeh kadi naam badalna hove, ik jagah badlo.
//
// Saari messages JSON text han, example:
//   { "type": "join_room", "code": "AB12" }
// "type" hamesha message da naam dassda hai. Baaki fields us message di detail.
// ============================================================================

const config = require('./config');

// Message names di list. Object.freeze() da matlab: koi galti naal ehna nu
// runtime te badal nahi sakda, taan jo typo toon bachya ja sake.
const MessageTypes = Object.freeze({
  // Client -> Server
  HELLO: 'hello',           // "Mera naam eh hai"
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  LEAVE_ROOM: 'leave_room',
  START_GAME: 'start_game',
  KICK: 'kick',
  INPUT: 'input',           // Meri position / aim / movement
  SHOOT: 'shoot',           // Main goli chalayi
  HIT: 'hit',               // Meri goli kisi nu lagi
  RETURN_LOBBY: 'return_lobby',
  PING: 'ping',

  // Server -> Client
  WELCOME: 'welcome',       // Tera player id eh hai
  ERROR: 'error',           // Kuj galat hoya, message vich reason
  LOBBY: 'lobby',           // Room di latest player list
  START: 'start',           // Match shuru ho gaya
  SNAPSHOT: 'snapshot',     // Saare players di latest state
  KILL: 'kill',             // Ik player mar gaya
  GAME_OVER: 'game_over',   // Match khatam, winner id
  KICKED: 'kicked',
  PLAYER_LEFT: 'player_left',
  PONG: 'pong'
});

// Ik message object nu JSON text banaun layi. JSON.stringify() saare quotes
// te special characters nu safely escape kar dinda hai.
function encode(type, payload) {
  return JSON.stringify(Object.assign({ type }, payload));
}

// Aaya hoya raw WebSocket data nu safe object vich badalda hai.
// Agar data JSON nahi hai, ya bohat bada hai, ya "type" nahi hai -> null.
// null da matlab "eh message valid nahi, ignore karo".
function decode(raw) {
  let text;
  if (typeof raw === 'string') {
    text = raw;
  } else {
    text = raw.toString('utf8');
  }

  if (text.length > config.MAX_MESSAGE_BYTES) return null;

  let msg;
  try {
    msg = JSON.parse(text);
  } catch (err) {
    return null;
  }

  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    return null;
  }
  return msg;
}

// Kya value ik asli number hai? NaN, Infinity, "12" (string) sab reject.
function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

// Number nu safe range vich rakho. Agar value number nahi hai taan fallback
// use karo. Eh client toon aaye kharab data toon bachanda hai.
function clampNumber(value, min, max, fallback) {
  if (!isNumber(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

// Player name saaf karo:
// - sirf string accept karo
// - control characters hatao
// - shuru/ant di spaces trim karo
// - max length tak kato
// - khali name layi "Player" rakho
function sanitizeName(raw) {
  if (typeof raw !== 'string') return 'Player';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (cleaned.length === 0) return 'Player';
  return cleaned.slice(0, config.MAX_NAME_LENGTH);
}

// Room code normalize karo: uppercase + sirf allowed characters + exact length.
// Galat code layi null return hunda hai.
function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (code.length !== config.ROOM_CODE_LENGTH) return null;

  for (const ch of code) {
    if (!config.ROOM_CODE_ALPHABET.includes(ch)) return null;
  }
  return code;
}

module.exports = {
  MessageTypes,
  encode,
  decode,
  isNumber,
  clampNumber,
  sanitizeName,
  normalizeRoomCode
};
