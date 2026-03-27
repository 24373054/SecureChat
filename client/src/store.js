/**
 * store.js - 全局状态管理 (Zustand)
 * 所有消息仅存在内存中，不写入localStorage
 * 撤回时立即从内存中清除
 */
import { create } from 'zustand';

export const useChatStore = create((set, get) => ({
  // 身份
  userId: null,
  nickname: '',
  roomId: null,
  keyPair: null,
  publicKeyBase64: null,

  // 成员表: userId -> { userId, publicKey, nickname, sharedKey }
  members: {},

  // 消息列表（仅内存，不持久化）
  // { msgId, senderId, senderNick, content, ts, status: 'sent'|'delivered'|'read', retracted }
  messages: [],

  // 输入中的用户
  typingUsers: {},

  // 连接状态
  connected: false,
  connecting: false,
  phase: 'lobby', // 'lobby' | 'chat'

  // 设置身份
  setIdentity: (userId, nickname, keyPair, publicKeyBase64) =>
    set({ userId, nickname, keyPair, publicKeyBase64 }),

  setRoom: (roomId) => set({ roomId, phase: 'chat' }),

  setConnected: (v) => set({ connected: v }),
  setConnecting: (v) => set({ connecting: v }),

  // 成员管理
  addMember: (member) =>
    set(s => ({ members: { ...s.members, [member.userId]: member } })),

  removeMember: (userId) =>
    set(s => {
      const m = { ...s.members };
      delete m[userId];
      return { members: m };
    }),

  updateMemberSharedKey: (userId, sharedKey) =>
    set(s => ({
      members: {
        ...s.members,
        [userId]: { ...s.members[userId], sharedKey }
      }
    })),

  // 消息操作
  addMessage: (msg) =>
    set(s => ({ messages: [...s.messages, msg] })),

  // 撤回：彻底从内存移除，不保留任何痕迹
  retractMessage: (msgId) =>
    set(s => ({ messages: s.messages.filter(m => m.msgId !== msgId) })),

  updateMessageStatus: (msgId, status) =>
    set(s => ({
      messages: s.messages.map(m => m.msgId === msgId ? { ...m, status } : m)
    })),

  // 输入状态
  setTyping: (userId, nickname, isTyping) =>
    set(s => {
      const t = { ...s.typingUsers };
      if (isTyping) t[userId] = nickname;
      else delete t[userId];
      return { typingUsers: t };
    }),

  // 退出房间：清空所有数据
  reset: () => set({
    userId: null, nickname: '', roomId: null,
    keyPair: null, publicKeyBase64: null,
    members: {}, messages: [], typingUsers: {},
    connected: false, connecting: false, phase: 'lobby',
  }),
}));
