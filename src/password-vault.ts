// Encrypted password vault + TOTP -- stub.
// Tracking: https://github.com/tech1tim/Project-Astral/issues/43

export interface VaultEntry {
  id: string;
  url?: string;
  username?: string;
  passwordCipher: ArrayBuffer;  // AES-256-GCM ciphertext
  iv: Uint8Array;
  notes?: string;
  totpSecretCipher?: ArrayBuffer;
  totpIv?: Uint8Array;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

const DATABASE_NAME = "project-astral-password-vault";
export const DATABASE_VERSION = 1;

// TODO see issue #43 -- implement master-password KDF (Argon2 or PBKDF2),
// per-entry AES-256-GCM encryption on top of vault-level encryption, RFC 6238
// TOTP generation, password generator, clipboard auto-clear, Bitwarden /
// 1Password / KeePassXC import, and audit for weak/duplicate/reused passwords.

export async function listVaultEntries(): Promise<VaultEntry[]> {
  // TODO see issue #43
  return [];
}

export function getDatabaseName(): string {
  return DATABASE_NAME;
}
