import React, { useState } from 'react';
import { useChatStore } from '../store.js';

function MemberAvatar({ name }) {
  return (
    <div className="member-avatar">
      {(name || '?')[0].toUpperCase()}
    </div>
  );
}

export default function MembersPanel({ onClose }) {
  const { members, userId, roomId } = useChatStore(s => ({
    members: s.members,
    userId: s.userId,
    roomId: s.roomId,
  }));
  const [copied, setCopied] = useState(false);

  const memberList = Object.values(members);

  function copyRoomId() {
    navigator.clipboard?.writeText(roomId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <>
      <div className="overlay" onClick={onClose} />
      <div className="members-panel">
        <div className="members-header">
          <span>成员 ({memberList.length})</span>
          <button className="header-btn" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div style={{padding:'12px 12px 0'}}  >
          <div className="field-label" style={{marginBottom:'6px'}}>房间ID（分享给朋友）</div>
          <div className="room-share" onClick={copyRoomId}>
            <div className="room-id-text">{roomId}</div>
            <span className="copy-hint">{copied ? '已复制!' : '点击复制'}</span>
          </div>
        </div>

        <div className="members-list">
          {memberList.map(m => (
            <div className="member-item" key={m.userId}>
              <MemberAvatar name={m.nickname} />
              <div className="member-info">
                <div className="member-name">
                  {m.nickname || '匿名'}
                  {m.userId === userId && ' (我)'}
                </div>
                <div className="member-key">
                  {m.publicKey ? m.publicKey.slice(0, 16) + '...' : '密钥交换中'}
                </div>
              </div>
              {m.sharedKey && <span className="self-tag" title="E2E密钥已建立">🔒</span>}
            </div>
          ))}
        </div>

        <div style={{padding:'12px',borderTop:'1px solid var(--border)',fontSize:'11px',color:'var(--text-muted)',lineHeight:'1.7'}}>
          <div>🔒 消息端对端加密，服务器无法读取</div>
          <div>🔥 撤回消息立即销毁，无任何痕迹</div>
          <div>🚫 服务器不存储任何消息内容</div>
        </div>
      </div>
    </>
  );
}
