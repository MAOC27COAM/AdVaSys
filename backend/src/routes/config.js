const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../../middlewares/authMiddleware');
const { requireRoles } = require('../../middlewares/roleGuard');
const configController = require('../../controllers/configController');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

router.use(authMiddleware, requireRoles(['admin', 'kami']));

const soundDirectory = path.join(__dirname, '..', '..', 'uploads', 'attendance-sounds');
const soundUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, callback) => {
      fs.mkdir(soundDirectory, { recursive: true }, (error) => callback(error, soundDirectory));
    },
    filename: (req, file, callback) => {
      const extensionByMime = {
        'audio/wav': '.wav',
        'audio/x-wav': '.wav',
        'audio/mpeg': '.mp3',
        'audio/ogg': '.ogg',
        'audio/webm': '.webm',
      };
      callback(null, `${crypto.randomUUID()}${extensionByMime[file.mimetype]}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const allowedTypes = new Set(['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/ogg', 'audio/webm']);
    if (!allowedTypes.has(file.mimetype)) {
      const error = new Error('Formato de audio no permitido. Usa WAV, MP3, OGG o WEBM.');
      error.statusCode = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

const rateLimit = require('express-rate-limit');

const sessionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { error: 'Demasiadas consultas de sesión. Espera un momento.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const pairingLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  message: { error: 'Demasiadas solicitudes de pairing-code. Espera un momento.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/whatsapp', configController.getSettings);
router.put('/whatsapp', configController.putSettings);
router.post('/attendance/sound', (req, res, next) => {
  soundUpload.single('sound')(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'El audio no puede superar 5 MB.' });
    }
    next(error);
  });
}, configController.uploadAttendanceSound);
router.get('/whatsapp/senders', configController.getSenders);
router.post('/whatsapp/senders', configController.postSender);
router.delete('/whatsapp/senders/:id', configController.deleteSender);
router.get('/whatsapp/session', sessionLimiter, configController.getSession);
router.post('/whatsapp/session/pairing-code', pairingLimiter, configController.postPairingCode);
router.post('/whatsapp/session/link', pairingLimiter, configController.postLink);
router.post('/whatsapp/session/link/cancel', sessionLimiter, configController.postCancelLink);
router.get('/whatsapp/contacts', configController.getContacts);
router.patch('/whatsapp/contacts/:id/opt-out', configController.patchContactOptOut);
router.get('/whatsapp/logs', configController.getLogs);
router.post('/whatsapp/logs/:id/retry', configController.postRetryLog);

module.exports = router;
