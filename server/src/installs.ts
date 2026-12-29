import type { D1Database } from '@cloudflare/workers-types';
import { Failure } from './errors.ts';
import { countUse, forgetOldDays, LIMITS, today } from './limits.ts';

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const hash = async (text: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

/** One home or phone is given a whole IPv6 /64, so only that first half identifies it. */
function network(address: string): string {
  if (!address.includes(':')) return address;
  const [start = [], end = []] = address.split('::').map((part) => part.split(':'));
  const groups = [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end];
  return groups.slice(0, 4).map((group) => parseInt(group, 16) || 0).join(':');
}

/** A plain hash of a network address could be reversed by trying them all, so this one needs the secret. */
async function hashAddress(address: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(`address:${address}`)));
}

export async function createInstall(db: D1Database, now: Date, address: string, secret: string): Promise<string> {
  await forgetOldDays(db, now);
  await countUse(db, now, await hashAddress(network(address), secret), 'install', LIMITS.installsPerAddress);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  await db.prepare('INSERT INTO installs (token_hash, created_day) VALUES (?, ?)').bind(await hash(token), today(now)).run();
  return token;
}

/** Returns the hash that identifies this phone, or fails if the server does not know it. */
export async function requireInstall(db: D1Database, request: Request): Promise<string> {
  const token = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) throw new Failure('unknown_install');
  const id = await hash(token);
  if (!(await db.prepare('SELECT 1 AS found FROM installs WHERE token_hash = ?').bind(id).first())) {
    throw new Failure('unknown_install');
  }
  return id;
}

export async function deleteInstall(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM usage WHERE who = ?').bind(id).run();
  await db.prepare('DELETE FROM installs WHERE token_hash = ?').bind(id).run();
}
