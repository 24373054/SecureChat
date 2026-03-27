import React, { useRef, useState, useCallback } from 'react';

export default function ChatInput({ onSend, disabled }) {
  const [text, setText] = useState('');
  const textareaRef = useRef(null);
  const typingTimer = useRef(null);
  const [isTyping, setIsTyping] = useState(false);

  function autoResize() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 100) + 'px';
  }

  function handleChange(e) {
    setText(e.target.value);
    autoResize();
    if (!isTyping) {
      setIsTyping(true);
      onSend?.({ __typing: true });
    }
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      setIsTyping(false);
      onSend?.({ __typing: false });
    }, 2000);
  }

  function handleSend() {
    const content = text.trim();
    if (!content || disabled) return;
    onSend({ content });
    setText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    clearTimeout(typingTimer.current);
    setIsTyping(false);
    onSend?.({ __typing: false });
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="chat-input-area">
      <div className="input-wrap">
        <textarea
          ref={textareaRef}
          className="msg-textarea"
          placeholder="输入消息..."
          value={text}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          rows={1}
          disabled={disabled}
        />
      </div>
      <button
        className="send-btn"
        onClick={handleSend}
        disabled={!text.trim() || disabled}
        aria-label="发送"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="22" y1="2" x2="11" y2="13" />
          <polygon points="22 2 15 22 11 13 2 9 22 2" />
        </svg>
      </button>
    </div>
  );
}
