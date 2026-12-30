/** Works on plain-HTTP LAN pages where crypto.randomUUID is unavailable. */
export function uid(bytes = 16): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}
