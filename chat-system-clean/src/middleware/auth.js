const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "chat_secret_dev";

/**
 * Socket.IO middleware — runs before 'connection' event fires.
 * Client must pass token in: socket.auth = { token: "Bearer <jwt>" }
 */
function authenticateSocket(socket, next) {
  try {
    const raw = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
    if (!raw) return next(new Error("AUTH_MISSING: No token provided"));

    const token = raw.startsWith("Bearer ") ? raw.slice(7) : raw;
    const decoded = jwt.verify(token, JWT_SECRET);

    // Attach decoded user payload to socket for use in handlers
    socket.user = {
      userId: decoded.userId,
      username: decoded.username,
      role: decoded.role, // "admin" | "write" | "read"
    };

    next();
  } catch (err) {
    next(new Error("AUTH_INVALID: " + err.message));
  }
}

/**
 * Role-based permission guard — call inside handlers before sensitive ops.
 * Roles: admin > write > read
 */
function requireRole(socket, minRole) {
  const hierarchy = { read: 0, write: 1, admin: 2 };
  const userLevel = hierarchy[socket.user?.role] ?? -1;
  const required = hierarchy[minRole] ?? 99;
  if (userLevel < required) {
    socket.emit("error", {
      code: "FORBIDDEN",
      message: `Role '${minRole}' required. Your role: '${socket.user?.role}'`,
    });
    return false;
  }
  return true;
}

module.exports = { authenticateSocket, requireRole };
