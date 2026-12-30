// Chiffrement de bout en bout. Tout dérive du code de liaison (120 bits au hasard), qui ne quitte jamais les appareils.

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // sans I, L, O ni U : pas de confusion à la lecture
const enc = new TextEncoder();
const dec = new TextDecoder();

export function newCode(): string {
  const c = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => ALPHABET[b % 32]).join('');
  return c.match(/.{4}/g)!.join('-');
}

/** Code recopié à la main : minuscules, espaces et lettres voisines acceptés. Null s'il est incomplet. */
export function readCode(text: string): string | null {
  const c = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return c.length === 24 && [...c].every((x) => ALPHABET.includes(x)) ? c.match(/.{4}/g)!.join('-') : null;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64(s: string): Uint8Array<ArrayBuffer> {
  if ([...s.slice(0, 64)].some((c) => !B64.includes(c))) throw new Error('format');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface Keys { token: string; data: CryptoKey; names: CryptoKey }

export async function deriveKeys(code: string): Promise<Keys> {
  const root = await crypto.subtle.importKey('raw', enc.encode(code.replace(/-/g, '')), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const how = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('life-os-sync-v1'), info: enc.encode(info) });
  return {
    token: toB64(new Uint8Array(await crypto.subtle.deriveBits(how('jeton'), root, 256))),
    data: await crypto.subtle.deriveKey(how('contenu'), root, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    names: await crypto.subtle.deriveKey(how('noms'), root, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  };
}

/** Nom opaque d'une ligne : le service ne voit ni la table ni l'identifiant. */
export const nameOf = async (k: Keys, key: string): Promise<string> => toB64(new Uint8Array(await crypto.subtle.sign('HMAC', k.names, enc.encode(key))).slice(0, 18));

/** Le nom est scellé avec le contenu : une ligne ne peut pas être échangée contre une autre. */
export async function seal(k: Keys, name: string, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, k.data, enc.encode(JSON.stringify(value))));
  const out = new Uint8Array(12 + body.length);
  out.set(iv);
  out.set(body, 12);
  return toB64(out);
}
export async function open<T>(k: Keys, name: string, sealed: string): Promise<T> {
  const b = fromB64(sealed);
  const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: enc.encode(name) }, k.data, b.subarray(12));
  return JSON.parse(dec.decode(body)) as T;
}
