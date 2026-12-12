import crypto from "crypto";
import { promisify } from "util";

const scryptAsync = promisify(crypto.scrypt);

const VAULT_MAGIC = Buffer.from("WGGVLT01", "ascii");
const SALT_LENGTH = 32;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const HEADER_LENGTH = VAULT_MAGIC.length + SALT_LENGTH + IV_LENGTH;
const MIN_VAULT_LENGTH = HEADER_LENGTH + AUTH_TAG_LENGTH + 1;

// Encrypt SQLite buffer using AES-256-GCM
export function encryptVaultBuffer(sqliteBuffer: Buffer, secretKey: string): Buffer {
  if (!secretKey) {
    throw new Error("Secret key is required to encrypt vault.");
  }
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = crypto.scryptSync(secretKey, salt, 32);
  const header = Buffer.concat([VAULT_MAGIC, salt, iv]);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(header);
  const encrypted = Buffer.concat([cipher.update(sqliteBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([header, authTag, encrypted]);
}

function parseVaultEnvelope(vaultBuffer: Buffer): {
  header: Buffer;
  salt: Buffer;
  iv: Buffer;
  authTag: Buffer;
  ciphertext: Buffer;
} {
  if (vaultBuffer.length < MIN_VAULT_LENGTH) {
    throw new Error("Invalid or corrupted vault file.");
  }
  const magic = vaultBuffer.subarray(0, VAULT_MAGIC.length);
  if (!magic.equals(VAULT_MAGIC)) {
    throw new Error("Unsupported vault format header.");
  }

  const saltStart = VAULT_MAGIC.length;
  const ivStart = saltStart + SALT_LENGTH;
  const tagStart = ivStart + IV_LENGTH;
  const dataStart = tagStart + AUTH_TAG_LENGTH;

  return {
    header: vaultBuffer.subarray(0, HEADER_LENGTH),
    salt: vaultBuffer.subarray(saltStart, ivStart),
    iv: vaultBuffer.subarray(ivStart, tagStart),
    authTag: vaultBuffer.subarray(tagStart, dataStart),
    ciphertext: vaultBuffer.subarray(dataStart),
  };
}

function decipherWithKey(
  envelope: ReturnType<typeof parseVaultEnvelope>,
  key: Buffer
): Buffer {
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, envelope.iv);
  decipher.setAAD(envelope.header);
  decipher.setAuthTag(envelope.authTag);
  return Buffer.concat([decipher.update(envelope.ciphertext), decipher.final()]);
}

// Decrypt AES-256-GCM vault synchronously
export function decryptVaultBufferSync(vaultBuffer: Buffer, secretKey: string): Buffer {
  const envelope = parseVaultEnvelope(vaultBuffer);
  const key = crypto.scryptSync(secretKey, envelope.salt, 32);
  return decipherWithKey(envelope, key);
}

// Decrypt AES-256-GCM vault asynchronously
export async function decryptVaultBufferAsync(
  vaultBuffer: Buffer,
  secretKey: string
): Promise<Buffer> {
  const envelope = parseVaultEnvelope(vaultBuffer);
  const key = (await scryptAsync(secretKey, envelope.salt, 32)) as Buffer;
  return decipherWithKey(envelope, key);
}
