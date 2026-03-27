/**
 * crypto-utils.js - 端对端加密工具（Web Crypto API 原生）
 */

// 安全的 Uint8Array 转 base64（避免大文件爆栈）
function u8ToBase64(u8) {
  let str = '';
  const chunk = 8192;
  for (let i = 0; i < u8.length; i += chunk) {
    str += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return btoa(str);
}

export async function generateKeyPair() {
  const kp = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']
  );
  const raw = await crypto.subtle.exportKey('spki', kp.publicKey);
  return {
    keyPair: kp,
    publicKeyBase64: u8ToBase64(new Uint8Array(raw)),
  };
}

export async function importPublicKey(b64) {
  const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return crypto.subtle.importKey('spki', raw, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
}

export async function deriveSharedKey(myPrivKey, theirPubKey) {
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: theirPubKey },
    myPrivKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptMsg(sharedKey, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, sharedKey, new TextEncoder().encode(text)
  );
  const buf = new Uint8Array(12 + ct.byteLength);
  buf.set(iv); buf.set(new Uint8Array(ct), 12);
  return u8ToBase64(buf);
}

export async function decryptMsg(sharedKey, b64) {
  try {
    const buf = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: buf.slice(0, 12) }, sharedKey, buf.slice(12)
    );
    return new TextDecoder().decode(pt);
  } catch { return null; }
}

export function genRoomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}
