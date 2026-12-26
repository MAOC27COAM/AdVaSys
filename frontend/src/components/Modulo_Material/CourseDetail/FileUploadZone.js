import React, { useState, useRef } from 'react';
import PropTypes from 'prop-types';
import { UploadCloud, Link2, X } from 'lucide-react';
import { courseService } from '../../../services/courseService';
import {
  RESOURCE_CATEGORIES,
  MAX_UPLOAD_MB,
  getMaterialFormatMeta,
  isKnownAllowedFile,
  formatFileSize,
} from './materialUtils';
import styles from './FileUploadZone.module.css';

const ALLOWED_TYPES = new Set([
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

function FileUploadZone({ courseId, onUploadSuccess, onCancel }) {
  const [mode, setMode] = useState('file'); // 'file' | 'link'
  const [file, setFile] = useState(null);
  const [externalUrl, setExternalUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [resource, setResource] = useState('Teoría / Diapositivas');
  const [description, setDescription] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState(null);
  const [dragging, setDragging] = useState(false);

  const inputRef = useRef(null);
  const abortRef = useRef(null);

  const validateFile = (selectedFile) => {
    if (!selectedFile) return 'No se seleccionó ningún archivo.';

    if (selectedFile.size === 0) {
      return 'El archivo seleccionado está vacío (0 bytes).';
    }

    const isMimeAllowed = ALLOWED_TYPES.has(selectedFile.type);
    const isExtAllowed = isKnownAllowedFile(selectedFile);
    const isEmptyOrGenericMime =
      !selectedFile.type || selectedFile.type === 'application/octet-stream';

    if (!isExtAllowed || (!isMimeAllowed && !isEmptyOrGenericMime)) {
      return 'Formato no permitido.';
    }

    const meta = getMaterialFormatMeta({
      name: selectedFile.name,
      mimeType: selectedFile.type,
    });
    const limitMb = meta.limitMb || MAX_UPLOAD_MB;

    if (selectedFile.size > limitMb * 1024 * 1024) {
      return `El archivo excede los ${limitMb}MB permitidos para ${meta.badge}.`;
    }

    return null;
  };

  const acceptFile = (selectedFile) => {
    if (!selectedFile) return;

    const validationError = validateFile(selectedFile);
    if (validationError) {
      setError(validationError);
      setFile(null);
      return;
    }

    setFile(selectedFile);
    setError(null);
  };

  const handleFileChange = (event) => {
    acceptFile(event.target.files?.[0]);
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    setDragging(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    acceptFile(event.dataTransfer.files?.[0]);
  };

  const handleRemoveFile = () => {
    setFile(null);
    setError(null);
    setUploadProgress(0);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const handleCancelClick = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    onCancel?.();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (uploading) return;

    if (mode === 'link') {
      const cleanUrl = externalUrl.trim();
      if (!/^https?:\/\/.+/i.test(cleanUrl)) {
        setError('Ingresa una URL válida que comience con https:// o http://');
        return;
      }

      setUploading(true);
      setError(null);
      try {
        await courseService.createExternalMaterial(courseId, {
          name: customTitle.trim() || cleanUrl,
          externalUrl: cleanUrl,
          resource: resource || 'Enlace / Video',
          description: description.trim(),
        });
        setExternalUrl('');
        setCustomTitle('');
        setDescription('');
        onUploadSuccess?.();
      } catch (err) {
        setError(err?.response?.data?.error || 'Error al registrar el enlace.');
      } finally {
        setUploading(false);
      }
      return;
    }

    if (!file) return;

    setUploading(true);
    setUploadProgress(0);
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const formData = new FormData();
      formData.append('file', file);
      if (customTitle.trim()) {
        formData.append('name', customTitle.trim());
      }
      formData.append('resource', resource);
      formData.append('description', description.trim());

      await courseService.uploadMaterial(courseId, formData, {
        signal: controller.signal,
        onProgress: (percent) => setUploadProgress(percent),
      });

      handleRemoveFile();
      setCustomTitle('');
      setDescription('');
      onUploadSuccess?.();
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        setError('Subida cancelada.');
      } else {
        setError(err?.response?.data?.error || 'Error al subir el archivo.');
      }
    } finally {
      abortRef.current = null;
      setUploading(false);
    }
  };

  return (
    <div className={styles.uploadCard}>
      <div className={styles.headerRow}>
        <div className={styles.header}>
          <h3>Nuevo Recurso Académico</h3>
          <p>
            PDF/PPT/ZIP hasta 50MB · Word 25MB · Excel/CSV 15MB · Imágenes 10MB · Texto 2MB
          </p>
        </div>

        <div className={styles.modeTabs} role="tablist" aria-label="Tipo de recurso">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'file'}
            className={`${styles.modeTab} ${mode === 'file' ? styles.modeTabActive : ''}`}
            onClick={() => {
              setMode('file');
              setError(null);
            }}
          >
            <UploadCloud size={15} />
            Archivo local
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'link'}
            className={`${styles.modeTab} ${mode === 'link' ? styles.modeTabActive : ''}`}
            onClick={() => {
              setMode('link');
              setResource('Enlace / Video');
              setError(null);
            }}
          >
            <Link2 size={15} />
            Enlace / Video
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className={styles.form}>
        {mode === 'file' ? (
          <div
            className={`${styles.dropZone} ${file ? styles.hasFile : ''} ${
              dragging ? styles.dragging : ''
            }`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <input
              ref={inputRef}
              type="file"
              id="fileInput"
              className={styles.hiddenInput}
              onChange={handleFileChange}
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.md,.zip,image/jpeg,image/png,image/webp,image/gif"
            />

            <label htmlFor="fileInput" className={styles.fileLabel}>
              <div className={styles.iconWrap}>
                <UploadCloud size={26} />
              </div>

              {!file ? (
                <>
                  <span className={styles.primaryDropText}>Seleccionar archivo</span>
                  <span className={styles.secondaryDropText}>
                    o arrástralo aquí desde tu equipo
                  </span>
                </>
              ) : (
                <div className={styles.fileInfo}>
                  <span>{file.name}</span>
                  <small>{formatFileSize(file.size)}</small>
                </div>
              )}
            </label>

            {file && !uploading && (
              <button
                type="button"
                onClick={handleRemoveFile}
                className={styles.removeBtn}
                aria-label="Quitar archivo seleccionado"
              >
                <X size={15} />
              </button>
            )}
          </div>
        ) : (
          <div className={styles.inputGroup}>
            <label htmlFor="externalUrlInput">URL del recurso (YouTube, Drive, GeoGebra, etc.)</label>
            <input
              id="externalUrlInput"
              type="url"
              placeholder="https://www.youtube.com/watch?v=..."
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              className={styles.input}
            />
          </div>
        )}

        <div className={styles.metaGrid}>
          <div className={styles.inputGroup}>
            <label htmlFor="resourceCategorySelect">Tipo de material</label>
            <select
              id="resourceCategorySelect"
              value={resource}
              onChange={(e) => setResource(e.target.value)}
              className={styles.select}
            >
              {RESOURCE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="resourceDescriptionInput">Semana / Unidad y descripción</label>
            <input
              id="resourceDescriptionInput"
              type="text"
              placeholder="Ej: Semana 1 - Teoría de Exponentes"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={styles.input}
            />
          </div>
        </div>

        <div className={styles.inputGroup}>
          <label htmlFor="customTitleInput">
            Título visible {mode === 'file' ? '(opcional, reemplaza nombre del archivo)' : ''}
          </label>
          <input
            id="customTitleInput"
            type="text"
            placeholder={
              mode === 'link'
                ? 'Ej: Clase grabada Semana 1 - Álgebra'
                : 'Dejar vacío para usar el nombre original del archivo'
            }
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            className={styles.input}
          />
        </div>

        {uploading && mode === 'file' && (
          <div className={styles.progressBox} role="status" aria-live="polite">
            <div className={styles.progressHeader}>
              <span>Transfiriendo material al servidor...</span>
              <strong>{uploadProgress}%</strong>
            </div>
            <div className={styles.progressTrack}>
              <div
                className={styles.progressFill}
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {error && <div className={styles.error}>{error}</div>}

        <div className={styles.actions}>
          <button type="button" onClick={handleCancelClick} className={styles.cancel}>
            Cancelar
          </button>

          <button
            type="submit"
            disabled={uploading || (mode === 'file' ? !file : !externalUrl.trim())}
            className={styles.submit}
          >
            {uploading
              ? mode === 'file'
                ? `Subiendo (${uploadProgress}%)...`
                : 'Guardando...'
              : mode === 'file'
              ? 'Subir archivo'
              : 'Guardar enlace'}
          </button>
        </div>
      </form>
    </div>
  );
}

FileUploadZone.propTypes = {
  courseId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  onUploadSuccess: PropTypes.func,
  onCancel: PropTypes.func,
};

export default FileUploadZone;
