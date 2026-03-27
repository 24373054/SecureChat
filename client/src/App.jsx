import React from 'react';
import { useChatStore } from './store.js';
import Lobby from './components/Lobby.jsx';
import Chat from './components/Chat.jsx';
import './styles/global.css';
import './styles/chat.css';

export default function App() {
  const phase = useChatStore(s => s.phase);
  const setRoom = useChatStore(s => s.setRoom);

  return (
    <div className="app">
      {phase === 'lobby' ? (
        <Lobby onJoin={setRoom} />
      ) : (
        <Chat />
      )}
    </div>
  );
}
