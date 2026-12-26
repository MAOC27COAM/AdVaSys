import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import PropTypes from 'prop-types';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Edit3,
  ExternalLink,
  FileText,
  FolderOpen,
  Layers,
  List,
  LayoutGrid,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { courseService } from '../../../services/courseService';
import FileIcon from './FileIcon';
import MaterialPreviewThumb from './MaterialPreviewThumb';
import FileUploadZone from './FileUploadZone';
import ConfirmDialog from '../ConfirmDialog';
import Toast from '../Toast';
import { MODALITY_LABELS, getAllowedModalities } from '../modalities';
import {
  RESOURCE_CATEGORIES,
  getMaterialFormatMeta,
  formatFileSize,
  formatShortDate,
  extractUnitGroup,
} from './materialUtils';
import styles from './CourseDetail.module.css';

const CustomViewer = React.lazy(() => import('./CustomViewer'));

function CourseDetail({ courseId, initialCourse, onBack, userRole }) {
  const [course, setCourse] = useState(initialCourse || null);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showUpload, setShowUpload] = useState(false);

  // Filtros y organización académica
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [groupByUnit, setGroupByUnit] = useState(true);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'

  // Visor multimodal sin opción de descarga
  const [viewerState, setViewerState] = useState({
    open: false,
    file: null,
    data: null,
    loading: false,
    progress: 0,
    error: null,
  });
  const viewerAbortRef = useRef(null);

  // Acciones administrativas sobre materiales
  const [deletingFileId, setDeletingFileId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [editingFile, setEditingFile] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', resource: '', description: '' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [toast, setToast] = useState(null);

  const isPrivilegedUser = ['admin', 'matriculador', 'kami', 'teacher'].includes(userRole);

  const fetchDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const courseData = await courseService.getCourseById(courseId);
      setCourse(courseData);
      if (Array.isArray(courseData?.materials)) {
        setFiles(courseData.materials);
      } else {
        const filesData = await courseService.getCourseMaterials(courseId);
        const finalFiles = Array.isArray(filesData)
          ? filesData
          : filesData.materials || filesData.data || [];
        setFiles(finalFiles);
      }
    } catch (err) {
      const backendMsg = err?.response?.data?.error || err?.response?.data?.message;
      setError(backendMsg || err.message || 'Error al cargar el curso.');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  const closePreview = useCallback(() => {
    if (viewerAbortRef.current) {
      viewerAbortRef.current.abort();
      viewerAbortRef.current = null;
    }
    setViewerState((prev) => {
      if (typeof prev.data === 'string' && prev.data.startsWith('blob:')) {
        URL.revokeObjectURL(prev.data);
      }
      return {
        open: false,
        file: null,
        data: null,
        loading: false,
        progress: 0,
        error: null,
      };
    });
  }, []);

  const handleOpenMaterial = async (file) => {
    const id = file?.id || file?._id;
    if (deletingFileId === id) return;

    const meta = getMaterialFormatMeta(file);

    // Enlace externo sin video embebido -> abrir en pestaña segura
    if (meta.isExternal && !meta.embedUrl) {
      window.open(file.path, '_blank', 'noopener,noreferrer');
      return;
    }

    // Video embebido (YouTube)
    if (meta.isExternal && meta.embedUrl) {
      setViewerState({
        open: true,
        file,
        data: meta.embedUrl,
        loading: false,
        progress: 100,
        error: null,
      });
      return;
    }

    if (viewerAbortRef.current) {
      viewerAbortRef.current.abort();
    }
    const controller = new AbortController();
    viewerAbortRef.current = controller;

    setViewerState({
      open: true,
      file,
      data: null,
      loading: true,
      progress: 0,
      error: null,
    });

    try {
      const binaryData = await courseService.getMaterialBinary(id, {
        signal: controller.signal,
        onProgress: (percent) => {
          setViewerState((prev) => ({ ...prev, progress: percent }));
        },
      });

      if (meta.category === 'pdf') {
        const header = new Uint8Array(binaryData.slice(0, 4));
        const isPDF =
          header[0] === 37 && header[1] === 80 && header[2] === 68 && header[3] === 70;
        if (!isPDF) throw new Error('El archivo no tiene una estructura PDF válida.');
        setViewerState((prev) => ({
          ...prev,
          data: binaryData,
          loading: false,
          progress: 100,
        }));
      } else if (meta.category === 'image') {
        const blob = new Blob([binaryData], { type: file.mimeType || 'image/png' });
        const objectUrl = URL.createObjectURL(blob);
        setViewerState((prev) => ({
          ...prev,
          data: objectUrl,
          loading: false,
          progress: 100,
        }));
      } else {
        // Word (.docx/.doc), PowerPoint (.pptx/.ppt), Excel/CSV, TXT/MD, ZIP
        setViewerState((prev) => ({
          ...prev,
          data: binaryData,
          loading: false,
          progress: 100,
        }));
      }
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        return;
      }
      const backendMsg = err?.response?.data?.error;
      setViewerState((prev) => ({
        ...prev,
        loading: false,
        error: backendMsg || err.message || 'No se pudo cargar el material.',
      }));
    } finally {
      viewerAbortRef.current = null;
    }
  };

  const handleUploadSuccess = () => {
    setShowUpload(false);
    fetchDetails();
    setToast({ type: 'success', message: 'Recurso registrado correctamente.' });
  };

  const openEditModal = (e, file) => {
    e.stopPropagation();
    setEditingFile(file);
    setEditForm({
      name: file.name || '',
      resource: file.resource || '',
      description: file.description || '',
    });
  };

  const handleDeleteClick = (e, file) => {
    e.stopPropagation();
    setConfirmDelete(file);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingFile || savingEdit) return;
    const fileId = editingFile.id || editingFile._id;
    try {
      setSavingEdit(true);
      await courseService.updateMaterialMetadata(fileId, {
        name: editForm.name.trim(),
        resource: editForm.resource.trim(),
        description: editForm.description.trim(),
      });
      setEditingFile(null);
      await fetchDetails();
      setToast({ type: 'success', message: 'Información del material actualizada.' });
    } catch (err) {
      setToast({
        type: 'error',
        message: err?.response?.data?.error || 'No se pudo actualizar el material.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const fileId = confirmDelete.id || confirmDelete._id;
    try {
      setDeletingFileId(fileId);
      setError(null);
      await courseService.deleteMaterial(fileId);
      if ((viewerState.file?.id || viewerState.file?._id) === fileId) {
        closePreview();
      }
      setFiles((prev) => prev.filter((item) => (item.id || item._id) !== fileId));
      setToast({ type: 'success', message: 'Material eliminado correctamente.' });
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo eliminar el material.');
    } finally {
      setDeletingFileId(null);
      setConfirmDelete(null);
    }
  };

  const availableCategories = useMemo(() => {
    const set = new Set();
    files.forEach((f) => {
      if (f.resource) set.add(f.resource);
    });
    return Array.from(set);
  }, [files]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((file) => {
      const matchesSearch =
        !q ||
        (file.name || '').toLowerCase().includes(q) ||
        (file.description || '').toLowerCase().includes(q) ||
        (file.resource || '').toLowerCase().includes(q);
      const matchesCategory = !categoryFilter || file.resource === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [files, searchQuery, categoryFilter]);

  const groupedSections = useMemo(() => {
    if (!groupByUnit) {
      return [
        {
          key: 'all',
          title: 'Todos los materiales',
          order: 0,
          items: filteredFiles,
        },
      ];
    }

    const map = new Map();
    filteredFiles.forEach((file) => {
      const unit = extractUnitGroup(file);
      if (!map.has(unit.key)) {
        map.set(unit.key, { ...unit, items: [] });
      }
      map.get(unit.key).items.push(file);
    });

    return Array.from(map.values()).sort((a, b) => a.order - b.order);
  }, [filteredFiles, groupByUnit]);

  const assignedTeachers = useMemo(() => {
    if (!Array.isArray(course?.classSessions)) return [];
    const map = new Map();
    course.classSessions.forEach((s) => {
      if (s.teacher) {
        map.set(s.teacher.id, `${s.teacher.firstName} ${s.teacher.lastName}`.trim());
      }
    });
    return Array.from(map.values());
  }, [course]);

  const totalBytes = useMemo(
    () => files.reduce((acc, f) => acc + (Number(f.size) || 0), 0),
    [files]
  );

  if (loading && !course) {
    return (
      <div className={styles.detailContainer}>
        <div className={styles.topActions}>
          <button onClick={onBack} className={styles.backButton} type="button">
            <ArrowLeft size={15} /> Volver a Cursos
          </button>
        </div>
        <div className={styles.skeletonHero} />
        <div className={styles.skeletonGrid}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div key={n} className={styles.skeletonCard} />
          ))}
        </div>
      </div>
    );
  }

  if (error && !course) {
    return (
      <div className={styles.detailContainer}>
        <div className={styles.topActions}>
          <button onClick={onBack} className={styles.backButton} type="button">
            <ArrowLeft size={15} /> Volver a Cursos
          </button>
        </div>
        <div className={styles.errorFull}>{error}</div>
      </div>
    );
  }

  if (!course) {
    return <div className={styles.errorFull}>No se encontró el curso solicitado.</div>;
  }

  const modalities = getAllowedModalities(course);

  const renderDriveGridCard = (file) => {
    const id = file.id || file._id;
    const meta = getMaterialFormatMeta(file);
    const sizeText = formatFileSize(file.size);
    const dateText = formatShortDate(file.uploadedAt);
    const isDeleting = deletingFileId === id;

    return (
      <article
        key={id}
        className={styles.driveCard}
        onClick={() => handleOpenMaterial(file)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenMaterial(file);
          }
        }}
        aria-label={`Abrir ${file.name}`}
      >
        {/* Cabecera estilo Google Drive: ícono de formato + título + acciones discretas */}
        <div className={styles.driveCardHeader}>
          <div className={styles.driveTypeIcon}>
            <FileIcon file={file} size={16} />
          </div>

          <span className={styles.driveCardTitle} title={file.name}>
            {file.name}
          </span>

          {meta.isExternal && !meta.embedUrl && (
            <ExternalLink size={14} className={styles.externalHintIcon} />
          )}

          {isPrivilegedUser && (
            <div className={styles.driveAdminActions}>
              <button
                type="button"
                className={styles.driveSmallAction}
                onClick={(e) => openEditModal(e, file)}
                title="Editar información"
                aria-label={`Editar ${file.name}`}
              >
                <Edit3 size={13} />
              </button>
              <button
                type="button"
                className={`${styles.driveSmallAction} ${styles.driveDeleteAction}`}
                onClick={(e) => handleDeleteClick(e, file)}
                disabled={isDeleting}
                title="Eliminar material"
                aria-label={`Eliminar ${file.name}`}
              >
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </div>

        {/* Lienzo central de pre-visualización tipo Google Drive */}
        <div className={styles.drivePreviewStage}>
          <MaterialPreviewThumb file={file} />
        </div>

        {/* Pie compacto informativo */}
        <div className={styles.driveCardFooter}>
          <div className={styles.driveFooterTop}>
            <span
              className={styles.formatBadge}
              style={{
                color: meta.color,
                backgroundColor: meta.softBg,
              }}
            >
              {meta.badge}
            </span>
            {file.resource && (
              <span className={styles.categoryTag} title={file.resource}>
                {file.resource}
              </span>
            )}
          </div>

          <div className={styles.driveFooterMeta}>
            {file.description ? (
              <span className={styles.driveDescText} title={file.description}>
                {file.description}
              </span>
            ) : (
              <span className={styles.driveDescMuted}>
                {dateText || 'Material de estudio'}
              </span>
            )}
            {sizeText && <span className={styles.monoMeta}>{sizeText}</span>}
          </div>
        </div>
      </article>
    );
  };

  const renderListRow = (file) => {
    const id = file.id || file._id;
    const meta = getMaterialFormatMeta(file);
    const sizeText = formatFileSize(file.size);
    const dateText = formatShortDate(file.uploadedAt);
    const isDeleting = deletingFileId === id;

    return (
      <article
        key={id}
        className={styles.listRow}
        onClick={() => handleOpenMaterial(file)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenMaterial(file);
          }
        }}
        aria-label={`Abrir ${file.name}`}
      >
        <div className={styles.listIconWrap}>
          <FileIcon file={file} size={19} />
        </div>

        <div className={styles.listMainInfo}>
          <span className={styles.listTitle} title={file.name}>
            {file.name}
          </span>
          {file.description && (
            <span className={styles.listSub}>{file.description}</span>
          )}
        </div>

        <div className={styles.listMetaGroup}>
          {file.resource && <span className={styles.categoryTag}>{file.resource}</span>}
          <span
            className={styles.formatBadge}
            style={{ color: meta.color, backgroundColor: meta.softBg }}
          >
            {meta.badge}
          </span>
          {sizeText && <span className={styles.monoMeta}>{sizeText}</span>}
          {dateText && (
            <span className={styles.metaChip}>
              <Calendar size={12} /> {dateText}
            </span>
          )}
        </div>

        {isPrivilegedUser && (
          <div className={styles.listActions}>
            <button
              type="button"
              className={styles.driveSmallAction}
              onClick={(e) => openEditModal(e, file)}
              title="Editar información"
              aria-label={`Editar ${file.name}`}
            >
              <Edit3 size={14} />
            </button>
            <button
              type="button"
              className={`${styles.driveSmallAction} ${styles.driveDeleteAction}`}
              onClick={(e) => handleDeleteClick(e, file)}
              disabled={isDeleting}
              title="Eliminar material"
              aria-label={`Eliminar ${file.name}`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className={styles.detailContainer}>
      <nav className={styles.breadcrumbBar} aria-label="Ruta de navegación">
        <button onClick={onBack} className={styles.backButton} type="button">
          <ArrowLeft size={15} />
          Cursos
        </button>
        <span className={styles.breadcrumbSep}>/</span>
        <span className={styles.breadcrumbCurrent}>{course.title}</span>
      </nav>

      <div className={styles.scrollableContent}>
        <header className={styles.courseHero}>
          {course.imageUrl && (
            <img
              src={course.imageUrl}
              alt={`Portada de ${course.title}`}
              className={styles.heroBg}
            />
          )}
          <div className={styles.heroOverlay}>
            <div className={styles.badgeRow}>
              {course.code && <span className={styles.codeBadge}>{course.code}</span>}
              {modalities.map((modality) => (
                <span key={modality} className={styles.badge}>
                  {MODALITY_LABELS[modality] || modality}
                </span>
              ))}
            </div>

            <h1 className={styles.heroTitle}>{course.title}</h1>
            {course.description && (
              <p className={styles.heroDescription}>{course.description}</p>
            )}

            <div className={styles.heroStats}>
              <span className={styles.heroStatItem}>
                <FileText size={14} />
                {files.length} {files.length === 1 ? 'recurso' : 'recursos'}
              </span>
              {totalBytes > 0 && (
                <span className={styles.heroStatItem}>
                  <FolderOpen size={14} />
                  {formatFileSize(totalBytes)} en total
                </span>
              )}
              {assignedTeachers.length > 0 && (
                <span className={styles.heroStatItem}>
                  <BookOpen size={14} />
                  Docente: {assignedTeachers.join(', ')}
                </span>
              )}
            </div>
          </div>
        </header>

        <main className={styles.contentSection}>
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle}>Materiales de Clase</h2>
              <p className={styles.sectionSubtitle}>
                Haz clic sobre cualquier tarjeta para abrir el material · {filteredFiles.length} de{' '}
                {files.length} recursos
              </p>
            </div>

            <div className={styles.headerControls}>
              <div className={styles.viewToggles}>
                <button
                  type="button"
                  className={`${styles.toggleBtn} ${groupByUnit ? styles.toggleBtnActive : ''}`}
                  onClick={() => setGroupByUnit((v) => !v)}
                  title="Agrupar por Semana / Unidad"
                >
                  <Layers size={15} />
                  <span>Por Semanas</span>
                </button>
                <button
                  type="button"
                  className={`${styles.toggleBtn} ${viewMode === 'grid' ? styles.toggleBtnActive : ''}`}
                  onClick={() => setViewMode('grid')}
                  aria-label="Vista en cuadrícula"
                  title="Vista en cuadrícula"
                >
                  <LayoutGrid size={15} />
                </button>
                <button
                  type="button"
                  className={`${styles.toggleBtn} ${viewMode === 'list' ? styles.toggleBtnActive : ''}`}
                  onClick={() => setViewMode('list')}
                  aria-label="Vista compacta en lista"
                  title="Vista en lista"
                >
                  <List size={15} />
                </button>
              </div>

              {isPrivilegedUser && (
                <button
                  className={styles.uploadBtn}
                  type="button"
                  onClick={() => setShowUpload((v) => !v)}
                >
                  {showUpload ? (
                    <>
                      <X size={15} /> Cerrar Panel
                    </>
                  ) : (
                    <>
                      <Plus size={15} /> Subir Recurso
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {showUpload && (
            <div className={styles.uploadWrapper}>
              <FileUploadZone
                courseId={courseId}
                onUploadSuccess={handleUploadSuccess}
                onCancel={() => setShowUpload(false)}
              />
            </div>
          )}

          {files.length > 0 && (
            <div className={styles.toolbar}>
              <div className={styles.searchBox}>
                <Search size={15} className={styles.searchIcon} />
                <input
                  type="search"
                  placeholder="Buscar por nombre, semana o tema..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={styles.searchInput}
                  aria-label="Buscar materiales en el curso"
                />
              </div>

              {availableCategories.length > 0 && (
                <div className={styles.categoryPills}>
                  <button
                    type="button"
                    className={`${styles.catPill} ${!categoryFilter ? styles.catPillActive : ''}`}
                    onClick={() => setCategoryFilter('')}
                  >
                    Todos
                  </button>
                  {availableCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`${styles.catPill} ${
                        categoryFilter === cat ? styles.catPillActive : ''
                      }`}
                      onClick={() =>
                        setCategoryFilter((curr) => (curr === cat ? '' : cat))
                      }
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && <div className={styles.inlineError}>{error}</div>}

          {loading ? (
            <div className={styles.skeletonGrid}>
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className={styles.skeletonCard} />
              ))}
            </div>
          ) : filteredFiles.length > 0 ? (
            <div className={styles.sectionsStack}>
              {groupedSections.map((section) => (
                <section key={section.key} className={styles.unitSection}>
                  {groupByUnit && (
                    <div className={styles.unitHeader}>
                      <h3 className={styles.unitTitle}>{section.title}</h3>
                      <span className={styles.unitCount}>
                        {section.items.length}{' '}
                        {section.items.length === 1 ? 'material' : 'materiales'}
                      </span>
                    </div>
                  )}
                  <div
                    className={
                      viewMode === 'list' ? styles.fileList : styles.fileGrid
                    }
                  >
                    {viewMode === 'list'
                      ? section.items.map(renderListRow)
                      : section.items.map(renderDriveGridCard)}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className={styles.emptyFiles}>
              <FolderOpen size={34} strokeWidth={1.4} />
              <p>
                {files.length > 0
                  ? 'No se encontraron materiales con los filtros aplicados.'
                  : 'Aún no hay recursos publicados en este curso.'}
              </p>
            </div>
          )}
        </main>
      </div>

      {viewerState.open && (
        <Suspense
          fallback={
            <div className={styles.viewerFallback}>Cargando visor académico...</div>
          }
        >
          <CustomViewer
            file={viewerState.file}
            data={viewerState.data}
            externalLoading={viewerState.loading}
            downloadProgress={viewerState.progress}
            externalError={viewerState.error}
            onClose={closePreview}
          />
        </Suspense>
      )}

      {editingFile && (
        <div
          className={styles.editModalOverlay}
          onClick={() => setEditingFile(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className={styles.editModalCard}
            onClick={(e) => e.stopPropagation()}
          >
            <header className={styles.editModalHeader}>
              <h3>Editar información del recurso</h3>
              <button
                type="button"
                className={styles.closeModalBtn}
                onClick={() => setEditingFile(null)}
                aria-label="Cerrar"
              >
                <X size={16} />
              </button>
            </header>
            <form onSubmit={handleSaveEdit} className={styles.editForm}>
              <label className={styles.editField}>
                <span>Nombre visible</span>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                />
              </label>

              <label className={styles.editField}>
                <span>Categoría académica</span>
                <select
                  value={editForm.resource}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, resource: e.target.value }))
                  }
                >
                  <option value="">Sin categoría</option>
                  {RESOURCE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.editField}>
                <span>Semana / Unidad y descripción</span>
                <input
                  type="text"
                  placeholder="Ej: Semana 2 - Ecuaciones Cuadráticas"
                  value={editForm.description}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                />
              </label>

              <div className={styles.editModalActions}>
                <button
                  type="button"
                  className={styles.cancelEditBtn}
                  onClick={() => setEditingFile(null)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={styles.saveEditBtn}
                  disabled={savingEdit}
                >
                  {savingEdit ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDelete}
        title="Eliminar material"
        message={`¿Seguro que quieres eliminar "${confirmDelete?.name}"?`}
        confirmLabel="Eliminar"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />

      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />
    </div>
  );
}

CourseDetail.propTypes = {
  courseId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  initialCourse: PropTypes.object,
  onBack: PropTypes.func.isRequired,
  userRole: PropTypes.string,
};

export default CourseDetail;
