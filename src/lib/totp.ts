import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Decodes an RFC 4648 Base32 secret string into raw bytes.
 */
export function base32Decode(secret: string): Buffer {
  const normalized = secret.toUpperCase().replace(/[\s=-]/g, '');
  if (!normalized) {
    throw new Error('Empty TOTP secret');
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of normalized) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error(`Invalid Base32 character in TOTP secret: ${char}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

/**
 * Generates an RFC 6238 6-digit TOTP code (HMAC-SHA1, 30-second window).
 */
export function generateTotpCode(
  secretBase32: string,
  nowMs: number = Date.now(),
  stepSeconds = 30,
  digits = 6
): string {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(nowMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);

  const otp = binary % 10 ** digits;
  return otp.toString().padStart(digits, '0');
}

/**
 * Parses the server-only DEMO_TOTP_SECRETS map safely without throwing or logging secrets.
 * Accepts valid JSON objects as well as unbraced/unquoted `key:secret,key2:secret2` forms
 * often produced when copying or pasting env vars in Windows shells or dashboards.
 */
export function parseDemoTotpSecretsMap(rawJson: string | undefined): Record<string, string> {
  if (!rawJson) return {};
  const trimmed = rawJson.trim();
  if (!trimmed) return {};

  const jsonCandidates = [trimmed];
  if (!trimmed.startsWith('{') && trimmed.includes(':')) {
    jsonCandidates.push(`{${trimmed}}`);
  }

  for (const candidate of jsonCandidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        const clean: Record<string, string> = {};
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === 'string' && value.trim().length > 0) {
            clean[key.trim()] = value.trim();
          }
        }
        return clean;
      }
    } catch {
      // Try next format
    }
  }

  // Fallback for unquoted comma-separated pairs (e.g. admin-demo:SECRET,doctor-a:SECRET)
  const stripped = trimmed.replace(/^\{+|\}+$/g, '').trim();
  const clean: Record<string, string> = {};
  for (const segment of stripped.split(',')) {
    const match = /^['"]?([a-z0-9_-]+)['"]?\s*[:=]\s*['"]?([A-Za-z2-7=\s-]+)['"]?$/i.exec(
      segment.trim()
    );
    if (match?.[1] && match[2]) {
      const val = match[2].replace(/\s+/g, '');
      if (val.length > 0) {
        clean[match[1].trim()] = val;
      }
    }
  }
  return clean;
}
