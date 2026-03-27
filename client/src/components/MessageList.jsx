import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useChatStore } from '../store.js';

function formatTime(ts) {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

function Avatar({ name, self }) {
  const letter = (name || '?')[0].toUpperCase();
  return <div className={`msg-avatar${self ? ' self' : ''}`}>{letter}</div>;
}

function Message({ msg, isSelf, onRetract }) {
  const [showActions, setShowActions] = useState(false);
  const longPressTimer = useRef(null);
  const { members, userId } = useChatStore(s => ({ members: s.members, userId: s.userId }));
  const senderNick = isSelf ? '我' : (members[msg.senderId]?.nickname || msg.senderNick || '用户');

  function startLongPress() {
    longPressTimer.current = setTimeout(() => setShowActions(true), 480);
  }
  function cancelLongPress() {
    clearTimeout(longPressTimer.current);
  }

  return (
    <div className={`msg-row${isSelf ? ' self' : ''}`}>
      {!isSelf && <Avatar name={senderNick} />}
      <div className="msg-body">
        {!isSelf && <div className="msg-sender">{senderNick}</div>}
        <div
          className="msg-bubble"
          onTouchStart={startLongPress}
          onTouchEnd={cancelLongPress}
          onTouchMove={cancelLongPress}
          onContextMenu={e => { e.preventDefault(); setShowActions(v => !v); }}
        >
          {msg.content}
          {showActions && (
            <div className="msg-actions">
              <button className="msg-action-btn" onClick={() => { navigator.clipboard?.writeText(msg.content); setShowActions(false); }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
                复制
              </button>
              {isSelf && (
                <button className="msg-action-btn danger" onClick={() => { onRetract(msg.msgId); setShowActions(false); }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 102.13-9.36L1 10"/></svg>
                  撤回
                </button>
              )}
            </div>
          )}
        </div>
        <div className="msg-meta">
          <span>{formatTime(msg.ts)}</span>
          {isSelf && (
            <span className="msg-status">
              {msg.status === 'read' ? '✓✓' : msg.status === 'delivered' ? '✓✓' : '✓'}
            </span>
          )}
          <span className="enc-badge">🔒</span>
        </div>
      </div>
      {isSelf && <Avatar name={senderNick} self />}
    </div>
  );
}

export default function MessageList({ onRetract }) {
  const { messages, userId } = useChatStore(s => ({ messages: s.messages, userId: s.userId }));
  const bottomRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (isNearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="msg-list" ref={listRef} style={{alignItems:'center',justifyContent:'center'}}>
        <div style={{textAlign:'center',color:'var(--text-muted)',fontSize:'13px',lineHeight:'1.8'}}>
          <div style={{fontSize:'32px',marginBottom:'8px'}}>🔒</div>
          <div>消息已端对端加密</div>
          <div style={{fontSize:'11px',marginTop:'4px'}}>发送第一条消息开始聊天</div>
        </div>
      </div>
    );
  }

  return (
    <div className="msg-list" ref={listRef}>
      {messages.map(msg => (
        <Message
          key={msg.msgId}
          msg={msg}
          isSelf={msg.senderId === userId}
          onRetract={onRetract}
        />
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
