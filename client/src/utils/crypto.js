/**
 * crypto.js - 端对端加密核心
 * 使用 Web Crypto API (浏览器原生)
 * - ECDH P-256 密钥协商
 * - AES-GCM-256 消息加密
 * - 每条消息独立随机IV
 * 服务器永远看不到明文
 */

// 生成 ECDH 密钥对（用于密钥协商）
export async function generateKeyPair() {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey']
  );
  const publicKeyRaw = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  return {
    keyPair,
    publicKeyBase64: btoa(String.fromCharCode(...new Uint8Array(publicKeyRaw))),
  };
}

// 从Base64导入对方公钥
export async function importPublicKey(base64) {
  const raw = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  return crypto.subtle.importKey(
    'spki', raw,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
}

// ECDH 派生共享密钥（AES-GCM-256）
export async function deriveSharedKey(myPrivateKey, theirPublicKey) {
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: theirPublicKey },
    myPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

// 加密消息（AES-GCM，随机IV）
export async function encryptMessage(sharedKey, plaintext) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    encoded
  );
  // 拼接 IV + 密文，Base64编码
  const combined = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.byteLength);
  return btoa(String.fromCharCode(...combined));
}

// 解密消息
export async function decryptMessage(sharedKey, base64Payload) {
  try {
    const combined = Uint8Array.from(atob(base64Payload), c => c.charCodeAt(0));
    const iv = combined.slice(0, 12);
    const ciphertext = combined.slice(12);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      sharedKey,
      ciphertext
    );
    return new TextDecoder().decode(plaintext);
  } catch {
    return null; // 解密失败（密钥不匹配或数据损坏）
  }
}

// 生成随机房间ID（32字节hex）
export function generateRoomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

// 安全清除内存中的敏感数据（尽力而为）
export function secureWipe(obj) {
  if (!obj) return;
  Object.keys(obj).forEach(k => { obj[k] = null; });
}
