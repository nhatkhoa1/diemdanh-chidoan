import fs from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import { del, get, put } from '@vercel/blob';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.resolve(__dirname, 'uploads');

export const isBlobEnabled = () =>
  Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

const BLOB_PREFIX = 'blob:';

export async function ensureStorageReady() {
  if (!isBlobEnabled() && !process.env.VERCEL) {
    await fs.mkdir(UPLOADS_DIR, { recursive: true });
  }
}

export async function savePhotoBuffer(fileName, buffer) {
  if (isBlobEnabled()) {
    const pathname = `diem-danh/${fileName}`;
    await put(pathname, buffer, {
      access: 'private',
      contentType: 'image/jpeg',
      addRandomSuffix: false,
    });
    return `${BLOB_PREFIX}${pathname}`;
  }
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOADS_DIR, fileName), buffer);
  return `uploads/${fileName}`;
}

export async function deletePhoto(storedRef) {
  if (!storedRef) return;
  try {
    if (storedRef.startsWith(BLOB_PREFIX)) {
      if (!isBlobEnabled()) return;
      const pathname = storedRef.slice(BLOB_PREFIX.length);
      await del(pathname);
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, path.basename(storedRef));
    if (resolved.startsWith(UPLOADS_DIR + path.sep)) {
      await fs.unlink(resolved);
    }
  } catch {
    // ignore missing file / blob
  }
}

export async function sendStoredPhoto(storedRef, res, loi) {
  if (!storedRef) return loi(res, 404, 'Không có ảnh đính kèm');

  if (storedRef.startsWith(BLOB_PREFIX)) {
    if (!isBlobEnabled()) {
      return loi(res, 500, 'Chưa cấu hình Vercel Blob để đọc ảnh');
    }
    const pathname = storedRef.slice(BLOB_PREFIX.length);
    const result = await get(pathname, { access: 'private' });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return loi(res, 404, 'Tệp ảnh không còn trên kho lưu trữ');
    }
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Type', result.blob?.contentType || 'image/jpeg');
    Readable.fromWeb(result.stream).pipe(res);
    return;
  }

  const resolved = path.resolve(UPLOADS_DIR, path.basename(storedRef));
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return loi(res, 404, 'Không tìm thấy ảnh');
  }
  try {
    await fs.access(resolved);
  } catch {
    return loi(res, 404, 'Tệp ảnh không còn trên máy chủ');
  }
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.type('image/jpeg').sendFile(resolved);
}
