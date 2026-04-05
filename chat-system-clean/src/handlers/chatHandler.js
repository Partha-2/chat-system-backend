const { v4: uuidv4 } = require("uuid");
const { requireRole } = require("../middleware/auth");

// In-memory message store (swap with DB in production)
const messages = new Map(); // roomId -> Message[]

// Typing state: roomId -> Set of userIds currently typing
const typingUsers = new Map();

/**
 * Registers all chat-related socket events.
 */
function registerChatHandlers(io, socket, onlineUsers) {
  const { userId, username, role } = socket.user;

  // ── SEND MESSAGE ───────────────────────────────────────────────────────────
  // Requires at least 'write' role
  socket.on("message:send", (payload, ack) => {
    if (!requireRole(socket, "write")) return;

    const { roomId, content, type = "text", replyTo = null } = payload;
    if (!roomId || !content) {
      return ack?.({ error: "roomId and content are required" });
    }

    const message = {
      id: uuidv4(),
      roomId,
      senderId: userId,
      senderName: username,
      type,       // "text" | "image" | "audio" | "document" | "video"
      content,    // text string OR { url, filename, mimeType, size }
      replyTo,    // optional: id of message being replied to
      timestamp: new Date().toISOString(),
      readBy: [userId],
    };

    // Persist to store
    if (!messages.has(roomId)) messages.set(roomId, []);
    messages.get(roomId).push(message);

    // Broadcast to everyone in room (including sender)
    io.to(roomId).emit("message:new", message);

    // ACK back to sender with message id + timestamp
    ack?.({ success: true, messageId: message.id, timestamp: message.timestamp });
  });

  // ── MESSAGE READ RECEIPT ───────────────────────────────────────────────────
  socket.on("message:read", ({ roomId, messageId }) => {
    const roomMessages = messages.get(roomId) || [];
    const msg = roomMessages.find((m) => m.id === messageId);
    if (msg && !msg.readBy.includes(userId)) {
      msg.readBy.push(userId);
      io.to(roomId).emit("message:read", { messageId, userId, username });
    }
  });

  // ── FETCH MESSAGE HISTORY ──────────────────────────────────────────────────
  socket.on("message:history", ({ roomId, limit = 50, before = null }, ack) => {
    let roomMessages = messages.get(roomId) || [];
    if (before) {
      const idx = roomMessages.findIndex((m) => m.id === before);
      if (idx > -1) roomMessages = roomMessages.slice(0, idx);
    }
    ack?.({ messages: roomMessages.slice(-limit) });
  });

  // ── TYPING INDICATOR ───────────────────────────────────────────────────────
  // Client emits this on keydown (debounced on frontend)
  socket.on("typing:start", ({ roomId }) => {
    if (!typingUsers.has(roomId)) typingUsers.set(roomId, new Set());
    typingUsers.get(roomId).add(userId);

    // Notify everyone in the room EXCEPT the typer
    socket.to(roomId).emit("typing:update", {
      roomId,
      typingUsers: [...typingUsers.get(roomId)].map((id) => ({ userId: id })),
    });
  });

  // Client emits this on blur OR after a ~1.5s debounce timeout without keypress
  socket.on("typing:stop", ({ roomId }) => {
    typingUsers.get(roomId)?.delete(userId);

    socket.to(roomId).emit("typing:update", {
      roomId,
      typingUsers: [...(typingUsers.get(roomId) || [])].map((id) => ({ userId: id })),
    });
  });

  // Clean up typing state on disconnect
  socket.on("disconnect", () => {
    for (const [roomId, users] of typingUsers.entries()) {
      if (users.has(userId)) {
        users.delete(userId);
        io.to(roomId).emit("typing:update", {
          roomId,
          typingUsers: [...users].map((id) => ({ userId: id })),
        });
      }
    }
  });
}

module.exports = { registerChatHandlers };
