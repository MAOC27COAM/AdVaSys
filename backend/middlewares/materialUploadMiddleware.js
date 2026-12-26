const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { createHttpError } = require('../utils/httpError');

const uploadsRoot = path.join(__dirname, '..', 'uploads', 'courses');

const MAX_MATERIAL_UPLOAD_MB = 50;

const FORMAT_LIMITS_MB = {
  pdf: 50,
  presentation: 50,
  archive: 50,
  word: 25,
  spreadsheet: 15,
  image: 10,
  text: 2,
};

const EXTENSION_CATEGORY = {
  '.pdf': 'pdf',
  '.doc': 'word',
  '.docx': 'word',
  '.ppt': 'presentation',
  '.pptx': 'presentation',
  '.xls': 'spreadsheet',
  '.xlsx': 'spreadsheet',
  '.csv': 'spreadsheet',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.webp': 'image',
  '.gif': 'image',
  '.txt': 'text',
  '.md': 'text',
  '.zip': 'archive',
};

const EXTENSION_DEFAULT_MIME = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.zip': 'application/zip',
};

const allowedMimeTypes = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/markdown',
  'application/zip',
  'application/x-zip-compressed',
]);

const decodeOriginalName = (rawName = '') => {
  if (!rawName) return 'material';
  try {
    const decoded = Buffer.from(rawName, 'latin1').toString('utf8');
    // Si la decodificación genera caracteres de reemplazo inválidos, conservar original
    return decoded.includes('\uFFFD') ? rawName : decoded;
  } catch (err) {
    return rawName;
  }
};

const sanitizeFileName = (fileName) =>
  path
    .basename(fileName, path.extname(fileName))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9-_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || 'material';

const resolveCategoryLimitMb = (fileName = '') => {
  const ext = path.extname(fileName).toLowerCase();
  const category = EXTENSION_CATEGORY[ext];
  return category ? FORMAT_LIMITS_MB[category] : MAX_MATERIAL_UPLOAD_MB;
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const courseId = String(req.params.courseId || '').trim();
      if (!/^\d+$/.test(courseId)) {
        return cb(createHttpError(400, 'Identificador de curso inválido para subida.'));
      }
      const targetDir = path.join(uploadsRoot, courseId);
      fs.mkdirSync(targetDir, { recursive: true });
      return cb(null, targetDir);
    } catch (error) {
      return cb(error);
    }
  },
  filename: (req, file, cb) => {
    const utf8Name = decodeOriginalName(file.originalname);
    file.decodedOriginalName = utf8Name;
    const safeName = sanitizeFileName(utf8Name);
    const extension = path.extname(utf8Name).toLowerCase();
    cb(null, `${Date.now()}-${safeName}${extension}`);
  },
});

const uploadMaterialFile = multer({
  storage,
  limits: { fileSize: MAX_MATERIAL_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const utf8Name = decodeOriginalName(file.originalname);
    const ext = path.extname(utf8Name).toLowerCase();
    const isKnownExtension = Boolean(EXTENSION_CATEGORY[ext]);
    const isGenericMime =
      !file.mimetype || file.mimetype === 'application/octet-stream';

    if (!isKnownExtension || (!allowedMimeTypes.has(file.mimetype) && !isGenericMime)) {
      return cb(
        createHttpError(
          400,
          'El tipo de archivo no está permitido. Se aceptan PDF, Office (Word, Excel, PPT), CSV, imágenes (JPG, PNG, WEBP, GIF), texto (TXT, MD) y ZIP.'
        )
      );
    }

    if (isGenericMime && EXTENSION_DEFAULT_MIME[ext]) {
      file.mimetype = EXTENSION_DEFAULT_MIME[ext];
    }

    return cb(null, true);
  },
});

module.exports = {
  uploadMaterialFile,
  uploadsRoot,
  MAX_MATERIAL_UPLOAD_MB,
  FORMAT_LIMITS_MB,
  EXTENSION_DEFAULT_MIME,
  decodeOriginalName,
  resolveCategoryLimitMb,
};
