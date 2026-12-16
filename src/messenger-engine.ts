// Messenger Engine -- WebRTC data channel management for real-time messaging.
// Includes a loopback transport for testing without a peer.

import { sendMessage, receiveMessage, type StoredMessage } from "./messenger-store";

export type TransportState = "disconnected" | "connecting" | "connected" | "loopback";

export interface TransportEvent {
  type: "state-change" | "message-received" | "message-sent" | "error";
  conversationId?: string;
  message?: StoredMessage;
  error?: string;
}

export type TransportEventHandler = (event: TransportEvent) => void;

export class LoopbackTransport {
  state: TransportState = "loopback";
  private handler: TransportEventHandler | null = null;
  private conversationIds: Set<string> = new Set();

  onEvent(handler: TransportEventHandler): void { this.handler = handler; }
  registerConversation(conversationId: string): void { this.conversationIds.add(conversationId); }

  async send(conversationId: string, text: string): Promise<void> {
    if (!this.conversationIds.has(conversationId)) this.registerConversation(conversationId);
    const sentMsg = await sendMessage(conversationId, text, true);
    this.handler?.({ type: "message-sent", conversationId, message: sentMsg });
    setTimeout(async () => {
      const reply = `Loopback echo: ${text}`;
      const receivedMsg = await receiveMessage(conversationId, reply);
      this.handler?.({ type: "message-received", conversationId, message: receivedMsg });
    }, 500);
  }

  disconnect(): void {
    this.state = "disconnected";
    this.handler?.({ type: "state-change" });
  }
}

export interface WebRtcTransportOptions {
  conversationId: string;
  peerDeviceId: string;
  sendSignal: (data: unknown) => void;
  onSignal: (handler: (data: unknown) => void) => void;
}

export class WebRtcTransport {
  state: TransportState = "disconnected";
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private handler: TransportEventHandler | null = null;
  private conversationId: string;
  private sendSignal: (data: unknown) => void;

  constructor(opts: WebRtcTransportOptions) {
    this.conversationId = opts.conversationId;
    this.sendSignal = opts.sendSignal;
    opts.onSignal((data) => this.handleSignal(data));
  }

  onEvent(handler: TransportEventHandler): void { this.handler = handler; }

  async connect(): Promise<void> {
    this.state = "connecting";
    this.handler?.({ type: "state-change" });
    try {
      this.pc = new RTCPeerConnection({ iceServers: [] });
      this.channel = this.pc.createDataChannel("messenger", { ordered: true });
      this.setupChannel();
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      this.sendSignal({ type: "offer", sdp: offer.sdp });
    } catch (error) {
      this.state = "disconnected";
      this.handler?.({ type: "error", error: (error as Error).message });
    }
  }

  private setupChannel(): void {
    if (!this.channel) return;
    this.channel.onopen = () => { this.state = "connected"; this.handler?.({ type: "state-change" }); };
    this.channel.onclose = () => { this.state = "disconnected"; this.handler?.({ type: "state-change" }); };
    this.channel.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data) as { text: string };
        const msg = await receiveMessage(this.conversationId, data.text);
        this.handler?.({ type: "message-received", conversationId: this.conversationId, message: msg });
      } catch { /* ignore */ }
    };
  }

  private async handleSignal(data: unknown): Promise<void> {
    if (!this.pc || typeof data !== "object" || data === null) return;
    const signal = data as { type: string; sdp?: string; candidate?: string };
    try {
      if (signal.type === "offer" && signal.sdp) {
        await this.pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        this.sendSignal({ type: "answer", sdp: answer.sdp });
      } else if (signal.type === "answer" && signal.sdp) {
        await this.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
      } else if (signal.type === "ice" && signal.candidate) {
        await this.pc.addIceCandidate({ candidate: signal.candidate });
      }
    } catch { /* ignore */ }
  }

  async send(text: string): Promise<void> {
    if (!this.channel || this.channel.readyState !== "open") throw new Error("Data channel is not open.");
    this.channel.send(JSON.stringify({ text }));
    const msg = await sendMessage(this.conversationId, text, false);
    this.handler?.({ type: "message-sent", conversationId: this.conversationId, message: msg });
  }

  disconnect(): void {
    this.channel?.close();
    this.pc?.close();
    this.channel = null; this.pc = null;
    this.state = "disconnected";
    this.handler?.({ type: "state-change" });
  }
}

export class MessengerEngine {
  private loopback: LoopbackTransport;
  private webrtcTransports: Map<string, WebRtcTransport> = new Map();
  private handler: TransportEventHandler | null = null;
  state: TransportState = "loopback";

  constructor() {
    this.loopback = new LoopbackTransport();
    this.loopback.onEvent((event) => this.handler?.(event));
  }

  onEvent(handler: TransportEventHandler): void { this.handler = handler; }

  async send(conversationId: string, text: string, useLoopback: boolean): Promise<void> {
    if (useLoopback) { await this.loopback.send(conversationId, text); }
    else {
      const transport = this.webrtcTransports.get(conversationId);
      if (!transport) throw new Error(`No WebRTC transport for conversation ${conversationId}.`);
      await transport.send(text);
    }
  }

  registerLoopbackConversation(conversationId: string): void { this.loopback.registerConversation(conversationId); }

  createWebRtcTransport(opts: WebRtcTransportOptions): WebRtcTransport {
    const transport = new WebRtcTransport(opts);
    transport.onEvent((event) => this.handler?.(event));
    this.webrtcTransports.set(opts.conversationId, transport);
    return transport;
  }

  disconnectAll(): void {
    this.loopback.disconnect();
    for (const transport of this.webrtcTransports.values()) transport.disconnect();
    this.webrtcTransports.clear();
  }
}
