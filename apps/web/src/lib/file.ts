/** Give the person a file. Inside the Android app the shell saves the blob to Downloads (android/). */
export async function saveFile(name: string, content: string | Blob, type = 'text/csv'): Promise<void> {
  const blob = typeof content === 'string' ? new Blob([type === 'text/csv' ? '\ufeff' : '', content], { type: `${type};charset=utf-8` }) : content;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
