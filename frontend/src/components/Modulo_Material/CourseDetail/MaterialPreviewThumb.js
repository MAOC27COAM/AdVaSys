import React, { useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { courseService } from '../../../services/courseService';
import FileIcon from './FileIcon';
import { getMaterialFormatMeta } from './materialUtils';
import { parseDocxContent, parsePptxSlides, listZipEntries } from './officeParser';
import styles from './MaterialPreviewThumb.module.css';

// Carga diferida de pdfjs-dist y xlsx solo cuando haya tarjetas que los requieran
let pdfjsPromise = null;
const loadPdfJs = async () => {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = `${process.env.PUBLIC_URL}/pdf.worker.min.mjs`;
      return lib;
    });
  }
  return pdfjsPromise;
};

const loadXlsx = () => import('xlsx');

// Caché en memoria de miniaturas ya generadas en la sesión
const thumbCache = new Map();

const getYouTubeId = (url = '') => {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com')) return u.searchParams.get('v');
    if (u.hostname === 'youtu.be') return u.pathname.replace(/^\/+/, '');
  } catch (e) {
    return null;
  }
  return null;
};

// Evitar cargar archivos extremadamente pesados (> 12 MB) automáticamente en segundo plano para la miniatura
const AUTO_THUMB_MAX_BYTES = 12 * 1024 * 1024;

function MaterialPreviewThumb({ file }) {
  const fileId = file?.id || file?._id;
  const meta = getMaterialFormatMeta(file);
  const containerRef = useRef(null);

  const [inView, setInView] = useState(false);
  const [previewData, setPreviewData] = useState(() =>
    fileId && thumbCache.has(String(fileId)) ? thumbCache.get(String(fileId)) : null
  );
  const [loading, setLoading] = useState(false);

  // Lazy load: solo generar miniatura cuando la tarjeta entra al viewport
  useEffect(() => {
    if (previewData) return undefined;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '180px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [previewData]);

  useEffect(() => {
    if (!inView || previewData || !fileId) return undefined;

    // Enlaces externos / YouTube
    if (meta.isExternal) {
      const ytId = getYouTubeId(file.path);
      const result = ytId
        ? { kind: 'image', url: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` }
        : { kind: 'link', host: (() => { try { return new URL(file.path).hostname; } catch { return file.path; } })() };
      thumbCache.set(String(fileId), result);
      setPreviewData(result);
      return undefined;
    }

    // Si supera 12 MB, mostramos maqueta estilizada instantánea estilo Drive para no saturar red móvil
    if (Number(file.size) > AUTO_THUMB_MAX_BYTES) {
      const fallback = { kind: 'stylized' };
      thumbCache.set(String(fileId), fallback);
      setPreviewData(fallback);
      return undefined;
    }

    let cancelled = false;

    const generatePreview = async () => {
      setLoading(true);
      try {
        const buffer = await courseService.getMaterialBinary(fileId);
        if (cancelled) return;

        let generated = { kind: 'stylized' };

        if (meta.category === 'image') {
          const blob = new Blob([buffer], { type: file.mimeType || 'image/png' });
          // Convertir a dataURL pequeño mediante canvas para cachearlo sin fugas de ObjectURL
          const bitmapUrl = URL.createObjectURL(blob);
          generated = await new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              try {
                const targetW = 360;
                const scale = Math.min(1, targetW / (img.width || targetW));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.floor(img.width * scale));
                canvas.height = Math.max(1, Math.floor(img.height * scale));
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                URL.revokeObjectURL(bitmapUrl);
                resolve({ kind: 'image', url: canvas.toDataURL('image/jpeg', 0.82) });
              } catch {
                URL.revokeObjectURL(bitmapUrl);
                resolve({ kind: 'stylized' });
              }
            };
            img.onerror = () => {
              URL.revokeObjectURL(bitmapUrl);
              resolve({ kind: 'stylized' });
            };
            img.src = bitmapUrl;
          });
        } else if (meta.category === 'pdf') {
          const pdfjsLib = await loadPdfJs();
          const loadingTask = pdfjsLib.getDocument({ data: buffer.slice(0) });
          const pdf = await loadingTask.promise;
          const page = await pdf.getPage(1);
          const baseVp = page.getViewport({ scale: 1 });
          const scale = 340 / (baseVp.width || 595);
          const vp = page.getViewport({ scale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(vp.width);
          canvas.height = Math.floor(vp.height);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          loadingTask.destroy();
          generated = { kind: 'pdfPage', url: dataUrl, pages: pdf.numPages };
        } else if (meta.category === 'spreadsheet') {
          const XLSX = await loadXlsx();
          const wb = XLSX.read(buffer, { type: 'array', sheetRows: 6 });
          const firstSheet = wb.Sheets[wb.SheetNames[0]];
          const rows = XLSX.utils
            .sheet_to_json(firstSheet, { header: 1, defval: '' })
            .slice(0, 5)
            .map((r) => r.slice(0, 4));
          generated = { kind: 'sheet', rows };
        } else if (meta.category === 'text') {
          const snippet = new TextDecoder('utf-8').decode(buffer.slice(0, 600)).trim();
          generated = { kind: 'docText', lines: snippet.split(/\r?\n/).slice(0, 8) };
        } else if (meta.category === 'word' && meta.ext === 'docx') {
          const paragraphs = await parseDocxContent(buffer);
          generated = {
            kind: 'docText',
            lines: paragraphs.slice(0, 7).map((p) => p.text),
          };
        } else if (meta.category === 'presentation' && meta.ext === 'pptx') {
          const slides = await parsePptxSlides(buffer);
          const first = slides[0];
          generated = {
            kind: 'slide',
            title: first?.title || file.name,
            bullets: (first?.bullets || []).slice(0, 3),
            count: slides.length,
          };
        } else if (meta.category === 'archive') {
          const entries = listZipEntries(buffer)
            .filter((e) => !e.isDirectory)
            .slice(0, 5)
            .map((e) => e.name.split('/').pop());
          generated = { kind: 'zip', entries };
        }

        if (!cancelled) {
          thumbCache.set(String(fileId), generated);
          setPreviewData(generated);
        }
      } catch (err) {
        if (!cancelled) {
          const fallback = { kind: 'stylized' };
          thumbCache.set(String(fileId), fallback);
          setPreviewData(fallback);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    generatePreview();

    return () => {
      cancelled = true;
    };
  }, [inView, previewData, fileId, file, meta]);

  return (
    <div ref={containerRef} className={styles.canvasArea}>
      {loading && <div className={styles.shimmerOverlay} />}

      {/* Miniatura real de Página 1 de PDF (estilo hoja de papel en Google Drive) */}
      {previewData?.kind === 'pdfPage' && (
        <div className={styles.paperFrame}>
          <img
            src={previewData.url}
            alt={`Vista previa de ${file.name}`}
            className={styles.paperImg}
          />
          {previewData.pages > 1 && (
            <span className={styles.cornerCount}>{previewData.pages} págs.</span>
          )}
        </div>
      )}

      {/* Miniatura real de Imagen o Video YouTube */}
      {previewData?.kind === 'image' && (
        <img
          src={previewData.url}
          alt={`Vista previa de ${file.name}`}
          className={styles.fullCoverImg}
        />
      )}

      {/* Miniatura tipo Hoja de Word / Texto estilo Google Docs */}
      {previewData?.kind === 'docText' && (
        <div className={styles.docPageSheet}>
          <div
            className={styles.docAccentBar}
            style={{ backgroundColor: meta.color }}
          />
          {previewData.lines?.length > 0 ? (
            previewData.lines.map((line, i) => (
              <p key={i} className={i === 0 ? styles.docFirstLine : styles.docLine}>
                {line}
              </p>
            ))
          ) : (
            <p className={styles.docLine}>{file.description || file.name}</p>
          )}
        </div>
      )}

      {/* Miniatura tipo Diapositiva PowerPoint estilo Google Slides */}
      {previewData?.kind === 'slide' && (
        <div className={styles.slideDeckFrame}>
          <div className={styles.slideHeaderBar} />
          <div className={styles.slideTitle}>{previewData.title}</div>
          {previewData.bullets?.map((b, idx) => (
            <div key={idx} className={styles.slideBullet}>
              • {b}
            </div>
          ))}
          {previewData.count > 1 && (
            <span className={styles.cornerCount}>{previewData.count} diapos.</span>
          )}
        </div>
      )}

      {/* Miniatura tipo Cuadrícula Excel estilo Google Sheets */}
      {previewData?.kind === 'sheet' && (
        <div className={styles.miniSheetWrap}>
          <table className={styles.miniSheetTable}>
            <tbody>
              {previewData.rows?.map((r, rIdx) => (
                <tr key={rIdx}>
                  {r.map((cell, cIdx) => (
                    <td key={cIdx} className={rIdx === 0 ? styles.miniHeadCell : ''}>
                      {String(cell ?? '').slice(0, 12)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Miniatura de contenido ZIP */}
      {previewData?.kind === 'zip' && (
        <div className={styles.docPageSheet}>
          <div
            className={styles.docAccentBar}
            style={{ backgroundColor: meta.color }}
          />
          {previewData.entries?.map((entryName, idx) => (
            <p key={idx} className={styles.zipLine}>
              📦 {entryName}
            </p>
          ))}
        </div>
      )}

      {/* Fallback o archivo grande / enlace externo */}
      {(!previewData ||
        previewData.kind === 'stylized' ||
        previewData.kind === 'link') &&
        !loading && (
          <div className={styles.stylizedFallback}>
            <div className={styles.bigIconBox}>
              <FileIcon file={file} size={34} />
            </div>
            {previewData?.host && (
              <span className={styles.hostLabel}>{previewData.host}</span>
            )}
          </div>
        )}
    </div>
  );
}

MaterialPreviewThumb.propTypes = {
  file: PropTypes.object.isRequired,
};

export default MaterialPreviewThumb;
