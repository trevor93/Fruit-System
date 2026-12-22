// A picture from the phone's camera or gallery, shrunk to a small JPEG kept in the record itself. Faces and fruit are
// cropped square; a certificate or receipt keeps its shape (`whole`).
// shortcut: photos live in the row (about 20 to 150 KB each); move them to Storage if a stall keeps hundreds.
export function pickPhoto(file: File, size = 256, whole = false): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('Choose a picture')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const k = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = whole ? Math.round(img.naturalWidth * k) : size;
      c.height = whole ? Math.round(img.naturalHeight * k) : size;
      const g = c.getContext('2d');
      if (!g) { reject(new Error('No canvas')); return; }
      if (whole) g.drawImage(img, 0, 0, c.width, c.height);
      else g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be read')); };
    img.src = url;
  });
}
