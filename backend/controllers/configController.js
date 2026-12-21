const configService = require('../services/configService');
const path = require('path');
const fs = require('fs');

const getSettings = async (req, res, next) => {
  try {
    res.json(await configService.getSettings());
  } catch (e) {
    next(e);
  }
};

const putSettings = async (req, res, next) => {
  try {
    res.json(await configService.setSettings(req.body || {}));
  } catch (e) {
    next(e);
  }
};

const uploadAttendanceSound = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Selecciona un archivo de audio válido.' });
    const extension = path.extname(req.file.filename).toLowerCase();
    const handle = await fs.promises.open(req.file.path, 'r');
    const header = Buffer.alloc(12);
    try {
      await handle.read(header, 0, header.length, 0);
    } finally {
      await handle.close();
    }
    const validAudio = extension === '.wav'
      ? header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WAVE'
      : extension === '.ogg'
        ? header.toString('ascii', 0, 4) === 'OggS'
        : extension === '.webm'
          ? header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3
          : extension === '.mp3'
            ? header.toString('ascii', 0, 3) === 'ID3' || (header[0] === 0xff && (header[1] & 0xe0) === 0xe0)
            : false;
    if (!validAudio) {
      await fs.promises.unlink(req.file.path);
      return res.status(400).json({ error: 'El archivo no parece contener audio en el formato declarado.' });
    }
    const soundUrl = `/uploads/attendance-sounds/${path.basename(req.file.filename)}`;
    await configService.setSettings({ ATTENDANCE_DEBT_SOUND_URL: soundUrl });
    res.status(201).json({ soundUrl });
  } catch (e) {
    if (req.file?.path) await fs.promises.unlink(req.file.path).catch(() => {});
    next(e);
  }
};

const getSenders = async (req, res, next) => {
  try {
    res.json(await configService.listSenders());
  } catch (e) {
    next(e);
  }
};

const postSender = async (req, res, next) => {
  try {
    res.status(201).json(await configService.upsertSender(req.body || {}));
  } catch (e) {
    next(e);
  }
};

const getContacts = async (req, res, next) => {
  try {
    res.json(await configService.listContacts(req.query));
  } catch (e) {
    next(e);
  }
};

const patchContactOptOut = async (req, res, next) => {
  try {
    res.json(await configService.setOptOut(req.params.id, req.body?.optOut !== false));
  } catch (e) {
    next(e);
  }
};

const getLogs = async (req, res, next) => {
  try {
    res.json(await configService.listLogs(req.query));
  } catch (e) {
    next(e);
  }
};

const postRetryLog = async (req, res, next) => {
  try {
    res.json(await configService.retryLog(req.params.id));
  } catch (e) {
    next(e);
  }
};

const getSession = async (req, res, next) => {
  try {
    // El QR es una credencial temporal: no debe quedar en cachés del navegador/proxy.
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.json(await configService.getSession());
  } catch (e) {
    next(e);
  }
};

const postPairingCode = async (req, res, next) => {
  try {
    res.status(202).json(await configService.requestPairingCode(req.body?.phoneE164));
  } catch (e) {
    if (String(e.message || '').includes('apoderado')) {
      return res.status(400).json({ error: e.message });
    }
    next(e);
  }
};

const postLink = async (req, res, next) => {
  try {
    res.status(202).json(
      await configService.requestLink(req.body?.phoneE164, { label: req.body?.label })
    );
  } catch (e) {
    if (String(e.message || '').includes('apoderado')) {
      return res.status(400).json({ error: e.message });
    }
    next(e);
  }
};

const postCancelLink = async (req, res, next) => {
  try {
    res.json(await configService.cancelLink());
  } catch (e) {
    next(e);
  }
};

const deleteSender = async (req, res, next) => {  try {
    res.json(await configService.deleteSender(req.params.id, { actorId: req.user?.id || null }));
  } catch (e) {
    if (String(e.message || '').includes('no encontrado')) {
      return res.status(404).json({ error: e.message });
    }
    next(e);
  }
};

module.exports = {
  getSettings,
  putSettings,
  uploadAttendanceSound,
  getSenders,
  postSender,
  deleteSender,
  getContacts,
  patchContactOptOut,
  getLogs,
  postRetryLog,
  getSession,
  postPairingCode,
  postLink,
  postCancelLink,
};
