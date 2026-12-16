// Mesh / peer sync (LAN-only, no cloud) -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/48

export interface PairedDevice {
  id: string;
  displayName: string;
  publicKey: ArrayBuffer;  // for encrypted transport
  lastSeenAt: number;
  lastSyncAt?: number;
  trustLevel: "paired" | "revoked";
}

export interface SyncConflict {
  id: string;
  module: string;          // e.g. "knowledge", "notes", "calendar"
  recordId: string;
  localUpdatedAt: number;
  remoteUpdatedAt: number;
  resolvedAt?: number;
  resolution: "local-wins" | "remote-wins" | "manual-pending";
}

const DATABASE_NAME = "project-astral-mesh-sync";
export const DATABASE_VERSION = 1;

// TODO see issue #48 -- implement WebRTC (browser) + libp2p (desktop)
// transport, mDNS LAN discovery, QR-code PAKE pairing, per-module selective
// sync, last-write-wins conflict resolution, bandwidth-aware throttling,
// in-transit encryption (TLS / DTLS), and Security Engine audit logging
// of every device pairing / sync event.

export async function listPairedDevices(): Promise<PairedDevice[]> {
  // TODO see issue #48
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
