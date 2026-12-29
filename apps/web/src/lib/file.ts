/** Give the person a file. The Android app puts it in Downloads (a WebView cannot follow a blob link); a browser downloads it. */
import { bridge } from './phone';

export async function saveFile(name: string, content: string | Blob, type = 'text/csv'): Promise<void> {
  const blob = typeof content === 'string' ? new Blob([type === 'text/csv' ? '\ufeff' : '', content], { type: `${type};charset=utf-8` }) : content;
  const app = bridge()?.file;
  if (app) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const id = crypto.randomUUID();
    const size = 384 * 1024; // whole base64 groups, small enough for one message
    for (let i = 0; i < Math.max(1, bytes.length); i += size) app({ id, name, mime: blob.type.split(';')[0] || type, action: 'save', data: btoa(Array.from(bytes.subarray(i, i + size), (b) => String.fromCharCode(b)).join('')), first: i === 0, last: i + size >= bytes.length });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
