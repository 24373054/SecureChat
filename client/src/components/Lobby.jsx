import React, { useState } from 'react';
import { useChatStore } from '../store.js';
import { generateKeyPair, generateRoomId } from '../utils/crypto.js';

export default function Lobby({ onJoin }) {
  const [nickname, setNickname] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [mode, setMode] = useState('home');
  const [loading, setLoading] = useState(false);
  const setIdentity = useChatStore(s => s.setIdentity);

  async function handleStart(roomId) {
    if (!nickname.trim()) return;
    setLoading(true);
    const { keyPair, publicKeyBase64 } = await generateKeyPair();
    setIdentity(null, nickname.trim(), keyPair, publicKeyBase64);
    onJoin(roomId);
  }

  async function handleCreate() {
    const roomId = generateRoomId();
    await handleStart(roomId);
  }

  async function handleJoin() {
    const roomId = roomInput.trim();
    if (!roomId) return;
    await handleStart(roomId);
  }

  return (
    <div className="lobby fade-in">
      <div className="lobby-logo">
        <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
          <circle cx="28" cy="28" r="28" fill="rgba(59,130,246,0.12)" />
          <circle cx="28" cy="28" r="20" fill="rgba(59,130,246,0.18)" />
          <rect x="18" y="20" width="20" height="12" rx="3" stroke="#3b82f6" strokeWidth="1.5" fill="rgba(59,130,246,0.1)" />
          <path d="M22 38l3-6h6l3 6" stroke="#3b82f6" strokeWidth="1.5" strokeLinejoin="round" fill="none" />
          <circle cx="28" cy="26" r="2" fill="#60a5fa" />
          <path d="M24 26h1m6 0h1" stroke="#60a5fa" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <div className="lobby-title">SecureChat</div>
        <div className="lobby-subtitle">
          <span style={{color:'#22c55e'}}>●</span>
          端对端加密 · 阅后即焚
        </div>
      </div>

      {mode === 'home' && (
        <div className="lobby-card">
          <div>
            <div className="field-label">你的昵称</div>
            <input
              className="field-input"
              placeholder="输入昵称..."
              value={nickname}
              onChange={e => setNickname(e.target.value)}
              maxLength={20}
              autoFocus
              onKeyDown={e => e.key === 'Enter' && nickname.trim() && setMode('create')}
            />
          </div>
          <button
            className="btn-primary"
            disabled={!nickname.trim()}
            onClick={() => setMode('create')}
          >创建新房间</button>
          <div className="divider">或</div>
          <button
            className="btn-secondary"
            disabled={!nickname.trim()}
            onClick={() => setMode('join')}
          >加入已有房间</button>
          <div className="security-badge">
            <span>✓</span> E2E加密&nbsp;&nbsp;
            <span>✓</span> 零服务器存储&nbsp;&nbsp;
            <span>✓</span> 撤回即删
          </div>
        </div>
      )}

      {mode === 'create' && (
        <div className="lobby-card">
          <div style={{fontSize:'13px',color:'var(--text-secondary)',lineHeight:'1.6'}}>
            创建一个新的加密房间，分享房间ID给对方即可开始聊天。
            <br/><br/>
            所有消息均在你的设备上加密，服务器只能看到乱码。
          </div>
          <button
            className="btn-primary"
            disabled={loading}
            onClick={handleCreate}
          >{loading ? '正在生成密钥...' : '创建房间'}</button>
          <button className="btn-secondary" onClick={() => setMode('home')}>返回</button>
        </div>
      )}

      {mode === 'join' && (
        <div className="lobby-card">
          <div>
            <div className="field-label">房间ID</div>
            <input
              className="field-input"
              placeholder="粘贴房间ID..."
              value={roomInput}
              onChange={e => setRoomInput(e.target.value)}
              autoFocus
              onKeyDown={e => e.key === 'Enter' && handleJoin()}
            />
          </div>
          <button
            className="btn-primary"
            disabled={!roomInput.trim() || loading}
            onClick={handleJoin}
          >{loading ? '正在生成密钥...' : '加入房间'}</button>
          <button className="btn-secondary" onClick={() => setMode('home')}>返回</button>
        </div>
      )}
    </div>
  );
}
