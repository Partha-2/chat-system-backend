const { v4: uuidv4 } = require("uuid");
const { requireRole } = require("../middleware/auth");

// In-memory room store (replace with DB in prod)
// room: { id, name, type, members: [{ userId, username, role }], createdBy }
const rooms = new Map();

function registerRoomHandlers(io, socket) {
  const { userId, username, role: globalRole } = socket.user;

  // ── CREATE ROOM ────────────────────────────────────────────────────────────
  // Only admin or write users can create rooms
  socket.on("room:create", ({ name, type = "group", members = [] }, ack) => {
    if (!requireRole(socket, "write")) return;

    const roomId = uuidv4();
    const room = {
      id: roomId,
      name,
      type, // "direct" | "group"
      createdBy: userId,
      members: [
        { userId, username, role: "admin" }, // creator always gets admin in room
        ...members.map((m) => ({ ...m, role: m.role || "write" })),
      ],
    };

    rooms.set(roomId, room);
    socket.join(roomId);

    // Notify all specified members who are online to join the room
    for (const member of room.members) {
      if (member.userId !== userId) {
        io.to(member.userId).emit("room:invited", { room });
      }
    }

    ack?.({ success: true, room });
  });

  // ── JOIN ROOM ──────────────────────────────────────────────────────────────
  socket.on("room:join", ({ roomId }, ack) => {
    const room = rooms.get(roomId);
    if (!room) return ack?.({ error: "Room not found" });

    const membership = room.members.find((m) => m.userId === userId);
    if (!membership) return ack?.({ error: "Not a member of this room" });

    socket.join(roomId);
    socket.to(roomId).emit("room:user_joined", { userId, username, roomId });
    ack?.({ success: true, room });
  });

  // ── LEAVE ROOM ─────────────────────────────────────────────────────────────
  socket.on("room:leave", ({ roomId }) => {
    socket.leave(roomId);
    const room = rooms.get(roomId);
    if (room) {
      room.members = room.members.filter((m) => m.userId !== userId);
    }
    io.to(roomId).emit("room:user_left", { userId, username, roomId });
  });

  // ── UPDATE MEMBER ROLE ─────────────────────────────────────────────────────
  // Only room admin can change member roles
  socket.on("room:update_role", ({ roomId, targetUserId, newRole }, ack) => {
    const room = rooms.get(roomId);
    if (!room) return ack?.({ error: "Room not found" });

    const requester = room.members.find((m) => m.userId === userId);
    if (!requester || requester.role !== "admin") {
      return ack?.({ error: "Only room admins can change roles" });
    }

    const validRoles = ["admin", "write", "read"];
    if (!validRoles.includes(newRole)) {
      return ack?.({ error: `Invalid role. Must be one of: ${validRoles.join(", ")}` });
    }

    const target = room.members.find((m) => m.userId === targetUserId);
    if (!target) return ack?.({ error: "User not in room" });

    target.role = newRole;
    io.to(roomId).emit("room:role_updated", {
      roomId,
      targetUserId,
      newRole,
      updatedBy: userId,
    });
    ack?.({ success: true });
  });

  // ── KICK MEMBER ────────────────────────────────────────────────────────────
  socket.on("room:kick", ({ roomId, targetUserId }, ack) => {
    const room = rooms.get(roomId);
    if (!room) return ack?.({ error: "Room not found" });

    const requester = room.members.find((m) => m.userId === userId);
    if (!requester || requester.role !== "admin") {
      return ack?.({ error: "Only room admins can kick members" });
    }

    room.members = room.members.filter((m) => m.userId !== targetUserId);
    io.to(targetUserId).emit("room:kicked", { roomId });
    io.to(roomId).emit("room:user_left", { userId: targetUserId, roomId, reason: "kicked" });
    ack?.({ success: true });
  });

  // ── LIST ROOMS ─────────────────────────────────────────────────────────────
  socket.on("room:list", (_, ack) => {
    const userRooms = [...rooms.values()].filter((r) =>
      r.members.some((m) => m.userId === userId)
    );
    ack?.({ rooms: userRooms });
  });
}

module.exports = { registerRoomHandlers, rooms };
