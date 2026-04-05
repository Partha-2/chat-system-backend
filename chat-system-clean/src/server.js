const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const path = require("path");
const { authenticateSocket } = require("./middleware/auth");
const { registerChatHandlers } = require("./handlers/chatHandler");
const { registerRoomHandlers } = require("./handlers/roomHandler");
const { registerMediaHandlers } = require("./handlers/mediaHandler");
const authRouter = require("./routes/auth");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

// REST routes for auth (login/register to get JWT)
app.use("/api/auth", authRouter);

const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  maxHttpBufferSize: 10 * 1024 * 1024, // 10MB for file/media uploads
});

// ── Middleware: authenticate every socket connection via JWT ──────────────────
io.use(authenticateSocket);

// ── Track online users: userId -> socketId ───────────────────────────────────
const onlineUsers = new Map();

io.on("connection", (socket) => {
  const { userId, username, role } = socket.user;
  onlineUsers.set(userId, socket.id);

  console.log(`[CONNECT] ${username} (${role}) | socketId: ${socket.id}`);

  // Broadcast online presence
  socket.broadcast.emit("user:online", { userId, username });

  // Register domain-specific handlers
  registerChatHandlers(io, socket, onlineUsers);
  registerRoomHandlers(io, socket);
  registerMediaHandlers(io, socket);

  socket.on("disconnect", () => {
    onlineUsers.delete(userId);
    io.emit("user:offline", { userId, username });
    console.log(`[DISCONNECT] ${username}`);
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`Chat server running → http://localhost:${PORT}`);
});

module.exports = { io };
