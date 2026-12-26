import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import * as pdfjsLib from 'pdfjs-dist';
import * as XLSX from 'xlsx';
import {
  Maximize2,
  Minus,
  Plus,
  RotateCw,
  X,
} from 'lucide-react';
import { getMaterialFormatMeta, formatFileSize } from './materialUtils';
import { parseDocxContent, parsePptxSlides, listZipEntries } from './officeParser';
import styles from './CustomViewer.module.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = `${process.env.PUBLIC_URL}/pdf.worker.min.mjs`;

function VirtualPdfPage({ pdfDoc, pageNum, zoom, baseSize, onPageVisible }) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const renderTaskRef = useRef(null);
  const [isVisible, setIsVisible] = useState(pageNum <= 2);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          setIsVisible(entry.isIntersecting);
          if (entry.intersectionRatio >= 0.45 && onPageVisible) {
            onPageVisible(pageNum);
          }
        });
      },
      {
        rootMargin: '500px 0px',
        threshold: [0, 0.45],
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [pageNum, onPageVisible]);

  useEffect(() => {
    if (!pdfDoc || !isVisible) return undefined;

    let cancelled = false;

    const render = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: zoom });
        const context = canvas.getContext('2d');

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        context.clearRect(0, 0, viewport.width, viewport.height);

        const task = page.render({
          canvasContext: context,
          viewport,
        });
        renderTaskRef.current = task;
        await task.promise;
        renderTaskRef.current = null;
      } catch (err) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error(`Error renderizando página ${pageNum}:`, err);
        }
      }
    };

    render();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pageNum, zoom, isVisible]);

  const estimatedWidth = Math.floor((baseSize?.width || 595) * zoom);
  const estimatedHeight = Math.floor((baseSize?.height || 842) * zoom);

  return (
    <div
      ref={wrapperRef}
      id={`pdf-page-${pageNum}`}
      className={styles.pageWrapper}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        width: `${estimatedWidth}px`,
        minHeight: `${estimatedHeight}px`,
      }}
    >
      {isVisible ? (
        <canvas ref={canvasRef} className={styles.pdfCanvas} />
      ) : (
        <div
          className={styles.pagePlaceholder}
          style={{ width: `${estimatedWidth}px`, height: `${estimatedHeight}px` }}
        >
          Página {pageNum}
        </div>
      )}
      <div className={styles.pageNumber}>{pageNum}</div>
    </div>
  );
}

VirtualPdfPage.propTypes = {
  pdfDoc: PropTypes.object.isRequired,
  pageNum: PropTypes.number.isRequired,
  zoom: PropTypes.number.isRequired,
  baseSize: PropTypes.shape({
    width: PropTypes.number,
    height: PropTypes.number,
  }),
  onPageVisible: PropTypes.func,
};

function CustomViewer({
  file,
  data,
  blobUrl,
  externalLoading = false,
  downloadProgress = 0,
  externalError = null,
  onClose,
}) {
  const payload = data !== undefined ? data : blobUrl;
  const scrollRef = useRef(null);

  const meta = useMemo(() => getMaterialFormatMeta(file || {}), [file]);
  const isPDF = meta.category === 'pdf';
  const isImage = meta.category === 'image';
  const isSpreadsheet = meta.category === 'spreadsheet';
  const isText = meta.category === 'text';
  const isWord = meta.category === 'word';
  const isPresentation = meta.category === 'presentation';
  const isArchive = meta.category === 'archive';
  const isVideoEmbed = meta.isExternal && Boolean(meta.embedUrl);

  const [pdfDoc, setPdfDoc] = useState(null);
  const [pages, setPages] = useState([]);
  const [basePageSize, setBasePageSize] = useState({ width: 595, height: 842 });
  const [pageInput, setPageInput] = useState('1');

  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [internalLoading, setInternalLoading] = useState(false);
  const [parseError, setParseError] = useState(null);

  // Estados por tipo de formato
  const [sheets, setSheets] = useState([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [textContent, setTextContent] = useState('');
  const [docxBlocks, setDocxBlocks] = useState([]);
  const [pptxSlides, setPptxSlides] = useState([]);
  const [zipFiles, setZipFiles] = useState([]);

  // Bloquear scroll del body, atajos de guardado (Ctrl+S) y cerrar con Escape
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        return;
      }
      if (e.key === 'Escape') {
        onClose?.();
      } else if ((e.key === '+' || e.key === '=') && (isPDF || isImage)) {
        setZoom((z) => Math.min(Number((z + 0.2).toFixed(2)), 3));
      } else if (e.key === '-' && (isPDF || isImage)) {
        setZoom((z) => Math.max(Number((z - 0.2).toFixed(2)), 0.4));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, isPDF, isImage]);

  const fitPdfToWidth = useCallback(
    (pageWidth = basePageSize.width) => {
      const containerWidth = scrollRef.current?.clientWidth || window.innerWidth;
      const available = Math.max(containerWidth - 48, 280);
      const fitted = Math.min(Math.max(available / pageWidth, 0.45), 1.45);
      setZoom(Number(fitted.toFixed(2)));
    },
    [basePageSize.width]
  );

  // Cargar PDF
  useEffect(() => {
    if (!isPDF || !payload || externalLoading) return undefined;

    let destroyed = false;
    let loadingTask = null;

    const loadPDF = async () => {
      try {
        setInternalLoading(true);
        setParseError(null);
        loadingTask = pdfjsLib.getDocument({
          data: payload.slice(0),
        });
        const pdf = await loadingTask.promise;
        if (destroyed) return;

        const firstPage = await pdf.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        setBasePageSize({ width: vp.width, height: vp.height });
        setPdfDoc(pdf);
        setPages(Array.from({ length: pdf.numPages }, (_, i) => i + 1));
        setPageInput('1');
        fitPdfToWidth(vp.width);
      } catch (err) {
        console.error('Error cargando PDF:', err);
        if (!destroyed) setParseError('No fue posible interpretar el documento PDF.');
      } finally {
        if (!destroyed) setInternalLoading(false);
      }
    };

    loadPDF();

    return () => {
      destroyed = true;
      if (loadingTask) loadingTask.destroy();
    };
  }, [payload, isPDF, externalLoading, fitPdfToWidth]);

  // Cargar Excel / CSV
  useEffect(() => {
    if (!isSpreadsheet || !payload || externalLoading) return;
    try {
      setInternalLoading(true);
      setParseError(null);
      const workbook = XLSX.read(payload, { type: 'array' });
      const parsedSheets = workbook.SheetNames.map((sheetName) => {
        const ws = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        return {
          name: sheetName,
          rows: rows.slice(0, 300),
          totalRows: rows.length,
        };
      });
      setSheets(parsedSheets);
      setActiveSheetIdx(0);
    } catch (err) {
      setParseError('No se pudo previsualizar la hoja de cálculo.');
    } finally {
      setInternalLoading(false);
    }
  }, [isSpreadsheet, payload, externalLoading]);

  // Cargar Texto / Markdown
  useEffect(() => {
    if (!isText || !payload || externalLoading) return;
    try {
      setInternalLoading(true);
      setParseError(null);
      const decoder = new TextDecoder('utf-8');
      setTextContent(decoder.decode(payload));
    } catch (err) {
      setParseError('No se pudo decodificar el archivo de texto.');
    } finally {
      setInternalLoading(false);
    }
  }, [isText, payload, externalLoading]);

  // Cargar Word (.docx / .doc)
  useEffect(() => {
    if (!isWord || !payload || externalLoading) return;
    let cancelled = false;

    const loadWord = async () => {
      setInternalLoading(true);
      setParseError(null);
      try {
        if (meta.ext === 'doc') {
          throw new Error(
            'Los documentos .DOC antiguos (Word 97-2003) requieren guardarse como .DOCX o .PDF para previsualizarse en línea.'
          );
        }
        const paragraphs = await parseDocxContent(payload);
        if (!cancelled) setDocxBlocks(paragraphs);
      } catch (err) {
        if (!cancelled) {
          setParseError(err.message || 'No se pudo previsualizar el documento Word.');
        }
      } finally {
        if (!cancelled) setInternalLoading(false);
      }
    };

    loadWord();
    return () => {
      cancelled = true;
    };
  }, [isWord, meta.ext, payload, externalLoading]);

  // Cargar PowerPoint (.pptx / .ppt)
  useEffect(() => {
    if (!isPresentation || !payload || externalLoading) return;
    let cancelled = false;

    const loadSlides = async () => {
      setInternalLoading(true);
      setParseError(null);
      try {
        if (meta.ext === 'ppt') {
          throw new Error(
            'Las presentaciones .PPT antiguas (97-2003) requieren guardarse como .PPTX o .PDF para previsualizarse en línea.'
          );
        }
        const slides = await parsePptxSlides(payload);
        if (!cancelled) setPptxSlides(slides);
      } catch (err) {
        if (!cancelled) {
          setParseError(err.message || 'No se pudo previsualizar la presentación.');
        }
      } finally {
        if (!cancelled) setInternalLoading(false);
      }
    };

    loadSlides();
    return () => {
      cancelled = true;
    };
  }, [isPresentation, meta.ext, payload, externalLoading]);

  // Cargar contenido de paquete ZIP
  useEffect(() => {
    if (!isArchive || !payload || externalLoading) return;
    try {
      setInternalLoading(true);
      setParseError(null);
      const entries = listZipEntries(payload).filter((e) => !e.isDirectory);
      setZipFiles(entries);
    } catch (err) {
      setParseError('No se pudo inspeccionar el contenido del archivo comprimido.');
    } finally {
      setInternalLoading(false);
    }
  }, [isArchive, payload, externalLoading]);

  const jumpToPage = (targetPage) => {
    if (!pdfDoc) return;
    const clamped = Math.min(Math.max(1, targetPage), pdfDoc.numPages);
    setPageInput(String(clamped));
    const pageEl = document.getElementById(`pdf-page-${clamped}`);
    if (pageEl) {
      pageEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handlePageVisible = useCallback((num) => {
    setPageInput(String(num));
  }, []);

  const sizeLabel = formatFileSize(file?.size);
  const isBusy = externalLoading || internalLoading;
  const activeError = externalError || parseError;
  const currentSheet = sheets[activeSheetIdx];

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={`Visor de ${file?.name || 'material'}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      <header className={styles.header}>
        <div className={styles.fileInfo}>
          <span
            className={styles.formatPill}
            style={{ color: meta.color, backgroundColor: meta.softBg }}
          >
            {meta.badge}
          </span>
          <div className={styles.titleBlock}>
            <span className={styles.fileName} title={file?.name}>
              {file?.name}
            </span>
            {sizeLabel && <span className={styles.fileSub}>{sizeLabel} · Solo lectura</span>}
          </div>
        </div>

        <div className={styles.controls}>
          {isPDF && pdfDoc && (
            <form
              className={styles.pageNav}
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseInt(pageInput, 10);
                if (!Number.isNaN(parsed)) jumpToPage(parsed);
              }}
            >
              <input
                type="number"
                min={1}
                max={pdfDoc.numPages}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => {
                  const parsed = parseInt(pageInput, 10);
                  if (!Number.isNaN(parsed)) jumpToPage(parsed);
                }}
                className={styles.pageInput}
                aria-label="Número de página"
              />
              <span className={styles.pageTotal}>/ {pdfDoc.numPages}</span>
            </form>
          )}

          {(isPDF || isImage) && (
            <div className={styles.zoomGroup}>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(Number((z - 0.2).toFixed(2)), 0.4))}
                title="Reducir zoom (-)"
                aria-label="Reducir zoom"
              >
                <Minus size={15} />
              </button>
              <span className={styles.zoomText}>{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(Number((z + 0.2).toFixed(2)), 3))}
                title="Aumentar zoom (+)"
                aria-label="Aumentar zoom"
              >
                <Plus size={15} />
              </button>
              {isPDF && (
                <button
                  type="button"
                  onClick={() => fitPdfToWidth()}
                  title="Ajustar al ancho"
                  aria-label="Ajustar al ancho"
                >
                  <Maximize2 size={14} />
                </button>
              )}
              {isImage && (
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  title="Rotar 90°"
                  aria-label="Rotar imagen 90 grados"
                >
                  <RotateCw size={14} />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            title="Cerrar visor (Esc)"
            aria-label="Cerrar visor"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      <div ref={scrollRef} className={styles.viewerScroll}>
        {isBusy && (
          <div className={styles.loaderContainer}>
            <div className={styles.spinner} />
            <p>
              {externalLoading && downloadProgress > 0
                ? `Cargando vista previa (${downloadProgress}%)...`
                : 'Preparando vista previa...'}
            </p>
            {externalLoading && downloadProgress > 0 && (
              <div className={styles.downloadTrack}>
                <div
                  className={styles.downloadFill}
                  style={{ width: `${downloadProgress}%` }}
                />
              </div>
            )}
          </div>
        )}

        {!isBusy && activeError && (
          <div className={styles.errorBox}>
            <p>{activeError}</p>
          </div>
        )}

        {!isBusy && !activeError && isPDF && pdfDoc && (
          <div className={styles.pdfStack}>
            {pages.map((pageNum) => (
              <VirtualPdfPage
                key={pageNum}
                pdfDoc={pdfDoc}
                pageNum={pageNum}
                zoom={zoom}
                baseSize={basePageSize}
                onPageVisible={handlePageVisible}
              />
            ))}
          </div>
        )}

        {!isBusy && !activeError && isImage && payload && (
          <div className={styles.imageContainer}>
            <img
              src={payload}
              alt={file?.name}
              className={styles.image}
              draggable={false}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                width: `${Math.round(zoom * 100)}%`,
                maxWidth: zoom <= 1 ? '100%' : 'none',
                transform: `rotate(${rotation}deg)`,
              }}
            />
          </div>
        )}

        {/* Visor estilo Google Docs para Word (.docx) */}
        {!isBusy && !activeError && isWord && (
          <div className={styles.wordDocumentPaper}>
            {docxBlocks.length > 0 ? (
              docxBlocks.map((block, idx) =>
                block.type === 'heading' ? (
                  <h3 key={idx} className={styles.wordHeading}>
                    {block.text}
                  </h3>
                ) : (
                  <p key={idx} className={styles.wordParagraph}>
                    {block.text}
                  </p>
                )
              )
            ) : (
              <p className={styles.wordEmpty}>
                Este documento no contiene texto extraíble (puede contener únicamente imágenes
                incrustadas).
              </p>
            )}
          </div>
        )}

        {/* Visor estilo Google Slides para PowerPoint (.pptx) */}
        {!isBusy && !activeError && isPresentation && (
          <div className={styles.slidesStack}>
            {pptxSlides.map((slide) => (
              <section key={slide.slideNumber} className={styles.slideCard}>
                <div className={styles.slideBadgeNum}>
                  Diapositiva {slide.slideNumber} / {pptxSlides.length}
                </div>
                <h3 className={styles.slideMainTitle}>{slide.title}</h3>
                {slide.bullets.length > 0 ? (
                  <ul className={styles.slideBulletList}>
                    {slide.bullets.map((line, bIdx) => (
                      <li key={bIdx}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.slideEmptyNote}>
                    (Diapositiva visual / sin viñetas adicionales)
                  </p>
                )}
              </section>
            ))}
          </div>
        )}

        {/* Visor estilo Google Drive para contenido de archivos ZIP */}
        {!isBusy && !activeError && isArchive && (
          <div className={styles.zipInspectorCard}>
            <h3 className={styles.zipInspectorTitle}>
              Contenido del paquete ({zipFiles.length} archivos)
            </h3>
            <ul className={styles.zipFileList}>
              {zipFiles.map((entry) => (
                <li key={entry.name} className={styles.zipFileItem}>
                  <span>{entry.name}</span>
                  <small>{formatFileSize(entry.uncompressedSize) || '0 B'}</small>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!isBusy && !activeError && isSpreadsheet && currentSheet && (
          <div className={styles.sheetContainer}>
            {sheets.length > 1 && (
              <div className={styles.sheetTabs}>
                {sheets.map((s, idx) => (
                  <button
                    key={s.name}
                    type="button"
                    className={`${styles.sheetTab} ${
                      idx === activeSheetIdx ? styles.sheetTabActive : ''
                    }`}
                    onClick={() => setActiveSheetIdx(idx)}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.tableScroll}>
              <table className={styles.sheetTable}>
                <tbody>
                  {currentSheet.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      <td className={styles.rowNumber}>{rIdx + 1}</td>
                      {row.map((cell, cIdx) =>
                        rIdx === 0 ? (
                          <th key={cIdx}>{String(cell ?? '')}</th>
                        ) : (
                          <td key={cIdx}>{String(cell ?? '')}</td>
                        )
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {currentSheet.totalRows > 300 && (
              <div className={styles.sheetFooterNote}>
                Mostrando las primeras 300 de {currentSheet.totalRows} filas en modo de solo
                lectura.
              </div>
            )}
          </div>
        )}

        {!isBusy && !activeError && isText && (
          <div className={styles.textViewerCard}>
            <pre className={styles.textPre}>{textContent}</pre>
          </div>
        )}

        {!isBusy && !activeError && isVideoEmbed && payload && (
          <div className={styles.videoContainer}>
            <iframe
              src={payload}
              title={file?.name || 'Video educativo'}
              className={styles.videoIframe}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        )}
      </div>
    </div>
  );
}

CustomViewer.propTypes = {
  file: PropTypes.object,
  data: PropTypes.any,
  blobUrl: PropTypes.any,
  externalLoading: PropTypes.bool,
  downloadProgress: PropTypes.number,
  externalError: PropTypes.string,
  onClose: PropTypes.func.isRequired,
};

export default CustomViewer;
