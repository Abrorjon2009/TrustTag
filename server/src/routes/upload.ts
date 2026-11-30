import { Router, RequestHandler, Request } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../middleware/auth';
import { storeImage, deleteImages, StoredFile } from '../services/storageService';

const router = Router();

// Allowed raster image types. The stored extension comes from this map, never from
// the client's filename, so nothing like .html or .svg (stored XSS) can be served back.
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

class UploadRejected extends Error {}

// Files are kept in memory (max 8 x 10MB) and then pushed to Supabase Storage.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 8 }, // 10MB per file
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME_EXT[file.mimetype.toLowerCase()]) {
      cb(null, true);
    } else {
      cb(new UploadRejected('Only JPEG, PNG, WebP or GIF images are allowed'));
    }
  },
});

/** Runs a multer middleware and turns its errors into 400 JSON responses. */
function handleUpload(mw: RequestHandler): RequestHandler {
  return (req, res, next) => {
    mw(req, res, (err?: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        const code = err.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD';
        return res.status(400).json({ error: err.message, code });
      }
      if (err instanceof UploadRejected) {
        return res.status(400).json({ error: err.message, code: 'UNSUPPORTED_FILE_TYPE' });
      }
      console.error('Upload middleware error:', err);
      return res.status(500).json({ error: 'Failed to upload image' });
    });
  };
}

function storeFile(req: Request, file: Express.Multer.File): Promise<StoredFile> {
  const mime = file.mimetype.toLowerCase();
  const ext = ALLOWED_MIME_EXT[mime] ?? '.jpg';
  const key = `img_${Date.now()}_${uuidv4().slice(0, 8)}${ext}`;
  const contentType = mime === 'image/jpg' ? 'image/jpeg' : mime;
  return storeImage(file.buffer, key, contentType, `${req.protocol}://${req.get('host')}`);
}

// POST /api/upload - Single image upload (signed-in users only)
router.post('/', requireAuth, handleUpload(upload.single('image')), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file uploaded', code: 'NO_FILE' });
    }

    const stored = await storeFile(req, req.file);
    res.json({
      success: true,
      url: stored.url,
      filename: stored.key,
      size: req.file.size,
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Failed to upload image' });
  }
});

// POST /api/upload/multiple - Batch images upload (up to 8 photos for product listing)
router.post('/multiple', requireAuth, handleUpload(upload.array('images', 8)), async (req, res) => {
  const files = req.files as Express.Multer.File[] | undefined;
  if (!files || files.length === 0) {
    return res.status(400).json({ error: 'No files uploaded', code: 'NO_FILE' });
  }

  const results = await Promise.allSettled(files.map((f) => storeFile(req, f)));
  const stored = results
    .filter((r): r is PromiseFulfilledResult<StoredFile> => r.status === 'fulfilled')
    .map((r) => r.value);

  if (stored.length !== files.length) {
    // All-or-nothing: don't leave orphaned images behind a failed listing upload.
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    console.error('Batch upload error:', failed?.reason);
    await deleteImages(stored.map((s) => s.key));
    return res.status(500).json({ error: 'Failed to upload images' });
  }

  res.json({
    success: true,
    urls: stored.map((s) => s.url),
    count: stored.length,
  });
});

export default router;
