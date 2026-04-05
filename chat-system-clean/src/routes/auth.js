const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "chat_secret_dev";
const JWT_EXPIRES = "7d";

// In-memory user store (replace with DB in production)
const users = new Map();

// Pre-seed demo users for testing
const seed = async () => {
  const seedUsers = [
    { username: "alice", password: "pass123", role: "admin" },
    { username: "bob",   password: "pass123", role: "write" },
    { username: "carol", password: "pass123", role: "read"  },
  ];
  for (const u of seedUsers) {
    const hashed = await bcrypt.hash(u.password, 10);
    const userId = uuidv4();
    users.set(u.username, { userId, username: u.username, password: hashed, role: u.role });
  }
};
seed();

// POST /api/auth/register
router.post("/register", async (req, res) => {
  const { username, password, role = "write" } = req.body;
  if (!username || !password) return res.status(400).json({ error: "username and password required" });
  if (users.has(username)) return res.status(409).json({ error: "Username taken" });

  const validRoles = ["admin", "write", "read"];
  if (!validRoles.includes(role)) return res.status(400).json({ error: "Invalid role" });

  const hashed = await bcrypt.hash(password, 10);
  const userId = uuidv4();
  users.set(username, { userId, username, password: hashed, role });

  const token = jwt.sign({ userId, username, role }, JWT_SECRET, { expiresIn: JWT_EXPIRES });
  res.status(201).json({ token, userId, username, role });
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const { username, password } = req.body;
  const user = users.get(username);
  if (!user) return res.status(401).json({ error: "Invalid credentials" });

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.status(401).json({ error: "Invalid credentials" });

  const token = jwt.sign(
    { userId: user.userId, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
  res.json({ token, userId: user.userId, username: user.username, role: user.role });
});

module.exports = router;
