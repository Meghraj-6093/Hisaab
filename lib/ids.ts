import { randomUUID } from 'expo-crypto';

export const INVITE_CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Generate a fresh UUID for idempotent RPC writes (client_request_id). */
export function newRequestId(): string {
  return randomUUID();
}

/** Upper-case, remove spaces, and keep only valid invite-code characters (A-H, J-N, P-Z, 2-9). */
export function normaliseInviteCode(input: string): string {
  return input
    .replace(/\s/g, '')
    .toUpperCase()
    .replace(/[^A-HJ-NP-Z2-9]/g, '')
    .slice(0, 6);
}

/** Extract a 6-character invite code from a pasted invite link or raw code input. */
export function extractInviteCode(input: string): string {
  const match = input.match(/[?&]code=([^&\s]+)/i);
  if (match?.[1]) {
    return normaliseInviteCode(decodeURIComponent(match[1]));
  }
  return normaliseInviteCode(input);
}
