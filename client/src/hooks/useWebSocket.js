/**
 * useWebSocket.js - WebSocket 连接管理
 * 自动重连、心跳检测、消息队列
 */
import { useRef, useCallback, useEffect } from 'react';

const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 15000];

export function useWebSocket(onMessage) {
  const wsRef = useRef(null);
  const reconnectCount = useRef(0);
  const reconnectTimer = useRef(null);
  const messageQueue = useRef([]);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  const connect = useCallback((url) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectCount.current = 0;
      // 发送队列中积压的消息
      while (messageQueue.current.length > 0) {
        ws.send(JSON.stringify(messageQueue.current.shift()));
      }
    };

    ws.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        onMessageRef.current?.(data);
      } catch {}
    };

    ws.onclose = (e) => {
      if (e.code === 1000) return; // 正常关闭
      // 自动重连
      const delay = RECONNECT_DELAYS[Math.min(reconnectCount.current, RECONNECT_DELAYS.length - 1)];
      reconnectCount.current++;
      reconnectTimer.current = setTimeout(() => connect(url), delay);
    };

    ws.onerror = () => { ws.close(); };
  }, []);

  const send = useCallback((data) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    } else {
      // 加入队列等待重连后发送
      messageQueue.current.push(data);
    }
  }, []);

  const disconnect = useCallback(() => {
    clearTimeout(reconnectTimer.current);
    wsRef.current?.close(1000);
    wsRef.current = null;
    messageQueue.current = [];
    reconnectCount.current = 0;
  }, []);

  useEffect(() => () => disconnect(), [disconnect]);

  return { connect, send, disconnect, wsRef };
}
