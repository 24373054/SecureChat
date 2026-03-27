import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';

// 移除 StrictMode 避免 WebSocket 被 double-mount 关闭
ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
);
