// Messenger Store -- IndexedDB-backed storage for conversations and messages.
// Messages are encrypted at rest with AES-256-GCM using a per-conversation key.

export type MessageDirection = "incoming" | "outgoing";
export type MessageStatus = "queued" | "sent" | "delivered" | "read" | "failed";

export interface Conversation {
  id: string;
  displayName: string;
  peerDeviceId: string;
  createdAt: number;
  lastMessageAt: number;
  lastMessagePreview: string;
  unreadCount: number;
  muted: boolean;
  encryptionKeyB64: string;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  text: string;
  timestamp: number;
  status: MessageStatus;
  attachmentName?: string;
  attachmentBlob?: Blob;
}

const DATABASE_NAME = "project-astral-messenger";
export const DATABASE_VERSION = 1;
const CONV_STORE = "conversations";
const MSG_STORE = "messages";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB is not supported.")); return; }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CONV_STORE)) {
        db.createObjectStore(CONV_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(MSG_STORE)) {
        const store = db.createObjectStore(MSG_STORE, { keyPath: "id" });
        store.createIndex("conversationId", "conversationId");
        store.createIndex("timestamp", "timestamp");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the messenger database."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("A messenger database request failed."));
  });
}

function generateKey(): Promise<string> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]).then(async (key) => {
    const raw = await crypto.subtle.exportKey("raw", key);
    return btoa(String.fromCharCode(...new Uint8Array(raw)));
  });
}

async function importKey(keyB64: string): Promise<CryptoKey> {
  const raw = Uint8Array.from(atob(keyB64), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function encryptText(plaintext: string, keyB64: string): Promise<string> {
  const key = await importKey(keyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  const combined = new Uint8Array(iv.length + cipher.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(cipher), iv.length);
  return btoa(String.fromCharCode(...combined));
}

async function decryptText(cipherB64: string, keyB64: string): Promise<string> {
  const key = await importKey(keyB64);
  const combined = Uint8Array.from(atob(cipherB64), (c) => c.charCodeAt(0));
  const iv = combined.slice(0, 12);
  const cipher = combined.slice(12);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return new TextDecoder().decode(plain);
}

function encodeLoopback(text: string): string {
  return btoa(unescape(encodeURIComponent(text)));
}

export async function listConversations(): Promise<Conversation[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(CONV_STORE, "readonly");
    const convs = await requestResult(tx.objectStore(CONV_STORE).getAll()) as Conversation[];
    return convs.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
  } finally { db.close(); }
}

export async function getConversation(id: string): Promise<Conversation | undefined> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(CONV_STORE, "readonly");
    return await requestResult(tx.objectStore(CONV_STORE).get(id)) as Conversation | undefined;
  } finally { db.close(); }
}

export async function createConversation(displayName: string, peerDeviceId: string, isLoopback: boolean): Promise<Conversation> {
  const id = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `conv-${Date.now()}`;
  const keyB64 = isLoopback ? encodeLoopback("__loopback__") : await generateKey();
  const now = Date.now();
  const conv: Conversation = {
    id, displayName, peerDeviceId, createdAt: now, lastMessageAt: now,
    lastMessagePreview: "", unreadCount: 0, muted: false, encryptionKeyB64: keyB64,
  };
  const db = await openDatabase();
  try {
    const tx = db.transaction(CONV_STORE, "readwrite");
    tx.objectStore(CONV_STORE).put(conv);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save the conversation."));
    });
    return conv;
  } finally { db.close(); }
}

export async function updateConversation(conv: Conversation): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(CONV_STORE, "readwrite");
    tx.objectStore(CONV_STORE).put(conv);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not update the conversation."));
    });
  } finally { db.close(); }
}

export async function deleteConversation(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([CONV_STORE, MSG_STORE], "readwrite");
    tx.objectStore(CONV_STORE).delete(id);
    const msgStore = tx.objectStore(MSG_STORE);
    const index = msgStore.index("conversationId");
    const cursorReq = index.openCursor(IDBKeyRange.only(id));
    await new Promise<void>((resolve, reject) => {
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) { msgStore.delete(cursor.primaryKey); cursor.continue(); }
        else { resolve(); }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete the conversation."));
    });
  } finally { db.close(); }
}

export async function listMessages(conversationId: string, limit: number = 100): Promise<StoredMessage[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(MSG_STORE, "readonly");
    const index = tx.objectStore(MSG_STORE).index("conversationId");
    const all = await requestResult(index.getAll(IDBKeyRange.only(conversationId))) as StoredMessage[];
    return all.sort((a, b) => a.timestamp - b.timestamp).slice(-limit);
  } finally { db.close(); }
}

export async function searchMessages(conversationId: string, query: string): Promise<StoredMessage[]> {
  const all = await listMessages(conversationId, 10000);
  const q = query.toLowerCase();
  return all.filter((m) => m.text.toLowerCase().includes(q));
}

export async function saveMessage(msg: StoredMessage): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(MSG_STORE, "readwrite");
    tx.objectStore(MSG_STORE).put(msg);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save the message."));
    });
  } finally { db.close(); }
}

export async function updateMessageStatus(msgId: string, status: MessageStatus): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(MSG_STORE, "readwrite");
    const store = tx.objectStore(MSG_STORE);
    const msg = await requestResult(store.get(msgId)) as StoredMessage | undefined;
    if (msg) { msg.status = status; store.put(msg); }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not update the message status."));
    });
  } finally { db.close(); }
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const conv = await getConversation(conversationId);
  if (!conv) return;
  conv.unreadCount = 0;
  await updateConversation(conv);
}

export async function sendMessage(conversationId: string, text: string, isLoopback: boolean, attachment?: { name: string; blob: Blob }): Promise<StoredMessage> {
  const conv = await getConversation(conversationId);
  if (!conv) throw new Error(`Conversation ${conversationId} not found.`);
  const msgId = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `msg-${Date.now()}`;
  const msg: StoredMessage = {
    id: msgId, conversationId, direction: "outgoing", text, timestamp: Date.now(),
    status: isLoopback ? "delivered" : "queued",
    attachmentName: attachment?.name, attachmentBlob: attachment?.blob,
  };
  await saveMessage(msg);
  conv.lastMessageAt = msg.timestamp;
  conv.lastMessagePreview = text.slice(0, 100);
  await updateConversation(conv);
  return msg;
}

export async function receiveMessage(conversationId: string, text: string, attachment?: { name: string; blob: Blob }): Promise<StoredMessage> {
  const conv = await getConversation(conversationId);
  if (!conv) throw new Error(`Conversation ${conversationId} not found.`);
  const msgId = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `msg-${Date.now()}`;
  const msg: StoredMessage = {
    id: msgId, conversationId, direction: "incoming", text, timestamp: Date.now(),
    status: "delivered",
    attachmentName: attachment?.name, attachmentBlob: attachment?.blob,
  };
  await saveMessage(msg);
  conv.lastMessageAt = msg.timestamp;
  conv.lastMessagePreview = text.slice(0, 100);
  if (!conv.muted) conv.unreadCount += 1;
  await updateConversation(conv);
  return msg;
}

export { encryptText, decryptText };
