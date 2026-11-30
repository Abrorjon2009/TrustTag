import { Router, RequestHandler } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../middleware/auth';

const router = Router();

// Ensure public uploads directory exists
const UPLOADS_DIR = path.join(__dirname, '../../uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Allowed raster image types. The stored extension comes from this map, never from
// the client's filename, so nothing like .html or .svg (stored XSS) can be served back.
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = ALLOWED_MIME_EXT[file.mimetype.toLowerCase()] ?? '.jpg';
    cb(null, `img_${Date.now()}_${uuidv4().slice(0, 8)}${ext}`);
  },
});

class UploadRejected extends Error {}

const upload = multer({
  storage,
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

// POST /api/upload - Single image upload (signed-in users only)
router.post('/', requireAuth, handleUpload(upload.single('image')), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file uploaded', code: 'NO_FILE' });
    }

    const host = req.get('host');
    const protocol = req.protocol;
    const fileUrl = `${protocol}://${host}/uploads/${req.file.filename}`;

    res.json({
      success: true,
      url: fileUrl,
      filename: req.file.filename,
      size: req.file.size,
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Failed to upload image' });
  }
});

// POST /api/upload/multiple - Batch images upload (up to 8 photos for product listing)
router.post('/multiple', requireAuth, handleUpload(upload.array('images', 8)), (req, res) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded', code: 'NO_FILE' });
    }

    const host = req.get('host');
    const protocol = req.protocol;
    const urls = files.map((f) => `${protocol}://${host}/uploads/${f.filename}`);

    res.json({
      success: true,
      urls,
      count: urls.length,
    });
  } catch (error) {
    console.error('Batch upload error:', error);
    res.status(500).json({ error: 'Failed to upload images' });
  }
});

export default router;
