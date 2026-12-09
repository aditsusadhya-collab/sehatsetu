import crypto from 'node:crypto';

/**
 * Generates an opaque, random, revocable QR token with zero PII or medical content.
 */
export function generateRevocableQrToken(): string {
  return `ssqr_${crypto.randomBytes(32).toString('base64url')}`;
}

export function hashQrToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}
