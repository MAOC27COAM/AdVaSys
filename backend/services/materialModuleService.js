const fs = require('fs');
const path = require('path');
const prisma = require('../utils/prismaClient');
const { createHttpError } = require('../utils/httpError');
const { getRoleName } = require('../middlewares/roleGuard');
const {
  decodeOriginalName,
  resolveCategoryLimitMb,
  EXTENSION_DEFAULT_MIME,
} = require('../middlewares/materialUploadMiddleware');
const courseService = require('./courseModuleService');

const parseFileId = (fileId) => {
  const parsedId = parseInt(fileId, 10);
  if (Number.isNaN(parsedId)) {
    throw createHttpError(400, 'El identificador del material no es válido.');
  }
  return parsedId;
};

const fileInclude = {
  user: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
    },
  },
  course: {
    select: {
      id: true,
      title: true,
    },
  },
};

const verifyMagicSignature = (filePath, ext) => {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(8);
    const bytesRead = fs.readSync(fd, buffer, 0, 8, 0);
    fs.closeSync(fd);

    if (bytesRead === 0) {
      throw createHttpError(400, 'El archivo adjunto está vacío (0 bytes).');
    }

    if (ext === '.pdf') {
      const isPdf =
        buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46; // %PDF
      if (!isPdf) {
        throw createHttpError(400, 'El archivo no tiene una firma binaria PDF válida.');
      }
    } else if (ext === '.png') {
      const isPng =
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
      if (!isPng) {
        throw createHttpError(400, 'El archivo no tiene una firma binaria PNG válida.');
      }
    } else if (ext === '.jpg' || ext === '.jpeg') {
      const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      if (!isJpg) {
        throw createHttpError(400, 'El archivo no tiene una firma binaria JPEG válida.');
      }
    } else if (ext === '.gif') {
      const isGif =
        buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38;
      if (!isGif) {
        throw createHttpError(400, 'El archivo no tiene una firma binaria GIF válida.');
      }
    } else if (ext === '.webp') {
      const isRiff =
        buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;
      if (!isRiff) {
        throw createHttpError(400, 'El archivo no tiene una firma binaria WEBP válida.');
      }
    } else if (['.docx', '.pptx', '.xlsx', '.zip'].includes(ext)) {
      const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b; // PK..
      if (!isZip) {
        throw createHttpError(
          400,
          `El archivo ${ext} parece estar dañado o no corresponde a su formato real.`
        );
      }
    }
  } catch (err) {
    if (err.statusCode) throw err;
    throw createHttpError(400, 'No se pudo verificar la integridad del archivo subido.');
  }
};

const isExternalMaterial = (file) =>
  file?.mimeType === 'text/uri-list' || /^https?:\/\//i.test(String(file?.path || ''));

const validateExternalUrl = (rawUrl) => {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Protocolo no permitido');
    }
    return parsed.toString();
  } catch (err) {
    throw createHttpError(400, 'Ingresa un enlace válido que inicie con https:// o http://.');
  }
};

const ensureMaterialExists = async (fileId) => {
  const id = parseFileId(fileId);
  const file = await prisma.file.findUnique({
    where: { id },
    include: fileInclude,
  });

  if (!file) {
    throw createHttpError(404, 'No se encontró el material solicitado.');
  }

  return file;
};

const ensureMaterialIsAvailableOnDisk = (file) => {
  if (isExternalMaterial(file)) return;

  const relativePath = String(file.path || '').replace(/^\/+/, '');
  const absolutePath = path.join(__dirname, '..', relativePath);

  if (!fs.existsSync(absolutePath)) {
    throw createHttpError(
      404,
      'El archivo fue registrado, pero no se encuentra disponible en el almacenamiento local.'
    );
  }
};

const resolveMaterialAbsolutePath = (file) => {
  const relativePath = String(file.path || '').replace(/^\/+/, '');
  return path.join(__dirname, '..', relativePath);
};

module.exports = {
  createMaterialForCourse: async ({
    courseId,
    userId,
    file,
    name,
    externalUrl,
    description,
    resource,
  }) => {
    const course = await courseService.getCourseById(courseId, { includeDetails: false });

    // Caso 1: Recurso por enlace externo (Video / Clase grabada / Drive / Simulador)
    if (!file && externalUrl) {
      const normalizedUrl = validateExternalUrl(externalUrl);
      const displayTitle = String(name || '').trim() || normalizedUrl;

      return prisma.file.create({
        data: {
          name: displayTitle,
          path: normalizedUrl,
          mimeType: 'text/uri-list',
          size: 0,
          description: description ? String(description).trim() : null,
          resource: resource ? String(resource).trim() : 'Enlace / Video',
          uploadedBy: userId,
          courseId: course.id,
        },
        include: fileInclude,
      });
    }

    // Caso 2: Archivo físico
    if (!file) {
      throw createHttpError(400, 'Debes adjuntar un archivo o especificar un enlace válido.');
    }

    if (!file.size || file.size <= 0) {
      throw createHttpError(400, 'El archivo seleccionado está vacío (0 bytes).');
    }

    const cleanOriginalName =
      file.decodedOriginalName || decodeOriginalName(file.originalname);
    const ext = path.extname(cleanOriginalName).toLowerCase();
    const maxCategoryMb = resolveCategoryLimitMb(cleanOriginalName);

    if (file.size > maxCategoryMb * 1024 * 1024) {
      throw createHttpError(
        400,
        `Para archivos ${ext.toUpperCase() || 'de este tipo'}, el límite máximo es ${maxCategoryMb} MB.`
      );
    }

    verifyMagicSignature(file.path, ext);

    const resolvedMime =
      !file.mimetype || file.mimetype === 'application/octet-stream'
        ? EXTENSION_DEFAULT_MIME[ext] || 'application/octet-stream'
        : file.mimetype;

    const relativePath = path
      .join('uploads', 'courses', String(course.id), file.filename)
      .replace(/\\/g, '/');

    const finalDisplayName = String(name || '').trim() || cleanOriginalName;

    const material = await prisma.file.create({
      data: {
        name: finalDisplayName,
        path: `/${relativePath}`,
        mimeType: resolvedMime,
        size: file.size,
        description: description ? String(description).trim() : null,
        resource: resource ? String(resource).trim() : null,
        uploadedBy: userId,
        courseId: course.id,
      },
      include: fileInclude,
    });

    return material;
  },

  updateFileMetadata: async (fileId, data) => {
    const id = parseFileId(fileId);
    const payload = {};

    if (data.description !== undefined) {
      payload.description = data.description ? String(data.description).trim() : null;
    }

    if (data.resource !== undefined) {
      payload.resource = data.resource ? String(data.resource).trim() : null;
    }

    if (data.name !== undefined && String(data.name).trim()) {
      payload.name = String(data.name).trim();
    }

    if (Object.keys(payload).length === 0) {
      throw createHttpError(400, 'Debes enviar al menos un campo editable del material.');
    }

    try {
      return await prisma.file.update({
        where: { id },
        data: payload,
        include: fileInclude,
      });
    } catch (error) {
      if (error.code === 'P2025') {
        throw createHttpError(404, 'No se encontró el material que intentas actualizar.');
      }
      throw error;
    }
  },

  getFilesByCourse: async (courseId) => {
    const course = await courseService.getCourseById(courseId, { includeDetails: false });

    const materials = await prisma.file.findMany({
      where: { courseId: course.id },
      orderBy: { uploadedAt: 'desc' },
      include: fileInclude,
    });

    return {
      course: {
        id: course.id,
        title: course.title,
      },
      materials,
    };
  },

  getMaterialAccessData: async (fileId, user) => {
    const roleName = getRoleName(user);
    const file = await ensureMaterialExists(fileId);
    ensureMaterialIsAvailableOnDisk(file);

    if (roleName === 'student') {
      await courseService.assertStudentCourseAccess(file.course.id, user.id);
    } else if (!['matriculador', 'admin', 'kami', 'teacher'].includes(roleName)) {
      throw createHttpError(403, 'Tu rol no tiene permiso para consultar este material.');
    }

    return {
      fileId: file.id,
      fileName: file.name,
      mimeType: file.mimeType,
      size: file.size,
      externalUrl: isExternalMaterial(file) ? file.path : null,
      courseId: file.course.id,
      courseTitle: file.course.title,
    };
  },

  streamMaterialFile: async (fileId, user) => {
    const roleName = getRoleName(user);
    const file = await ensureMaterialExists(fileId);

    if (isExternalMaterial(file)) {
      throw createHttpError(400, 'Este material es un enlace externo y no un archivo descargable.');
    }

    ensureMaterialIsAvailableOnDisk(file);

    if (roleName === 'student') {
      await courseService.assertStudentCourseAccess(file.course.id, user.id);
    } else if (!['matriculador', 'admin', 'kami', 'teacher'].includes(roleName)) {
      throw createHttpError(403, 'Tu rol no tiene permiso para consultar este material.');
    }

    return {
      file,
      absolutePath: resolveMaterialAbsolutePath(file),
    };
  },

  deleteMaterial: async (fileId) => {
    const file = await ensureMaterialExists(fileId);
    const isExternal = isExternalMaterial(file);
    const absolutePath = isExternal ? null : resolveMaterialAbsolutePath(file);

    await prisma.file.delete({
      where: { id: file.id },
    });

    if (!isExternal && absolutePath) {
      try {
        if (fs.existsSync(absolutePath)) {
          fs.unlinkSync(absolutePath);
        }
      } catch (error) {
        if (error.code !== 'ENOENT') {
          console.warn('[MaterialDeleteWarning] No se pudo borrar el archivo fisico:', error.message);
        }
      }
    }

    return {
      id: file.id,
      name: file.name,
    };
  },
};
