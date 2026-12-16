// Messenger Page -- chat UI for the offline messenger.
// Conversation list + message thread + compose box.
// Works in loopback mode (echo) for immediate testing without a peer.

import { listConversations, listMessages, createConversation, markConversationRead, deleteConversation, type Conversation, type StoredMessage } from "./messenger-store";
import { MessengerEngine, type TransportEvent } from "./messenger-engine";

export interface MessengerState {
  conversations: Conversation[];
  messages: StoredMessage[];
  activeConversationId: string | null;
  composeText: string;
  busy: boolean;
  status: string;
  isLoopback: boolean;
  showNewConversationForm: boolean;
  newConvName: string;
}

export interface MessengerContext {
  app: HTMLDivElement;
  render: () => void;
}

export function createMessengerState(): MessengerState {
  return {
    conversations: [], messages: [], activeConversationId: null, composeText: "",
    busy: false, status: "Loopback mode active. Create a conversation and send a message to test.",
    isLoopback: true, showNewConversationForm: false, newConvName: "",
  };
}

let engine: MessengerEngine | null = null;
function getEngine(): MessengerEngine {
  if (!engine) engine = new MessengerEngine();
  return engine;
}

export async function refreshConversations(state: MessengerState, ctx: MessengerContext): Promise<void> {
  try { state.conversations = await listConversations(); } catch { state.conversations = []; }
  ctx.render();
}

export async function openConversation(state: MessengerState, conversationId: string, ctx: MessengerContext): Promise<void> {
  state.activeConversationId = conversationId;
  state.composeText = "";
  state.busy = true;
  ctx.render();
  try {
    state.messages = await listMessages(conversationId);
    await markConversationRead(conversationId);
    state.conversations = await listConversations();
    const conv = state.conversations.find((c) => c.id === conversationId);
    state.status = conv ? `Chatting with ${conv.displayName}` : "Conversation not found.";
    if (state.isLoopback) getEngine().registerLoopbackConversation(conversationId);
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not open the conversation.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

export async function handleSend(state: MessengerState, ctx: MessengerContext): Promise<void> {
  const text = state.composeText.trim();
  if (!text || !state.activeConversationId) return;
  state.composeText = "";
  state.busy = true;
  ctx.render();
  try {
    await getEngine().send(state.activeConversationId, text, state.isLoopback);
    state.messages = await listMessages(state.activeConversationId);
    state.conversations = await listConversations();
    state.status = state.isLoopback ? "Message sent (loopback echo in 500ms)." : "Message sent.";
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not send the message.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

export async function handleCreateConversation(state: MessengerState, ctx: MessengerContext): Promise<void> {
  const name = state.newConvName.trim();
  if (!name) return;
  state.busy = true;
  ctx.render();
  try {
    const conv = await createConversation(name, state.isLoopback ? "loopback" : "pending-peer", state.isLoopback);
    state.showNewConversationForm = false;
    state.newConvName = "";
    state.conversations = await listConversations();
    await openConversation(state, conv.id, ctx);
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not create the conversation.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

export async function handleDeleteConversation(state: MessengerState, ctx: MessengerContext): Promise<void> {
  if (!state.activeConversationId) return;
  if (!window.confirm("Delete this conversation and all its messages?")) return;
  state.busy = true;
  ctx.render();
  try {
    await deleteConversation(state.activeConversationId);
    state.activeConversationId = null;
    state.messages = [];
    state.conversations = await listConversations();
    state.status = "Conversation deleted.";
  } catch (error) {
    state.status = error instanceof Error ? error.message : "Could not delete the conversation.";
  } finally {
    state.busy = false;
    ctx.render();
  }
}

let engineInitialized = false;
export function initMessengerEngine(state: MessengerState, ctx: MessengerContext): void {
  if (engineInitialized) return;
  engineInitialized = true;
  getEngine().onEvent((event: TransportEvent) => {
    if (event.type === "message-received" && event.conversationId === state.activeConversationId) {
      void (async () => {
        state.messages = await listMessages(event.conversationId!);
        state.conversations = await listConversations();
        ctx.render();
      })();
    }
  });
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function renderMessengerPage(state: MessengerState, escapeHtmlFn: (s: string) => string): string {
  const convList = state.conversations.map((c) => {
    const isActive = c.id === state.activeConversationId;
    return `<button class="conv-row ${isActive ? "active" : ""}" data-action="msg-open-conv" data-id="${escapeHtmlFn(c.id)}"><div class="conv-row-head"><strong>${escapeHtmlFn(c.displayName)}</strong>${c.unreadCount > 0 ? `<span class="conv-unread">${c.unreadCount}</span>` : ""}</div><small>${escapeHtmlFn(c.lastMessagePreview || "No messages yet")}</small><small>${formatTime(c.lastMessageAt)}</small></button>`;
  }).join("");
  const messagesHtml = state.activeConversationId ? state.messages.map((m) => renderMessage(m, escapeHtmlFn)).join("") : "";
  const activeConv = state.conversations.find((c) => c.id === state.activeConversationId);
  return `<div class="page-heading"><div><p class="eyebrow">ASTRAL TALK \u00b7 OFFLINE MESSENGER</p><h1>Astral Talk</h1><p class="lead">LAN-only encrypted messenger. No phone number, no account, no cloud. ${state.isLoopback ? "Currently in loopback mode (echo test)." : "WebRTC peer mode."}</p></div></div><div class="messenger-layout"><aside class="messenger-sidebar"><button type="button" class="primary-button" data-action="msg-new-conv">+ New conversation</button>${state.showNewConversationForm ? `<form id="new-conv-form" class="new-conv-form"><input id="new-conv-name" type="text" value="${escapeHtmlFn(state.newConvName)}" placeholder="Name (e.g. Alice)" maxlength="60" /><button type="submit" class="small-action">Create</button><button type="button" class="small-action" data-action="msg-cancel-new">Cancel</button></form>` : ""}<div class="conv-list">${convList || '<div class="empty-state compact-empty"><strong>No conversations yet.</strong><p>Create one to start messaging.</p></div>'}</div></aside><section class="messenger-thread">${activeConv ? `<div class="thread-header"><div><strong>${escapeHtmlFn(activeConv.displayName)}</strong><small>${state.isLoopback ? "Loopback" : activeConv.peerDeviceId}</small></div><button type="button" class="small-action danger-action" data-action="msg-delete-conv">Delete</button></div>` : ""}${state.activeConversationId ? `<div class="thread-messages" id="thread-messages">${messagesHtml || '<div class="empty-state compact-empty"><strong>No messages yet.</strong><p>Type a message below and press Enter to send.</p></div>'}</div>` : '<div class="empty-state"><strong>Select or create a conversation.</strong></div>'}${state.activeConversationId ? `<form id="compose-form" class="compose-form"><textarea id="compose-text" rows="2" placeholder="Type a message\u2026" ${state.busy ? "disabled" : ""}>${escapeHtmlFn(state.composeText)}</textarea><button type="submit" class="primary-button" ${state.busy ? "disabled" : ""}>Send</button></form>` : ""}<p class="helper-copy" role="status">${escapeHtmlFn(state.status)}</p></section></div>`;
}

function renderMessage(msg: StoredMessage, escapeHtml: (s: string) => string): string {
  const isOutgoing = msg.direction === "outgoing";
  const statusIcon = msg.status === "delivered" ? "\u2713" : msg.status === "read" ? "\u2713\u2713" : msg.status === "queued" ? "\u23f3" : msg.status === "failed" ? "\u2717" : "";
  return `<div class="msg-row ${isOutgoing ? "outgoing" : "incoming"}"><div class="msg-bubble">${escapeHtml(msg.text)}${msg.attachmentName ? `<div class="msg-attachment">\u{1f4ce} ${escapeHtml(msg.attachmentName)}</div>` : ""}</div><small>${formatTime(msg.timestamp)} ${isOutgoing ? statusIcon : ""}</small></div>`;
}

export function bindMessengerEvents(state: MessengerState, ctx: MessengerContext): void {
  initMessengerEngine(state, ctx);
  ctx.app.querySelector<HTMLButtonElement>('[data-action="msg-new-conv"]')?.addEventListener("click", () => {
    state.showNewConversationForm = true; state.newConvName = ""; ctx.render();
    ctx.app.querySelector<HTMLInputElement>("#new-conv-name")?.focus();
  });
  ctx.app.querySelector<HTMLButtonElement>('[data-action="msg-cancel-new"]')?.addEventListener("click", () => { state.showNewConversationForm = false; ctx.render(); });
  const newConvForm = ctx.app.querySelector<HTMLFormElement>("#new-conv-form");
  const newConvInput = ctx.app.querySelector<HTMLInputElement>("#new-conv-name");
  newConvInput?.addEventListener("input", (e) => { state.newConvName = (e.currentTarget as HTMLInputElement).value; });
  newConvForm?.addEventListener("submit", (e) => { e.preventDefault(); void handleCreateConversation(state, ctx); });
  ctx.app.querySelectorAll<HTMLButtonElement>('[data-action="msg-open-conv"]').forEach((btn) => {
    btn.addEventListener("click", () => { const id = btn.dataset.id; if (id) void openConversation(state, id, ctx); });
  });
  ctx.app.querySelector<HTMLButtonElement>('[data-action="msg-delete-conv"]')?.addEventListener("click", () => void handleDeleteConversation(state, ctx));
  const composeForm = ctx.app.querySelector<HTMLFormElement>("#compose-form");
  const composeText = ctx.app.querySelector<HTMLTextAreaElement>("#compose-text");
  composeText?.addEventListener("input", (e) => { state.composeText = (e.currentTarget as HTMLTextAreaElement).value; });
  composeText?.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(state, ctx); } });
  composeForm?.addEventListener("submit", (e) => { e.preventDefault(); void handleSend(state, ctx); });
  const thread = ctx.app.querySelector<HTMLDivElement>("#thread-messages");
  if (thread) thread.scrollTop = thread.scrollHeight;
}
