export const RESOURCE_CATEGORIES = [
  'Teoría / Diapositivas',
  'Práctica Dirigida',
  'Práctica Domiciliaria',
  'Solucionario',
  'Boletín / Compendio',
  'Enlace / Video',
  'Material Complementario',
];

export const FORMAT_SIZE_LIMITS_MB = {
  pdf: 50,
  presentation: 50,
  archive: 50,
  word: 25,
  spreadsheet: 15,
  image: 10,
  text: 2,
};

export const MAX_UPLOAD_MB = 50;

const EXT_INFO = {
  pdf: { category: 'pdf', badge: 'PDF', label: 'Documento PDF', color: '#ef4444', softBg: 'rgba(239, 68, 68, 0.14)', previewable: true },
  doc: { category: 'word', badge: 'DOC', label: 'Documento Word', color: '#3b82f6', softBg: 'rgba(59, 130, 246, 0.14)', previewable: true },
  docx: { category: 'word', badge: 'DOCX', label: 'Documento Word', color: '#3b82f6', softBg: 'rgba(59, 130, 246, 0.14)', previewable: true },
  ppt: { category: 'presentation', badge: 'PPT', label: 'Presentación', color: '#f97316', softBg: 'rgba(249, 115, 22, 0.14)', previewable: true },
  pptx: { category: 'presentation', badge: 'PPTX', label: 'Presentación', color: '#f97316', softBg: 'rgba(249, 115, 22, 0.14)', previewable: true },
  xls: { category: 'spreadsheet', badge: 'XLS', label: 'Hoja de Cálculo', color: '#10b981', softBg: 'rgba(16, 185, 129, 0.14)', previewable: true },
  xlsx: { category: 'spreadsheet', badge: 'XLSX', label: 'Hoja de Cálculo', color: '#10b981', softBg: 'rgba(16, 185, 129, 0.14)', previewable: true },
  csv: { category: 'spreadsheet', badge: 'CSV', label: 'Datos CSV', color: '#10b981', softBg: 'rgba(16, 185, 129, 0.14)', previewable: true },
  png: { category: 'image', badge: 'PNG', label: 'Imagen PNG', color: '#06b6d4', softBg: 'rgba(6, 182, 212, 0.14)', previewable: true },
  jpg: { category: 'image', badge: 'JPG', label: 'Imagen JPG', color: '#06b6d4', softBg: 'rgba(6, 182, 212, 0.14)', previewable: true },
  jpeg: { category: 'image', badge: 'JPG', label: 'Imagen JPEG', color: '#06b6d4', softBg: 'rgba(6, 182, 212, 0.14)', previewable: true },
  webp: { category: 'image', badge: 'WEBP', label: 'Imagen WebP', color: '#06b6d4', softBg: 'rgba(6, 182, 212, 0.14)', previewable: true },
  gif: { category: 'image', badge: 'GIF', label: 'Imagen GIF', color: '#06b6d4', softBg: 'rgba(6, 182, 212, 0.14)', previewable: true },
  txt: { category: 'text', badge: 'TXT', label: 'Texto Plano', color: '#a855f7', softBg: 'rgba(168, 85, 247, 0.14)', previewable: true },
  md: { category: 'text', badge: 'MD', label: 'Nota Markdown', color: '#a855f7', softBg: 'rgba(168, 85, 247, 0.14)', previewable: true },
  zip: { category: 'archive', badge: 'ZIP', label: 'Archivo Comprimido', color: '#eab308', softBg: 'rgba(234, 179, 8, 0.14)', previewable: true },
};

export const getFileExtension = (fileName = '') => {
  const clean = String(fileName || '').split('?')[0].trim();
  const idx = clean.lastIndexOf('.');
  if (idx <= 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
};

export const isExternalResource = (file = {}) =>
  file?.mimeType === 'text/uri-list' || /^https?:\/\//i.test(String(file?.path || ''));

export const getYouTubeEmbedUrl = (rawUrl = '') => {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (u.pathname.startsWith('/embed/')) return rawUrl;
    }
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '');
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
  } catch (e) {
    return null;
  }
  return null;
};

export const getMaterialFormatMeta = (file = {}) => {
  if (isExternalResource(file)) {
    const yt = getYouTubeEmbedUrl(file.path);
    return {
      category: 'link',
      badge: yt ? 'VIDEO' : 'ENLACE',
      label: yt ? 'Video Educativo' : 'Recurso Externo',
      color: '#ec4899',
      softBg: 'rgba(236, 72, 153, 0.14)',
      previewable: Boolean(yt),
      isExternal: true,
      embedUrl: yt,
      limitMb: 0,
    };
  }

  const ext = getFileExtension(file.name || file.path);
  if (ext && EXT_INFO[ext]) {
    const meta = EXT_INFO[ext];
    return {
      ...meta,
      ext,
      isExternal: false,
      limitMb: FORMAT_SIZE_LIMITS_MB[meta.category] || MAX_UPLOAD_MB,
    };
  }

  const mime = String(file.mimeType || '').toLowerCase();
  if (mime.includes('pdf')) return { ...EXT_INFO.pdf, ext: 'pdf', isExternal: false, limitMb: 50 };
  if (mime.includes('word')) return { ...EXT_INFO.docx, ext: 'docx', isExternal: false, limitMb: 25 };
  if (mime.includes('presentation') || mime.includes('powerpoint')) {
    return { ...EXT_INFO.pptx, ext: 'pptx', isExternal: false, limitMb: 50 };
  }
  if (mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('csv')) {
    return { ...EXT_INFO.xlsx, ext: 'xlsx', isExternal: false, limitMb: 15 };
  }
  if (mime.includes('image')) return { ...EXT_INFO.png, ext: 'img', isExternal: false, limitMb: 10 };
  if (mime.includes('text')) return { ...EXT_INFO.txt, ext: 'txt', isExternal: false, limitMb: 2 };
  if (mime.includes('zip')) return { ...EXT_INFO.zip, ext: 'zip', isExternal: false, limitMb: 50 };

  return {
    category: 'other',
    badge: (ext || 'ARCHIVO').toUpperCase().slice(0, 6),
    label: 'Archivo adjunto',
    color: '#94a3b8',
    softBg: 'rgba(148, 163, 184, 0.14)',
    previewable: false,
    isExternal: false,
    limitMb: MAX_UPLOAD_MB,
  };
};

export const isKnownAllowedFile = (selectedFile) => {
  if (!selectedFile) return false;
  const ext = getFileExtension(selectedFile.name);
  return Boolean(EXT_INFO[ext]);
};

export const formatFileSize = (bytes) => {
  if (bytes === null || bytes === undefined || Number.isNaN(Number(bytes)) || Number(bytes) <= 0) {
    return null;
  }
  const num = Number(bytes);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
};

export const formatShortDate = (isoDate) => {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const extractUnitGroup = (file = {}) => {
  const source = `${file.description || ''} ${file.name || ''}`;
  const weekMatch = source.match(/\b(semana|sem|unidad|m[oó]dulo|tema)\s*0*(\d{1,2})\b/i);
  if (weekMatch) {
    const prefix = weekMatch[1].toLowerCase();
    const num = Number(weekMatch[2]);
    const labelPrefix =
      prefix.startsWith('sem')
        ? 'Semana'
        : prefix.startsWith('uni')
        ? 'Unidad'
        : prefix.startsWith('tem')
        ? 'Tema'
        : 'Módulo';
    return {
      key: `${labelPrefix.toLowerCase()}-${String(num).padStart(2, '0')}`,
      title: `${labelPrefix} ${num}`,
      order: num,
    };
  }
  return {
    key: 'general',
    title: 'Recursos Generales del Curso',
    order: 999,
  };
};
