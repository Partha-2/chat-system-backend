# Chat System — Backend (WebSockets)

Real-time chat backend built with Node.js, Express, and Socket.IO.
Supports text messages, media uploads, typing indicators, and role-based access (Admin / Write / Read).

---

## Prerequisites

Make sure Node.js is installed on your machine.

Check by running:
```
node -v
```

You should see something like `v18.0.0` or higher.

If not installed → download from https://nodejs.org (choose the LTS version)

---

## Project Structure

```
chat-system/
├── src/
│   ├── server.js                  ← Main entry point (start here)
│   ├── routes/
│   │   └── auth.js                ← Login / Register API
│   ├── middleware/
│   │   └── auth.js                ← JWT token verification
│   └── handlers/
│       ├── chatHandler.js         ← Send messages, typing indicator
│       ├── roomHandler.js         ← Create rooms, manage roles
│       └── mediaHandler.js        ← Upload images, audio, documents
├── public/
│   └── index.html                 ← Browser demo (test UI)
├── package.json
├── ARCHITECTURE.md                ← Written answers to all 4 questions
└── README.md                      ← This file
```

---

## How to Run

### Step 1 — Extract the zip

Unzip `chat-system.zip` to any folder on your computer.

### Step 2 — Open terminal in the project folder

**Windows:**
- Open the `chat-system` folder
- Click on the address bar → type `cmd` → press Enter

**Mac / Linux:**
```
cd path/to/chat-system
```

### Step 3 — Install dependencies

```
npm install
```

This downloads all required packages (Express, Socket.IO, JWT, etc.)
Wait for it to finish. You'll see a `node_modules` folder appear.

### Step 4 — Start the server

```
node src/server.js
```

You should see:
```
Chat server running → http://localhost:3000
```

### Step 5 — Open the demo in your browser

Go to:
```
http://localhost:3000
```

---

## How to Test

The app has 3 pre-created demo users:

| Username | Password | Role  | Can do                          |
|----------|----------|-------|---------------------------------|
| alice    | pass123  | admin | everything — send, kick, assign roles |
| bob      | pass123  | write | send messages, create rooms     |
| carol    | pass123  | read  | view only — cannot send         |

### Test steps:

1. Enter `alice` / `pass123` → click **Login & Connect**
2. Click **Create Room** → enter any room name → press OK
3. Copy the Room ID that appears in the input box
4. Type a message → click **Send**
5. Open a **second browser tab** → go to `http://localhost:3000`
6. Login as `bob` / `pass123`
7. Paste the Room ID → click **Join Room**
8. Now both users can chat in real time
9. Try logging in as `carol` — she can join but cannot send (read-only role)

---

## API Endpoints (REST)

| Method | URL                  | Description          |
|--------|----------------------|----------------------|
| POST   | /api/auth/login      | Login, returns JWT   |
| POST   | /api/auth/register   | Register new user    |

### Login example:
```
POST http://localhost:3000/api/auth/login
Content-Type: application/json

{
  "username": "alice",
  "password": "pass123"
}
```

---

## WebSocket Events Reference

| Event             | Who sends | What it does                     |
|-------------------|-----------|----------------------------------|
| `message:send`    | Client    | Send a text or media message     |
| `message:new`     | Server    | Broadcast new message to room    |
| `typing:start`    | Client    | User started typing              |
| `typing:stop`     | Client    | User stopped typing              |
| `typing:update`   | Server    | Sends current typers to room     |
| `room:create`     | Client    | Create a new room                |
| `room:join`       | Client    | Join an existing room            |
| `room:update_role`| Client    | Change a member's role (admin only) |
| `media:upload`    | Client    | Upload image / audio / document  |
| `user:online`     | Server    | Someone came online              |
| `user:offline`    | Server    | Someone went offline             |

---

## To Stop the Server

Press `Ctrl + C` in the terminal.
