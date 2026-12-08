# Server Manage — Multiplayer Server

Eh project game toon bilkul **alag** hai. Eh koi game nahi chalanda, sirf
networking da kaam karda hai:

- Players da wait karna
- Rooms banana (AB12 warge code naal)
- Host decide karna
- Lobby di player list rakhna
- Match shuru karna
- Movement / shooting da data ik dooje tak pahunchana
- Health, death, respawn te winner da faisla karna (server authoritative)

Game da C code `F:\my game` vich hai. Eh folder `F:\server manager\Server Manage`
vich hai. **Dono nu kabhi mix na karo** — server sirf Node.js hai, game sirf C.

---

## 1. Eh project kive chalda hai? (Quick Start)

### Pehli vaar

```powershell
cd "F:\server manager\Server Manage"
npm install
npm start
```

Terminal te eh dikhega:

```text
============================================================
  SERVER MANAGE - Multiplayer Server
============================================================
  Port:          7777
  Max players:   4 per room
  Tick rate:     20 snapshots/second
  Status page:   http://localhost:7777

  Waiting for players... (Ctrl+C to stop)
============================================================
```

Eh matlab server **tayyar hai** te players da wait kar reha hai.

### Har vaar baad vich

```powershell
cd "F:\server manager\Server Manage"
npm start
```

`npm install` sirf pehli vaar chahida (ya jadon `package.json` badle).

### Server band karna

Terminal vich `Ctrl + C` dabao.

### Server chal reha hai ya nahi, check karna

Browser kholo te `http://localhost:7777` te jao. Status page dikhega:

```text
Server Manage is running!
Players online: 2
Active rooms: 1
```

---

## 2. Game naal kive connect hunda hai?

Game vich `server_address.txt` file hundi hai. Ohde vich likha hunda hai:

```text
127.0.0.1:7777
```

- `127.0.0.1` = "ehhi computer" (local testing layi)
- `7777` = server da port

Game start hunde hi "Connecting To Server..." dikhanda hai te is address te
connect karda hai.

### Same PC te 2–4 players test karna

1. Server chalao: `npm start`
2. Game di ik copy kholo → Create Room
3. Game di dooji copy kholo (ya doosre folder toon `game.exe`) → Join Room → code paao

### LAN (same WiFi) te dost naal khelna

1. Jis PC te server chal reha hai, uska local IP labho:

   ```powershell
   ipconfig
   ```

   Example: `192.168.1.10`

2. Doosre PC di `server_address.txt` vich likho:

   ```text
   192.168.1.10:7777
   ```

3. Windows Firewall te port 7777 allow karo. Agar phir vi connect na hove,
   server wale PC te firewall rule banao:

   ```powershell
   New-NetFirewallRule -DisplayName "Server Manage 7777" -Direction Inbound -Protocol TCP -LocalPort 7777 -Action Allow
   ```

> Note: Eh internet te public hosting layi tayyar nahi hai. Ghar de LAN ya
> local testing layi perfect hai. Public hosting layi port forwarding ya
> cloud server chahida hovega (README de aakhri hisse vich note hai).

---

## 3. Files — Har file kyun exist kardi hai?

```text
Server Manage/
├── server.js        ← Entry point. Port kholna, messages route karna, tick loop.
├── config.js        ← Saare numbers/settings ikko jagah (port, HP, damage, spawns).
├── protocol.js      ← Message names + JSON encode/decode + input saaf karna.
├── players.js       ← Ik connected player da data (id, naam, room, HP, kills...).
├── rooms.js         ← Room + RoomManager. Lobby, match, combat, respawn, winner.
├── package.json     ← Project di pehchaan + dependency (ws) + npm scripts.
├── package-lock.json← npm ne khud banayi (exact versions lock karde ne). Isnu edit na karo.
├── node_modules/    ← npm install naal aayi `ws` library. Isnu edit na karo.
└── README.md        ← Eh file.
```

### `server.js` — "Traffic Police"

Eh file game da **koi rule** nahi jandi. Oh sirf:

1. HTTP + WebSocket server khol di hai (port 7777)
2. Naye connection te `Player` banandi hai
3. Har message da `type` dekh ke sahi function call kardi hai
4. Har 50ms te `roomManager.tick()` chalundi hai

Message routing ethe hunda hai:

```text
"hello"        → player.name set karo → "welcome" bhejo
"create_room"  → RoomManager.createRoom()
"join_room"    → RoomManager.joinRoom()
"start_game"   → sirf host → Room.startMatch()
"kick"         → sirf host → player remove
"input"        → player di latest position save
"shoot"        → baaki players nu bullet event bhejo
"hit"          → Room.handleHit() (damage + death + respawn)
"return_lobby" → sirf host → match reset
"ping"         → "pong"
```

### `config.js` — "Settings Di Diary"

Har number ethe hai taan jo tweak karna asaan hove:

| Setting | Matlab |
|---|---|
| `PORT` | Server kis port te sune |
| `MAX_PLAYERS_PER_ROOM` | Ik room vich maximum players (4) |
| `TICK_RATE` | Ik second vich kitne snapshot (20) |
| `ROOM_CODE_LENGTH` | Room code kinne characters (4) |
| `PLAYER_MAX_HP` | Player di health (100) |
| `BULLET_DAMAGE` | Ik goli da damage (25 → 4 shots = death) |
| `RESPAWN_SECONDS` | Death toon baad kitna time (3 sec) |
| `WIN_KILLS` | Kitne kills te match khatam (10) |
| `SPAWNS` | Char spawn points (client de `arena.c` naal match) |

> **Zaroori:** `SPAWNS`, `PLAYER_MAX_HP`, `BULLET_DAMAGE` client di
> `config.h` / `arena.c` naal same rakho. Warna player server te client te
> alag jagah te dikhega.

### `protocol.js` — "Boli (Language)"

Client te server ik dooje nu JSON messages bhejde han. Eh file:

- Message names define kardi hai (`hello`, `lobby`, `snapshot`, ...)
- `encode()` — object → JSON text
- `decode()` — JSON text → object (invalid ya bohat bada message → `null`)
- `sanitizeName()` — player name saaf kardi hai (control characters hataundi,
  16 characters tak kandi hai)
- `normalizeRoomCode()` — code uppercase + valid characters + exact 4 length

**Kyun?** Kyunki network te aa reha data kabhi vi bharosa layak nahi hunda.
Koi vi banda galat JSON bhej sakda hai. `decode()` server nu crash hon toon
bachanda hai.

### `players.js` — "Ik Player Di File"

`Player` class ik connected client da poora data rakhti hai:

```js
player.id        // unique number (1, 2, 3...)
player.name      // "Jassu"
player.socket    // WebSocket connection
player.room      // kis room vich hai (ya null)
player.slot      // 0..3 (spawn point number)
player.hp        // health
player.alive     // zinda hai?
player.kills     // kitne kills
player.x, y      // latest position (client toon aayi)
```

Functions:

- `resetForLobby()` — lobby layi state
- `resetForMatch(slot)` — match start te spawn point + full health
- `applyNetworkState(msg)` — client toon aayi position safely save (clamp naal)
- `respawn()` — marne toon baad wapas spawn te
- `send(type, payload)` — us player nu message
- `toLobbyInfo()` / `toSnapshot()` — client nu bhejne layi chhota data

`nextPlayerId` counter har naye player nu unique id dinda hai. Is toon client
pata lagda hai ke kaunsi player "main" han.

### `rooms.js` — "Room Da Dimag"

`Room` class:

- `players` — `Map` (playerId → Player)
- `hostId` — kaun host hai
- `started` / `matchOver` — match di halat
- `add()` / `remove()` / `findFreeSlot()`
- `sendLobby()` — saare players nu latest lobby list
- `startMatch()` — spawn points set + health reset + `start` message
- `handleHit()` — damage, death, respawn timer, kill credit, winner
- `respawnDead()` — 3 second baad wapas jeevit
- `broadcastSnapshot()` — har tick te position/health bhejo
- `returnToLobby()` — match reset

`RoomManager` class:

- `rooms` — `Map` (code → Room)
- `createRoom(host)` — nava code banao (duplicate nahi)
- `joinRoom(code, player)` — room labho, full/started check karo
- `leaveRoom(player)` — player kaddo, host transfer karo, khali room delete karo
- `tick(now)` — har 50ms te respawn + snapshot

**Host transfer kyun?** Agar host game chhad jave taan room dead na hove. Next
player automatic host ban janda hai.

### `package.json` — "Project Di Pehchaan"

- `"main": "server.js"` — entry file
- `"scripts": { "start": "node server.js" }` — `npm start` ehhi chalanda hai
- `"dependencies": { "ws": "..." }` — WebSocket library

**WebSocket kyun?** Normal HTTP vich client poochda hai te server jawab dinda
hai (ik vaar). Game vich server nu **khud** messages bhejne painde han (naya
player aaya, goli lagi, snapshot). WebSocket ik kholi hui "phone line" hai
jithe dono paase kabhi vi bol sakde han.

---

## 4. Information da flow (Server ↔ Client)

```text
CLIENT (C game)                              SERVER (Node.js)
     |                                            |
     |------ WebSocket connect ------------------>|
     |                                            | Player #1 banta hai
     |------ {"type":"hello","name":"Jassu"} ---->|
     |<----- {"type":"welcome","playerId":1} -----|
     |                                            |
     |------ {"type":"create_room"} ------------->|
     |<----- {"type":"lobby","code":"AB12",...} --|
     |                                            |
 FRIEND:                                          |
     |------ {"type":"join_room","code":"AB12"} ->|
     |<----- {"type":"lobby", players:[...]} -----|
     |                                            |
 HOST:                                            |
     |------ {"type":"start_game"} -------------->|
     |<----- {"type":"start", players:[...]} -----|
     |                                            |
 har 50ms:                                        |
     |------ {"type":"input", x,y,aim,...} ------>|  position save
     |<----- {"type":"snapshot", players:[...]} --|  sab nu bhejo
     |                                            |
     |------ {"type":"shoot", x,y,dx,dy} -------->|  baaki nu relay
     |------ {"type":"hit","targetId":2} -------->|  damage lagao
     |<----- {"type":"kill","killerId":1,...} ----|
     |<----- {"type":"game_over","winnerId":1} ---|
```

### Kaun kya decide karda hai?

| Cheez | Faisla kaun karda hai? | Kyun? |
|---|---|---|
| Movement / jump physics | Client | Simple, smooth, server load kam |
| Position da final store | Server | Baaki players nu bhejne layi |
| Health / damage | **Server** | Client cheat na kar sake |
| Death / respawn | **Server** | Sab nu same time te respawn |
| Kills / winner | **Server** | Fair scoring |
| Room / host / kick | **Server** | Ik hi sach |

> Eh "trust-based movement + authoritative health" model hai. Beginner layi
> readable hai. Professional games vich movement vi server simulate karda hai
> (client-side prediction naal). Future vich improve karan layi README de
> aakhri hisse vich ideas han.

---

## 5. Room te match da poora rulebook

1. Player connect hunda hai → `hello` → naam save.
2. **Create Room** → server unique 4-character code bananda hai (Example `AB12`).
3. **Join Room** → code paao. Server check karda hai:
   - Code exist karda hai?
   - Room full nahi hai? (max 4)
   - Match pehla toon start nahi hoya?
4. Lobby vich har player da box: naam, host badge, connection status.
5. **Sirf host** `start_game` ya `kick` kar sakda hai (server check karda hai).
6. Match **khud vi shuru** ho janda hai jadon chaar slots bhar jaan.
7. Match vich:
   - Har player apne spawn point te (Player 1 left, Player 2 right,
     Player 3 upper-left, Player 4 upper-right).
   - 4 bullets = 100 damage = death.
   - 3 second baad usi spawn point te respawn, full health.
   - 10 kills te match khatam, winner announce.
8. Host **Back to Lobby** dabbda hai → sab wapas lobby vich.
9. Host leave kare taan next player host ban janda hai. Aakhri player leave
   kare taan room delete ho janda hai.

---

## 6. Troubleshooting (Common Problems)

| Problem | Reason | Hal |
|---|---|---|
| Game kehnda "Cannot connect" | Server chal nahi reha | `npm start` chalao |
| Game connect hunda par lobby nahi aundi | Purana `ws` install | `npm install` dobara chalao |
| `EADDRINUSE` error | Port 7777 pehla toon kise ne laya hoya hai | Purana node band karo, ya `config.js` vich port badlo (game di `server_address.txt` vi badlo) |
| Dost connect nahi ho paunda | Firewall / galat IP | `ipconfig` naal server PC da IP labho, firewall allow karo |
| Player alag jagah te dikhda hai | Client te server de spawn/HP numbers alag | `config.js` te `config.h`/`arena.c` match karo |
| `npm` script error (PowerShell) | Execution policy | `npm.cmd install` / `npm.cmd start` use karo |
| Room code ghalat lagda | 0/O, 1/I confusing | Code alphabet vich eh characters nahi han; dobara paao |

---

## 7. Aage ki learning (Future Ideas)

Eh project jaan boojh ke simple hai. Tusi ehna cheezan naal agge ja sakde ho:

1. **Server-side physics** — server hi movement simulate kare, client sirf input
   bheje. Cheating almost impossible ho jandi hai.
2. **Client-side prediction + reconciliation** — high ping te vi smooth.
3. **Late join** — match chal reha hove taan vi naya player aa sake.
4. **Multiple maps** — room banate time map choose karo.
5. **Team modes / capture the flag** — `Room` class vich naye rules add karo.
6. **Database** — wins/losses save karan layi SQLite ya MongoDB.
7. **Public hosting** — Render/Railway/Fly.io te deploy karo, phir game di
   `server_address.txt` vich public address likho.
8. **WebAssembly browser client** — game da C code Emscripten naal browser vich
   chalda hai; WebSocket browser vich built-in hai, taan same server chalega.

---

## 8. Ek Zaroori Yaad

- Eh folder **sirf server** hai.
- Game da code `F:\my game` vich hai.
- Dono nu ik dusre vich copy **na** karo.
- Server band karo taan game vich "Disconnected" aayega te Retry button milega.
- Server da data memory vich hai — restart te saare rooms khatam ho jande han
  (eh simple learning project layi theek hai).

Maza karo te seekho! 🎮
