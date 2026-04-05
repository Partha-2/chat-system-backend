const { v4: uuidv4 } = require("uuid");
const { requireRole } = require("../middleware/auth");

// Supported media types and their max sizes
const MEDIA_CONFIG = {
  image: { maxSize: 5 * 1024 * 1024, mimeTypes: ["image/jpeg", "image/png", "image/gif", "image/webp"] },
  audio: { maxSize: 10 * 1024 * 1024, mimeTypes: ["audio/mpeg", "audio/ogg", "audio/wav", "audio/webm"] },
  video: { maxSize: 50 * 1024 * 1024, mimeTypes: ["video/mp4", "video/webm"] },
  document: { maxSize: 20 * 1024 * 1024, mimeTypes: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"] },
};

/**
 * Handles binary/media message uploads over WebSocket.
 *
 * Flow:
 * 1. Client sends file as base64 with metadata
 * 2. Server validates type + size
 * 3. In production: upload to S3/GCS, store URL in DB
 * 4. Emit message:new with { type, content: { url, filename, mimeType, size } }
 */
function registerMediaHandlers(io, socket) {
  const { userId, username } = socket.user;

  socket.on("media:upload", async (payload, ack) => {
    if (!requireRole(socket, "write")) return;

    const { roomId, fileData, filename, mimeType, mediaType } = payload;
    // fileData: base64-encoded file content

    // ── Validate ─────────────────────────────────────────────────────────────
    const config = MEDIA_CONFIG[mediaType];
    if (!config) {
      return ack?.({ error: `Unsupported media type: ${mediaType}` });
    }

    if (!config.mimeTypes.includes(mimeType)) {
      return ack?.({ error: `Invalid MIME type '${mimeType}' for ${mediaType}` });
    }

    const fileSizeBytes = Buffer.byteLength(fileData, "base64");
    if (fileSizeBytes > config.maxSize) {
      return ack?.({
        error: `File too large. Max for ${mediaType}: ${config.maxSize / 1024 / 1024}MB`,
      });
    }

    // ── In production: upload to object storage ───────────────────────────────
    // const url = await uploadToS3(fileData, filename, mimeType);
    // For demo: generate a mock URL
    const fileId = uuidv4();
    const mockUrl = `/files/${fileId}/${encodeURIComponent(filename)}`;

    // ── Construct and broadcast message ──────────────────────────────────────
    const message = {
      id: uuidv4(),
      roomId,
      senderId: userId,
      senderName: username,
      type: mediaType, // "image" | "audio" | "video" | "document"
      content: {
        url: mockUrl,
        filename,
        mimeType,
        size: fileSizeBytes,
      },
      timestamp: new Date().toISOString(),
      readBy: [userId],
    };

    io.to(roomId).emit("message:new", message);
    ack?.({ success: true, message });
  });
}

module.exports = { registerMediaHandlers };
