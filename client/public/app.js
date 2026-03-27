/**
 * app.js - SecureChat 纯原生JS主应用
 * 支持文字、图片、视频、文件 - 全程E2E加密
 */
import { generateKeyPair, importPublicKey, deriveSharedKey, encryptMsg, decryptMsg, genRoomId } from './crypto-utils.js';

const state = {
  userId: null, nickname: '', roomId: null,
  keyPair: null, pubKeyB64: null,
  members: {},
  ws: null, reconnectTimer: null, reconnectCount: 0,
  connected: false,
};

const $ = id => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function fmtTime(ts) { return new Date(ts).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}); }
function fmtSize(b) { return b>1048576?(b/1048576).toFixed(1)+'MB':b>1024?(b/1024).toFixed(0)+'KB':b+'B'; }

// ── 大厅页 ────────────────────────────────────────
function renderLobby() {
  $('app').innerHTML = `
  <div class="lobby fade-in">
    <div class="lobby-logo">
      <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
        <circle cx="28" cy="28" r="28" fill="rgba(59,130,246,0.12)"/>
        <circle cx="28" cy="28" r="20" fill="rgba(59,130,246,0.18)"/>
        <rect x="18" y="20" width="20" height="12" rx="3" stroke="#3b82f6" stroke-width="1.5" fill="rgba(59,130,246,0.1)"/>
        <path d="M22 38l3-6h6l3 6" stroke="#3b82f6" stroke-width="1.5" stroke-linejoin="round" fill="none"/>
        <circle cx="28" cy="26" r="2" fill="#60a5fa"/>
        <path d="M24 26h1m6 0h1" stroke="#60a5fa" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
      <div class="lobby-title">SecureChat</div>
      <div class="lobby-subtitle"><span style="color:#22c55e">●</span> 端对端加密 · 阅后即焚</div>
    </div>
    <div class="lobby-card">
      <div id="lobby-home">
        <div><div class="field-label">你的昵称</div>
        <input class="field-input" id="nick-input" placeholder="输入昵称..." maxlength="20" autofocus /></div>
        <button class="btn-primary" id="btn-create">创建新房间</button>
        <div class="divider">或</div>
        <button class="btn-secondary" id="btn-goto-join">加入已有房间</button>
        <div class="security-badge"><span>✓</span> E2E加密 <span>✓</span> 零服务器存储 <span>✓</span> 撤回即删</div>
      </div>
      <div id="lobby-join" style="display:none">
        <div><div class="field-label">房间ID</div>
        <input class="field-input" id="room-input" placeholder="粘贴房间ID..."/></div>
        <button class="btn-primary" id="btn-join">加入房间</button>
        <button class="btn-secondary" id="btn-back">返回</button>
      </div>
    </div>
  </div>`;

  const nickInput = $('nick-input');
  $('btn-create').onclick = async () => {
    const nick = nickInput.value.trim(); if (!nick) { nickInput.focus(); return; }
    $('btn-create').textContent = '正在生成密钥...'; $('btn-create').disabled = true;
    const { keyPair, publicKeyBase64 } = await generateKeyPair();
    state.nickname = nick; state.keyPair = keyPair; state.pubKeyB64 = publicKeyBase64;
    state.roomId = genRoomId(); renderChat();
  };
  $('btn-goto-join').onclick = () => { $('lobby-home').style.display='none'; $('lobby-join').style.display=''; $('room-input').focus(); };
  $('btn-back').onclick = () => { $('lobby-join').style.display='none'; $('lobby-home').style.display=''; };
  $('btn-join').onclick = async () => {
    const nick = nickInput.value.trim(); const roomId = $('room-input').value.trim();
    if (!roomId) return;
    $('btn-join').textContent = '正在生成密钥...'; $('btn-join').disabled = true;
    const { keyPair, publicKeyBase64 } = await generateKeyPair();
    state.nickname = nick||'匿名'; state.keyPair = keyPair; state.pubKeyB64 = publicKeyBase64;
    state.roomId = roomId; renderChat();
  };
  nickInput.addEventListener('keydown', e => { if (e.key==='Enter' && nickInput.value.trim()) $('btn-create').click(); });
}

// ── 聊天页 ────────────────────────────────────────
function renderChat() {
  $('app').innerHTML = `
  <div class="chat" id="chat-root">
    <div class="chat-header">
      <div class="chat-header-info">
        <div class="chat-header-title">SecureChat</div>
        <div class="chat-header-sub" id="header-sub">连接中...</div>
      </div>
      <div class="lock-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg></div>
      <button class="header-btn" id="btn-members"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg></button>
    </div>
    <div id="conn-toast" class="conn-toast" style="display:none"><div class="conn-dot connecting" id="conn-dot"></div><span id="conn-text">正在连接...</span></div>
    <div class="msg-list" id="msg-list">
      <div class="empty-hint"><div style="font-size:32px">🔒</div><div>消息已端对端加密</div><div style="font-size:11px;margin-top:4px">发送消息、图片、视频或文件</div></div>
    </div>
    <div class="typing-indicator" id="typing-bar"></div>
    <div class="chat-input-area">
      <button class="attach-btn" id="btn-attach" title="发送图片/视频/文件">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>
      </button>
      <input type="file" id="file-input" accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.zip,.txt,.csv" multiple style="display:none" />
      <div class="input-wrap"><textarea class="msg-textarea" id="msg-input" placeholder="输入消息..." rows="1"></textarea></div>
      <button class="send-btn" id="btn-send" disabled><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></button>
    </div>
  </div>`;
  setupChatEvents();
  connectWS();
}

// ── 事件绑定 ──────────────────────────────────────
function setupChatEvents() {
  const input = $('msg-input'), sendBtn = $('btn-send');
  let typingTimer = null;

  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 100) + 'px';
    sendBtn.disabled = !input.value.trim() || !state.connected;
    clearTimeout(typingTimer);
    wsSend({ type: 'typing', isTyping: true });
    typingTimer = setTimeout(() => wsSend({ type: 'typing', isTyping: false }), 2000);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSendText(); }
  });
  sendBtn.onclick = doSendText;
  $('btn-members').onclick = showMembersPanel;

  // 附件按钮
  $('btn-attach').onclick = () => $('file-input').click();
  $('file-input').addEventListener('change', e => {
    const files = Array.from(e.target.files || []);
    files.forEach(f => doSendFile(f));
    e.target.value = '';
  });

  // 粘贴图片
  document.addEventListener('paste', e => {
    if (!state.connected) return;
    const items = Array.from(e.clipboardData?.items || []);
    items.forEach(item => {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) doSendFile(f);
      }
    });
  });

  // 拖拽文件
  const chatEl = $('chat-root');
  chatEl.addEventListener('dragover', e => { e.preventDefault(); chatEl.classList.add('drag-over'); });
  chatEl.addEventListener('dragleave', () => chatEl.classList.remove('drag-over'));
  chatEl.addEventListener('drop', e => {
    e.preventDefault(); chatEl.classList.remove('drag-over');
    Array.from(e.dataTransfer.files).forEach(f => doSendFile(f));
  });
}

// ── 发送文字 ──────────────────────────────────────
async function doSendText() {
  const input = $('msg-input');
  const text = input.value.trim();
  if (!text || !state.connected) return;
  const payload = JSON.stringify({ type: 'text', content: text });
  await doSendPayload(payload, { type: 'text', content: text });
  input.value = ''; input.style.height = 'auto'; $('btn-send').disabled = true;
  wsSend({ type: 'typing', isTyping: false });
}

// ── 发送文件（加密）────────────────────────────────
async function doSendFile(file) {
  if (!state.connected) return;
  const MAX = 50 * 1024 * 1024;
  if (file.size > MAX) { alert(`文件 ${file.name} 超过50MB限制`); return; }
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');
  const isAudio = file.type.startsWith('audio/');
  const localId = 'local-' + Date.now() + Math.random();

  let b64, mime, size;
  if (isImage) {
    // 图片压缩：最大 1200px，质量 0.82
    const compressed = await compressImage(file, 1200, 0.82);
    b64 = compressed.b64; mime = compressed.mime; size = compressed.size;
  } else {
    // 视频/音频/文件直接读取
    const result = await readFileB64(file);
    b64 = result.b64; mime = file.type; size = file.size;
  }

  const msgType = isImage ? 'image' : isVideo ? 'video' : isAudio ? 'audio' : 'file';
  const payload = JSON.stringify({ type: msgType, name: file.name, mime, size, data: b64 });
  await doSendPayload(payload, { type: msgType, name: file.name, mime, size, data: b64, localId });
}

function readFileB64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const u8 = new Uint8Array(reader.result);
      let str = '', chunk = 8192;
      for (let i = 0; i < u8.length; i += chunk)
        str += String.fromCharCode(...u8.subarray(i, i + chunk));
      resolve({ b64: btoa(str) });
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

function compressImage(file, maxPx, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width: w, height: h } = img;
      if (w > maxPx || h > maxPx) {
        if (w > h) { h = Math.round(h * maxPx / w); w = maxPx; }
        else { w = Math.round(w * maxPx / h); h = maxPx; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      canvas.toBlob(blob => {
        const reader = new FileReader();
        reader.onload = () => {
          const u8 = new Uint8Array(reader.result);
          let str = '', chunk = 8192;
          for (let i = 0; i < u8.length; i += chunk)
            str += String.fromCharCode(...u8.subarray(i, i + chunk));
          resolve({ b64: btoa(str), mime: blob.type, size: blob.size });
        };
        reader.readAsArrayBuffer(blob);
      }, 'image/jpeg', quality);
    };
    img.onerror = reject;
    img.src = url;
  });
}

// ── 加密并发送 ────────────────────────────────────
async function doSendPayload(payloadStr, localMsg) {
  const recipientKeys = {};
  for (const [uid, m] of Object.entries(state.members)) {
    if (!m.sharedKey) continue;
    recipientKeys[uid] = await encryptMsg(m.sharedKey, payloadStr);
  }
  // 用 pendingId 标记，服务器广播后替换为真实 msgId
  const pendingId = 'pending-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  appendMsg({
    msgId: pendingId,
    senderId: state.userId,
    self: true,
    ts: Date.now(),
    status: 'sent',
    ...localMsg,
  });
  wsSend({ type: 'message', recipientKeys, pendingId });
}

// ── 消息渲染 ──────────────────────────────────────
function appendMsg(msg) {
  const list = $('msg-list');
  const hint = list.querySelector('.empty-hint');
  if (hint) hint.remove();

  if (msg.isSystem) {
    const d = el('div', 'sys-msg'); d.textContent = msg.content;
    list.appendChild(d); list.scrollTop = list.scrollHeight; return;
  }

  const isSelf = msg.self || msg.senderId === state.userId;
  const senderNick = isSelf ? '我' : (state.members[msg.senderId]?.nickname || msg.senderNick || '用户');
  const letter = (senderNick[0] || '?').toUpperCase();

  const row = el('div', `msg-row${isSelf ? ' self' : ''}`);
  row.dataset.msgId = msg.msgId;

  const avatar = el('div', `msg-avatar${isSelf ? ' self' : ''}`);
  avatar.textContent = letter;

  const body = el('div', 'msg-body');
  if (!isSelf) { const s = el('div','msg-sender'); s.textContent = senderNick; body.appendChild(s); }

  const bubble = el('div', 'msg-bubble');
  renderBubbleContent(bubble, msg);

  // 长按/右键菜单 - 从 DOM 动态读取 msgId，确保 pending->真实ID 替换后仍正确
  let lpTimer;
  const getMsgId = () => row.dataset.msgId;
  bubble.addEventListener('touchstart', () => { lpTimer = setTimeout(() => showMsgMenu(getMsgId(), isSelf, bubble), 480); }, {passive:true});
  bubble.addEventListener('touchend', () => clearTimeout(lpTimer), {passive:true});
  bubble.addEventListener('touchmove', () => clearTimeout(lpTimer), {passive:true});
  bubble.addEventListener('contextmenu', e => { e.preventDefault(); showMsgMenu(getMsgId(), isSelf, bubble); });

  const meta = el('div', 'msg-meta');
  meta.innerHTML = `<span>${escHtml(fmtTime(msg.ts))}</span>${isSelf?'<span class="msg-status">✓</span>':''}<span class="enc-badge">🔒</span>`;

  body.appendChild(bubble); body.appendChild(meta);
  if (isSelf) { row.appendChild(body); row.appendChild(avatar); }
  else { row.appendChild(avatar); row.appendChild(body); }
  list.appendChild(row);

  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
  if (nearBottom) list.scrollTop = list.scrollHeight;
}

function renderBubbleContent(bubble, msg) {
  const t = msg.type || 'text';
  if (t === 'text') {
    bubble.textContent = msg.content;
  } else if (t === 'image') {
    bubble.classList.add('bubble-media');
    const img = el('img');
    img.src = `data:${msg.mime};base64,${msg.data}`;
    img.style.cssText = 'max-width:220px;max-height:300px;border-radius:10px;display:block;cursor:zoom-in;';
    img.onclick = () => openLightbox(`data:${msg.mime};base64,${msg.data}`);
    bubble.appendChild(img);
  } else if (t === 'video') {
    bubble.classList.add('bubble-media');
    const video = el('video');
    const vBytes = Uint8Array.from(atob(msg.data), c => c.charCodeAt(0));
    const vBlob = new Blob([vBytes], { type: msg.mime || 'video/mp4' });
    video.src = URL.createObjectURL(vBlob);
    video.controls = true;
    video.playsInline = true;
    video.style.cssText = 'max-width:240px;max-height:300px;border-radius:10px;display:block;';
    bubble.appendChild(video);
  } else if (t === 'audio') {
    const audio = el('audio');
    audio.src = `data:${msg.mime};base64,${msg.data}`;
    audio.controls = true;
    audio.style.cssText = 'max-width:220px;display:block;';
    bubble.appendChild(audio);
  } else {
    // 文件
    const wrap = el('div', 'file-bubble');
    wrap.innerHTML = `<div class="file-icon">📎</div><div class="file-info"><div class="file-name">${escHtml(msg.name||'文件')}</div><div class="file-size">${fmtSize(msg.size||0)}</div></div>`;
    wrap.style.cursor = 'pointer';
    wrap.onclick = () => downloadFile(msg.data, msg.name, msg.mime);
    bubble.appendChild(wrap);
  }
}

function openLightbox(src) {
  const lb = el('div', 'lightbox');
  lb.innerHTML = `<img src="${src}" style="max-width:95vw;max-height:90vh;border-radius:8px;" />`;
  lb.onclick = () => lb.remove();
  document.body.appendChild(lb);
}

function downloadFile(b64, name, mime) {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name || 'file';
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

function removeMsg(msgId) {
  const els = document.querySelectorAll(`[data-msg-id="${msgId}"]`);
  console.log("[removeMsg]", msgId, "found:", els.length);
  els.forEach(e => e.remove());
}

function showMsgMenu(msgId, isSelf, anchor) {
  document.querySelector('.msg-actions')?.remove();
  const menu = el('div', 'msg-actions');
  const txt = anchor.textContent.trim();
  if (txt) {
    const copyBtn = el('button','msg-action-btn','📋 复制');
    copyBtn.onclick = () => { navigator.clipboard?.writeText(txt); menu.remove(); };
    menu.appendChild(copyBtn);
  }
  // Telegram风格：任何消息都可撤回（对所有人生效）
  const retBtn = el('button','msg-action-btn danger','↩ 撤回');
  retBtn.onclick = () => { removeMsg(msgId); wsSend({ type:'retract', msgId }); menu.remove(); };
  menu.appendChild(retBtn);
  // 计算 fixed 定位位置，避免被头部遮挡
  document.body.appendChild(menu);
  const rect = anchor.getBoundingClientRect();
  const menuH = menu.offsetHeight || 90;
  const headerH = 56;
  let top, left;
  if (rect.top - menuH - 6 > headerH) {
    top = rect.top - menuH - 6;  // 向上弹
  } else {
    top = rect.bottom + 6;  // 向下弹
  }
  left = isSelf ? Math.max(8, rect.right - 140) : Math.min(rect.left, window.innerWidth - 148);
  menu.style.top = top + 'px';
  menu.style.left = left + 'px';
  menu.style.right = 'auto';
  menu.style.bottom = 'auto';
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once:true }), 10);
}

// ── 成员面板 ──────────────────────────────────────
function showMembersPanel() {
  document.querySelector('.overlay')?.remove();
  document.querySelector('.members-panel')?.remove();
  const overlay = el('div','overlay');
  const panel = el('div','members-panel');
  const header = el('div','members-header');
  header.innerHTML = `<span>成员 (${Object.keys(state.members).length})</span>`;
  const closeBtn = el('button','header-btn','✕');
  closeBtn.onclick = () => { overlay.remove(); panel.remove(); };
  overlay.onclick = () => { overlay.remove(); panel.remove(); };
  header.appendChild(closeBtn); panel.appendChild(header);
  const shareDiv = el('div','');
  shareDiv.style.padding = '12px 12px 0';
  shareDiv.innerHTML = `<div class="field-label" style="margin-bottom:6px">房间ID（分享给朋友）</div>`;
  const roomShare = el('div','room-share');
  roomShare.innerHTML = `<div class="room-id-text">${escHtml(state.roomId)}</div><span class="copy-hint">点击复制</span>`;
  roomShare.onclick = () => {
    navigator.clipboard?.writeText(state.roomId);
    roomShare.querySelector('.copy-hint').textContent = '已复制!';
    setTimeout(() => roomShare.querySelector('.copy-hint').textContent = '点击复制', 2000);
  };
  shareDiv.appendChild(roomShare); panel.appendChild(shareDiv);
  const list = el('div','members-list');
  for (const [uid, m] of Object.entries(state.members)) {
    const item = el('div','member-item');
    const av = el('div','member-avatar'); av.textContent = (m.nickname||'?')[0].toUpperCase();
    const info = el('div','member-info');
    info.innerHTML = `<div class="member-name">${escHtml(m.nickname||'匿名')}${uid===state.userId?' (我)':''}</div><div class="member-key">${m.pubKey?m.pubKey.slice(0,16)+'...':'密钥交换中'}</div>`;
    item.appendChild(av); item.appendChild(info);
    if (m.sharedKey) { const t = el('span','self-tag'); t.textContent='🔒'; item.appendChild(t); }
    list.appendChild(item);
  }
  panel.appendChild(list);
  const footer = el('div','');
  footer.style.cssText = 'padding:12px;border-top:1px solid var(--border);font-size:11px;color:var(--text-muted);line-height:1.7';
  footer.innerHTML = '<div>🔒 消息端对端加密，服务器无法读取</div><div>🔥 撤回消息立即销毁，无任何痕迹</div><div>📎 图片/视频/文件全程加密传输</div>';
  panel.appendChild(footer);
  document.body.appendChild(overlay); document.body.appendChild(panel);
}

// ── WebSocket ─────────────────────────────────────
const WS_DELAYS = [1000, 2000, 4000, 8000, 15000];
function getWsUrl() { return `${location.protocol==='https:'?'wss':'ws'}://${location.host}/ws`; }
function wsSend(data) { if (state.ws?.readyState === 1) state.ws.send(JSON.stringify(data)); }

function updateHeader() {
  const sub = $('header-sub'); if (!sub) return;
  const count = Object.keys(state.members).length;
  sub.innerHTML = state.connected ? `<span class="online-dot"></span>${count} 人在线` : '连接中...';
}

function showToast(connecting) {
  const t = $('conn-toast'); if (!t) return;
  if (state.connected) { t.style.display='none'; return; }
  t.style.display = 'flex';
  $('conn-dot').className = 'conn-dot ' + (connecting?'connecting':'disconnected');
  $('conn-text').textContent = connecting ? '正在连接...' : '连接已断开，重连中';
}

function updateTyping(userId, nickname, isTyping) {
  const bar = $('typing-bar'); if (!bar) return;
  if (!window._typing) window._typing = {};
  if (isTyping) window._typing[userId] = nickname; else delete window._typing[userId];
  const names = Object.values(window._typing);
  bar.innerHTML = names.length ? `<div class="typing-dots"><span></span><span></span><span></span></div>${names.join('、')} 正在输入` : '';
}

function connectWS() {
  const ws = new WebSocket(getWsUrl());
  state.ws = ws; showToast(true);
  ws.onopen = () => {
    state.reconnectCount = 0; state.connected = true; showToast(false); updateHeader();
    ws.send(JSON.stringify({ type:'join', roomId:state.roomId, publicKey:state.pubKeyB64, nickname:state.nickname }));
  };
  ws.onmessage = async (e) => { let msg; try { msg=JSON.parse(e.data); } catch { return; } await handleMsg(msg); };
  ws.onclose = (e) => {
    state.connected = false; updateHeader(); if (e.code===1000) return; showToast(false);
    const delay = WS_DELAYS[Math.min(state.reconnectCount, WS_DELAYS.length-1)]; state.reconnectCount++;
    state.reconnectTimer = setTimeout(connectWS, delay);
  };
  ws.onerror = () => ws.close();
}

async function handleMsg(msg) {
  switch (msg.type) {
    case 'joined': {
      state.userId = msg.userId;
      // 重连时清空旧成员，防止重复
      state.members = {};
      // 加入自己
      state.members[msg.userId] = { nickname:state.nickname, pubKey:state.pubKeyB64, sharedKey:null };
      // 与房间内其他成员建立密钥
      for (const m of msg.members) {
        if (m.userId === msg.userId) continue;
        state.members[m.userId] = { nickname:m.nickname, pubKey:m.publicKey, sharedKey:null };
        try {
          const pub = await importPublicKey(m.publicKey);
          state.members[m.userId].sharedKey = await deriveSharedKey(state.keyPair.privateKey, pub);
        } catch(e) { console.error('密钥协商失败',e); }
      }
      state.connected = true; showToast(false); updateHeader(); break;
    }
    case 'member_joined': {
      // 忽略自己加入的广播（重连场景）
      if (msg.userId === state.userId) break;
      // 忽略已存在的成员（防重复）
      if (state.members[msg.userId]) break;
      state.members[msg.userId] = { nickname:msg.nickname, pubKey:msg.publicKey, sharedKey:null };
      try {
        const pub = await importPublicKey(msg.publicKey);
        state.members[msg.userId].sharedKey = await deriveSharedKey(state.keyPair.privateKey, pub);
      } catch(e) { console.error('密钥协商失败',e); }
      updateHeader();
      appendMsg({ msgId:'sys-'+Date.now()+Math.random(), isSystem:true, content:`${msg.nickname} 加入了房间`, ts:Date.now() });
      break;
    }
    case 'member_left': {
      const nick = state.members[msg.userId]?.nickname || '用户';
      delete state.members[msg.userId]; updateHeader();
      appendMsg({ msgId:'sys-'+Date.now(), isSystem:true, content:`${nick} 离开了房间`, ts:Date.now() });
      break;
    }
    case 'message': {
      // 自己发的消息广播回来：只替换 pending 占位的 msgId，不需要解密
      if (msg.senderId === state.userId) {
        if (msg.pendingId) {
          const pending = document.querySelector(`[data-msg-id="${msg.pendingId}"]`);
          if (pending) {
            pending.dataset.msgId = msg.msgId;
            const statusEl = pending.querySelector('.msg-status');
            if (statusEl) statusEl.textContent = '✓';
          }
        }
        break; // 自己的消息已经乐观渲染过了，不重复添加
      }
      // 对方的消息：解密并渲染
      const sender = state.members[msg.senderId];
      if (!sender?.sharedKey) break;
      const myEnc = msg.recipientKeys?.[state.userId];
      if (!myEnc) break;
      const payloadStr = await decryptMsg(sender.sharedKey, myEnc);
      if (!payloadStr) break;
      let payload;
      try { payload = JSON.parse(payloadStr); } catch { payload = { type:'text', content: payloadStr }; }
      appendMsg({ msgId:msg.msgId, senderId:msg.senderId, senderNick:sender.nickname, ts:msg.ts, status:'delivered', ...payload });
      wsSend({ type:'read', msgId:msg.msgId });
      break;
    }
    case 'retract': console.log('[RETRACT] removing', msg.msgId); removeMsg(msg.msgId); break;
    case 'typing': if (msg.userId!==state.userId) updateTyping(msg.userId, msg.nickname, msg.isTyping); break;
    case 'read': {
      const s = document.querySelector(`[data-msg-id="${msg.msgId}"] .msg-status`);
      if (s) s.textContent = '✓✓'; break;
    }
  }
}

// ── 启动 ──────────────────────────────────────────
renderLobby();
