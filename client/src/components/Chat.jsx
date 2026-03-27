import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useChatStore } from '../store.js';
import { useWebSocket } from '../hooks/useWebSocket.js';
import {
  importPublicKey,
  deriveSharedKey,
  encryptMessage,
  decryptMessage,
} from '../utils/crypto.js';
import MessageList from './MessageList.jsx';
import ChatInput from './ChatInput.jsx';
import MembersPanel from './MembersPanel.jsx';

function getWsUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

export default function Chat() {
  const [showMembers, setShowMembers] = useState(false);

  // 用 ref 持有 store actions，避免 useCallback 闭包陈旧问题
  const storeRef = useRef(null);
  storeRef.current = useChatStore.getState();

  const connected = useChatStore(s => s.connected);
  const connecting = useChatStore(s => s.connecting);
  const members = useChatStore(s => s.members);
  const typingUsers = useChatStore(s => s.typingUsers);
  const memberCount = Object.keys(members).length;
  const typingList = Object.values(typingUsers).filter(Boolean);

  // 稳定的消息处理函数（不在 deps 里放 store state）
  const handleMessage = useCallback(async (msg) => {
    const s = useChatStore.getState();
    switch (msg.type) {
      case 'joined': {
        // 更新自己的 userId
        s.setIdentity(msg.userId, s.nickname, s.keyPair, s.publicKeyBase64);
        // 先加自己
        s.addMember({
          userId: msg.userId,
          publicKey: s.publicKeyBase64,
          nickname: s.nickname,
        });
        // 与已有成员建立密钥
        for (const m of msg.members) {
          if (m.userId === msg.userId) continue;
          s.addMember(m);
          try {
            const theirPubKey = await importPublicKey(m.publicKey);
            const sharedKey = await deriveSharedKey(s.keyPair.privateKey, theirPubKey);
            useChatStore.getState().updateMemberSharedKey(m.userId, sharedKey);
          } catch (e) {
            console.error('密钥协商失败', e);
          }
        }
        s.setConnected(true);
        s.setConnecting(false);
        break;
      }
      case 'member_joined': {
        const cur = useChatStore.getState();
        s.addMember({ userId: msg.userId, publicKey: msg.publicKey, nickname: msg.nickname });
        try {
          const theirPubKey = await importPublicKey(msg.publicKey);
          const sharedKey = await deriveSharedKey(cur.keyPair.privateKey, theirPubKey);
          useChatStore.getState().updateMemberSharedKey(msg.userId, sharedKey);
        } catch (e) {
          console.error('密钥协商失败', e);
        }
        s.addMessage({
          msgId: `sys-${Date.now()}-${Math.random()}`,
          senderId: '__system__',
          content: `${msg.nickname} 加入了房间`,
          ts: msg.joinedAt || Date.now(),
          status: 'delivered',
          isSystem: true,
        });
        break;
      }
      case 'member_left': {
        const cur = useChatStore.getState();
        const nick = cur.members[msg.userId]?.nickname || msg.nickname || '用户';
        s.removeMember(msg.userId);
        s.addMessage({
          msgId: `sys-${Date.now()}-${Math.random()}`,
          senderId: '__system__',
          content: `${nick} 离开了房间`,
          ts: Date.now(),
          status: 'delivered',
          isSystem: true,
        });
        break;
      }
      case 'message': {
        const cur = useChatStore.getState();
        const myUserId = cur.userId;
        const sender = cur.members[msg.senderId];
        if (!sender?.sharedKey) break;
        const myEncrypted = msg.recipientKeys?.[myUserId];
        if (!myEncrypted) break;
        const content = await decryptMessage(sender.sharedKey, myEncrypted);
        if (content === null) break;
        s.addMessage({
          msgId: msg.msgId,
          senderId: msg.senderId,
          senderNick: sender?.nickname || '用户',
          content,
          ts: msg.ts,
          status: 'delivered',
        });
        break;
      }
      case 'retract': {
        s.retractMessage(msg.msgId);
        break;
      }
      case 'typing': {
        s.setTyping(msg.userId, msg.nickname, msg.isTyping);
        break;
      }
      case 'read': {
        s.updateMessageStatus(msg.msgId, 'read');
        break;
      }
      default: break;
    }
  }, []); // 空依赖：永远稳定，内部通过 getState() 拿最新值

  const { connect, send, disconnect } = useWebSocket(handleMessage);
  const sendRef = useRef(send);
  sendRef.current = send;

  // 连接 WebSocket（StrictMode 安全）
  useEffect(() => {
    const s = useChatStore.getState();
    s.setConnecting(true);
    connect(getWsUrl());
    return () => {
      disconnect();
      useChatStore.getState().setConnected(false);
    };
  }, []); // eslint-disable-line

  // 连接成功后发送 join
  useEffect(() => {
    if (!connected) return;
    const s = useChatStore.getState();
    sendRef.current({
      type: 'join',
      roomId: s.roomId,
      publicKey: s.publicKeyBase64,
      nickname: s.nickname,
    });
  }, [connected]); // eslint-disable-line

  async function handleSend({ content, __typing }) {
    if (__typing !== undefined) {
      sendRef.current({ type: 'typing', isTyping: __typing });
      return;
    }
    if (!content?.trim()) return;

    const cur = useChatStore.getState();
    const myUserId = cur.userId;

    // 为每个有共享密钥的成员加密
    const recipientKeys = {};
    for (const [uid, m] of Object.entries(cur.members)) {
      if (!m.sharedKey) continue;
      recipientKeys[uid] = await encryptMessage(m.sharedKey, content);
    }

    // 乐观本地显示
    cur.addMessage({
      msgId: `local-${Date.now()}-${Math.random()}`,
      senderId: myUserId,
      senderNick: cur.nickname,
      content,
      ts: Date.now(),
      status: 'sent',
    });

    sendRef.current({ type: 'message', recipientKeys });
  }

  function handleRetract(msgId) {
    useChatStore.getState().retractMessage(msgId);
    sendRef.current({ type: 'retract', msgId });
  }

  return (
    <div className="chat" style={{ position: 'relative' }}>
      <div className="chat-header">
        <div className="chat-header-info">
          <div className="chat-header-title">SecureChat</div>
          <div className="chat-header-sub">
            {connected
              ? <><span className="online-dot" />{memberCount} 人在线</>
              : connecting ? '连接中...' : '已断线'
            }
          </div>
        </div>
        <div className="lock-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0110 0v4" />
          </svg>
        </div>
        <button className="header-btn" onClick={() => setShowMembers(v => !v)} aria-label="成员">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
          </svg>
        </button>
      </div>

      {!connected && (
        <div className="conn-toast">
          <div className={`conn-dot ${connecting ? 'connecting' : 'disconnected'}`} />
          {connecting ? '正在连接...' : '连接已断开，重连中'}
        </div>
      )}

      <MessageList onRetract={handleRetract} />

      <div className="typing-indicator">
        {typingList.length > 0 && (
          <>
            <div className="typing-dots"><span /><span /><span /></div>
            {typingList.join('、')} 正在输入
          </>
        )}
      </div>

      <ChatInput onSend={handleSend} disabled={!connected} />

      {showMembers && <MembersPanel onClose={() => setShowMembers(false)} />}
    </div>
  );
}
