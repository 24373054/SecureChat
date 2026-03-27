'use strict';

const express = require('express');
const { WebSocketServer } = require('ws');
const http = require('http');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const helmet = require('helmet');

const app = express();
const PORT = 3127;

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      connectSrc: ["'self'", "wss:", "ws:"],
      imgSrc: ["'self'", "data:", "blob:"],
      fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
    }
  },
  hsts: false
}));

app.use(express.json({ limit: '10mb' }));

// 服务纯原生静态文件
const publicDir = path.join(__dirname, '../client/public');
app.use(express.static(publicDir, {
  maxAge: '1h',
  etag: true,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
    if (filePath.endsWith('.js')) {
      res.setHeader('Content-Type', 'application/javascript');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
  }
}));

app.get('*', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

const server = http.createServer(app);

const wss = new WebSocketServer({
  server,
  perMessageDeflate: { zlibDeflateOptions: { level: 6 }, threshold: 1024 },
  maxPayload: 16 * 1024 * 1024
});

const rooms = new Map();

function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, { members: new Map(), messageIds: new Set() });
  }
  return rooms.get(roomId);
}

function broadcast(room, data, excludeId = null) {
  const msg = JSON.stringify(data);
  room.members.forEach((ws, userId) => {
    if (userId !== excludeId && ws.readyState === 1) ws.send(msg);
  });
}

function sendTo(ws, data) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(data));
}

function getRoomMembers(room) {
  const members = [];
  room.members.forEach((ws, userId) => {
    members.push({ userId, publicKey: ws.publicKey, nickname: ws.nickname, joinedAt: ws.joinedAt });
  });
  return members;
}

wss.on('connection', (ws) => {
  const userId = uuidv4();
  ws.userId = userId;
  ws.isAlive = true;
  ws.joinedAt = Date.now();

  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const { type } = msg;

    switch (type) {
      case 'join': {
        const { roomId, publicKey, nickname } = msg;
        if (!roomId || !publicKey) return;
        ws.roomId = roomId;
        ws.publicKey = publicKey;
        ws.nickname = nickname || '匿名用户';
        const room = getOrCreateRoom(roomId);
        room.members.set(userId, ws);
        sendTo(ws, { type: 'joined', userId, members: getRoomMembers(room) });
        broadcast(room, { type: 'member_joined', userId, publicKey, nickname: ws.nickname, joinedAt: ws.joinedAt }, userId);
        break;
      }
      case 'message': {
        const room = ws.roomId ? rooms.get(ws.roomId) : null;
        if (!room) return;
        const msgId = uuidv4();
        room.messageIds.add(msgId);
        // 把 pendingId 透传回去，让发送方替换本地占位消息
        broadcast(room, { type: 'message', msgId, senderId: userId, recipientKeys: msg.recipientKeys, ts: Date.now(), pendingId: msg.pendingId || null });
        break;
      }
      case 'retract': {
        const { msgId } = msg;
        const room = ws.roomId ? rooms.get(ws.roomId) : null;
        if (!room || !msgId) return;
        room.messageIds.delete(msgId);
        broadcast(room, { type: 'retract', msgId, retractedBy: userId, ts: Date.now() });
        break;
      }
      case 'typing': {
        const room = ws.roomId ? rooms.get(ws.roomId) : null;
        if (!room) return;
        broadcast(room, { type: 'typing', userId, nickname: ws.nickname, isTyping: msg.isTyping }, userId);
        break;
      }
      case 'read': {
        const room = ws.roomId ? rooms.get(ws.roomId) : null;
        if (!room) return;
        broadcast(room, { type: 'read', userId, msgId: msg.msgId }, userId);
        break;
      }
      default: break;
    }
  });

  ws.on('close', () => {
    if (ws.roomId) {
      const room = rooms.get(ws.roomId);
      if (room) {
        room.members.delete(userId);
        broadcast(room, { type: 'member_left', userId, nickname: ws.nickname });
        if (room.members.size === 0) {
          room.messageIds.clear();
          rooms.delete(ws.roomId);
        }
      }
    }
  });

  ws.on('error', () => ws.terminate());
});

const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) { ws.terminate(); return; }
    ws.isAlive = false;
    ws.ping();
  });
}, 20000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n╔═══════════════════════════════════════╗`);
  console.log(`║   SecureChat Server v2.0 (纯原生JS)   ║`);
  console.log(`║   监听端口: ${PORT}                   ║`);
  console.log(`║   E2E加密: ✓  阅后即焚: ✓            ║`);
  console.log(`╚═══════════════════════════════════════╝\n`);
});

process.on('SIGTERM', () => {
  rooms.forEach(room => { room.messageIds.clear(); room.members.clear(); });
  rooms.clear();
  server.close(() => process.exit(0));
});
