import api from './api';

// Caché en memoria durante la sesión activa para evitar re-descargar binarios ya abiertos
const binaryCache = new Map();
const MAX_CACHE_ITEMS = 12;

const rememberBinary = (cacheKey, arrayBuffer) => {
  if (!arrayBuffer) return;
  if (binaryCache.has(cacheKey)) {
    binaryCache.delete(cacheKey);
  } else if (binaryCache.size >= MAX_CACHE_ITEMS) {
    const oldestKey = binaryCache.keys().next().value;
    binaryCache.delete(oldestKey);
  }
  binaryCache.set(cacheKey, arrayBuffer);
};

export const courseService = {
  getAllCourses: async () => {
    const response = await api.get('/courses');
    return response.data;
  },

  getCourseById: async (courseId) => {
    const response = await api.get(`/courses/${courseId}`);
    return response.data;
  },

  createCourse: async (courseData) => {
    const response = await api.post('/courses', courseData);
    return response.data;
  },

  updateCourse: async (courseId, courseData) => {
    const response = await api.patch(`/courses/${courseId}`, courseData);
    return response.data;
  },

  deleteCourse: async (courseId) => {
    const response = await api.delete(`/courses/${courseId}`);
    return response.data;
  },

  getCourseMaterials: async (courseId) => {
    const response = await api.get(`/courses/${courseId}/materials`);
    return response.data;
  },

  uploadMaterial: async (courseId, formData, options = {}) => {
    const { onProgress, signal } = options;
    const response = await api.post(`/courses/${courseId}/materials`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      signal,
      onUploadProgress: (progressEvent) => {
        if (!onProgress || !progressEvent.total) return;
        const percent = Math.min(
          100,
          Math.round((progressEvent.loaded * 100) / progressEvent.total)
        );
        onProgress(percent, progressEvent.loaded, progressEvent.total);
      },
    });
    return response.data;
  },

  createExternalMaterial: async (courseId, payload) => {
    const response = await api.post(`/courses/${courseId}/materials`, payload);
    return response.data;
  },

  updateMaterialMetadata: async (fileId, payload) => {
    const response = await api.patch(`/materials/${fileId}`, payload);
    return response.data;
  },

  deleteMaterial: async (fileId) => {
    binaryCache.delete(String(fileId));
    const response = await api.delete(`/materials/${fileId}`);
    return response.data;
  },

  getMaterialBinary: async (fileId, options = {}) => {
    const { onProgress, signal, bypassCache = false } = options;
    const key = String(fileId);

    if (!bypassCache && binaryCache.has(key)) {
      if (onProgress) onProgress(100);
      return binaryCache.get(key);
    }

    const response = await api.get(`/materials/${fileId}/file`, {
      responseType: 'arraybuffer',
      signal,
      onDownloadProgress: (progressEvent) => {
        if (!onProgress) return;
        if (progressEvent.total) {
          const percent = Math.min(
            100,
            Math.round((progressEvent.loaded * 100) / progressEvent.total)
          );
          onProgress(percent, progressEvent.loaded, progressEvent.total);
        }
      },
    });

    rememberBinary(key, response.data);
    return response.data;
  },

  clearMaterialCache: () => {
    binaryCache.clear();
  },
};
