# Chat Interface System — Architecture Document

## Tech Stack Overview

| Layer        | Technology                                      |
|--------------|--------------------------------------------------|
| Runtime      | Node.js v18+                                    |
| HTTP Server  | Express.js                                      |
| WebSockets   | Socket.IO v4 (over HTTP/HTTPS)                 |
| Auth         | JWT (jsonwebtoken) + bcryptjs                  |
| Storage      | In-memory (dev) → PostgreSQL/MongoDB (prod)    |
| File Storage | Local (dev) → AWS S3 / GCS (prod)              |

---

## Q1. What are you using for implementing WebSockets?

**Socket.IO v4** built on top of Node.js's native `http` module.

### Why Socket.IO over raw WebSocket?
- **Auto-reconnection** with exponential backoff — handles dropped connections transparently.
- **Rooms & namespaces** — built-in scoping for group chats (no custom routing needed).
- **Acknowledgements (ACKs)** — request/response semantics over WS (e.g., `socket.emit('message:send', payload, callback)`).
- **Fallback transport** — falls back to HTTP long-polling if WS is blocked (e.g., corporate firewalls).
- **Binary support** — natively handles `ArrayBuffer` / `Buffer` for file uploads.

### Connection Flow
```
Client                          Server
  |                               |
  |--- HTTP Upgrade (WS) -------->|
  |<-- 101 Switching Protocols ---|
  |                               |
  |--- socket.auth { token } ---->|  (JWT passed in handshake)
  |                               |  io.use(authenticateSocket) runs
  |<-- connection event ----------|  token verified, socket.user attached
  |                               |
  |--- room:join { roomId } ----->|  socket.join(roomId)
  |--- message:send { ... } ----->|  io.to(roomId).emit('message:new', ...)
  |<-- message:new (broadcast) ---|
```

---

## Q2. How would you support other message types like audio, documents, etc?

Every message has a `type` field: `"text" | "image" | "audio" | "video" | "document"`

### Strategy: Unified Message Schema + Typed Content Payload

```js
// Text message
{ type: "text", content: "Hello!" }

// Media message
{ type: "audio", content: { url: "https://s3.../file.mp3", filename: "voice.mp3", mimeType: "audio/mpeg", size: 204800 } }
{ type: "document", content: { url: "https://s3.../report.pdf", filename: "Q3.pdf", mimeType: "application/pdf", size: 1048576 } }
```

### Upload Flow for Large Files
```
Client                           Server                        S3/GCS
  |                                |                              |
  |-- media:upload (base64) ------>|                              |
  |                                |-- validateType + size        |
  |                                |-- PUT file ----------------->|
  |                                |<-- signed URL ---------------|
  |<-- message:new { url } --------|                              |
```

- **Size limits enforced server-side**: images 5MB, audio 10MB, video 50MB, docs 20MB
- **MIME type whitelist** per category to prevent upload abuse
- For large files: use **presigned S3 URLs** (client uploads directly to S3, sends URL back to server) to avoid bottlenecking the WS server

---

## Q3. How do we check if someone is typing?

### Server-side Typing State
```js
// Server maintains: roomId -> Set<userId>
const typingUsers = new Map();

socket.on("typing:start", ({ roomId }) => {
  typingUsers.get(roomId).add(userId);
  socket.to(roomId).emit("typing:update", { typingUsers: [...] });
});

socket.on("typing:stop", ({ roomId }) => {
  typingUsers.get(roomId).delete(userId);
  socket.to(roomId).emit("typing:update", { typingUsers: [...] });
});
```

### Client-side Debounce (Frontend responsibility)
```js
// Emit typing:start on each keypress
// Emit typing:stop after 1.5s of no keypresses (debounced)
inputEl.addEventListener('input', () => {
  socket.emit('typing:start', { roomId });
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => socket.emit('typing:stop', { roomId }), 1500);
});
```

### Edge Cases Handled
| Scenario | Handling |
|---|---|
| User closes tab while typing | `disconnect` event clears their typing state |
| Multiple users typing at once | Set per room, all userIds broadcast together |
| User sends message | Frontend emits `typing:stop` before `message:send` |

---

## Q4. How can we separate Admin, Read, or Write members in a group?

### Two-Layer Role System

**Layer 1: Global role** — stored in JWT, assigned at registration
```
admin  → can create rooms, manage all users
write  → can send messages, create rooms
read   → can only receive messages, cannot send
```

**Layer 2: Room-level role** — stored per room in DB, can differ from global role
```js
room.members = [
  { userId: "u1", username: "alice", role: "admin" },  // room admin
  { userId: "u2", username: "bob",   role: "write" },  // can send
  { userId: "u3", username: "carol", role: "read"  },  // view only
]
```

### Permission Guards

```js
// Reusable guard called inside any handler
function requireRole(socket, minRole) {
  const hierarchy = { read: 0, write: 1, admin: 2 };
  if (hierarchy[socket.user.role] < hierarchy[minRole]) {
    socket.emit('error', { code: 'FORBIDDEN' });
    return false;
  }
  return true;
}

// Usage in chatHandler
socket.on("message:send", (payload, ack) => {
  if (!requireRole(socket, "write")) return; // read-only users blocked here
  // ...
});
```

### Role Capabilities Matrix

| Action                 | read | write | admin |
|------------------------|------|-------|-------|
| Receive messages       | ✅   | ✅    | ✅    |
| Send text/media        | ❌   | ✅    | ✅    |
| Create rooms           | ❌   | ✅    | ✅    |
| Kick members           | ❌   | ❌    | ✅    |
| Change member roles    | ❌   | ❌    | ✅    |
| Delete messages        | ❌   | own   | ✅    |

---

## Project Structure

```
chat-system/
├── src/
│   ├── server.js                  # Entry point, Socket.IO init
│   ├── routes/
│   │   └── auth.js                # REST: /api/auth/login, /register
│   ├── middleware/
│   │   └── auth.js                # JWT socket auth + requireRole guard
│   └── handlers/
│       ├── chatHandler.js         # message:send, typing, history
│       ├── roomHandler.js         # room:create, join, role management
│       └── mediaHandler.js        # media:upload validation + broadcast
└── public/
    └── index.html                 # Demo test client
```

---

## Running the Project

```bash
npm install
node src/server.js
# Server runs at http://localhost:3000
# Demo UI at http://localhost:3000
```

### Demo Credentials (pre-seeded)
| Username | Password | Role  |
|----------|----------|-------|
| alice    | pass123  | admin |
| bob      | pass123  | write |
| carol    | pass123  | read  |

### Key WebSocket Events Reference

| Event           | Direction | Description                        |
|-----------------|-----------|------------------------------------|
| `message:send`  | C → S     | Send a message (write+ only)       |
| `message:new`   | S → C     | Broadcast new message to room      |
| `message:read`  | C ↔ S     | Read receipts                      |
| `typing:start`  | C → S     | User started typing                |
| `typing:stop`   | C → S     | User stopped typing                |
| `typing:update` | S → C     | Current typers in room             |
| `media:upload`  | C → S     | Upload audio/image/doc/video       |
| `room:create`   | C → S     | Create a new room                  |
| `room:join`     | C → S     | Join existing room                 |
| `room:update_role` | C → S  | Change a member's role (admin)     |
| `user:online`   | S → C     | User came online                   |
| `user:offline`  | S → C     | User went offline                  |
