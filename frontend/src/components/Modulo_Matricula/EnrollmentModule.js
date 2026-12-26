import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { FileSpreadsheet, UserPlus, AlertCircle } from 'lucide-react';
import { studentService } from '../../services/studentService';
import { cycleService } from '../../services/cycleService';
import { isCycleOperable } from '../../utils/cycleUtils';
import StudentTable from './StudentTable';
import StudentSearchBar from './StudentSearchBar';
import EnrollmentForm from './EnrollmentForm';
import CycleManager from './CycleManager';
import StudentCardModal from './StudentCardModal';
import BulkEnrollmentModal from './BulkEnrollmentModal';
import styles from './EnrollmentModule.module.css';

function EnrollmentModule() {
  const { userRole, activeCycleId, setActiveCycleId, refreshCycles } = useOutletContext();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showEnrollmentForm, setShowEnrollmentForm] = useState(false);
  const [showBulkEnrollmentModal, setShowBulkEnrollmentModal] = useState(false);
  const [studentToEdit, setStudentToEdit] = useState(null);
  const [studentToView, setStudentToView] = useState(null);
  const [cycleClosed, setCycleClosed] = useState(false);

  const isMatriculadorOrAdmin =
    userRole === 'admin' || userRole === 'matriculador' || userRole === 'kami';

  const fetchStudents = useCallback(
    async (query = '', cycleId) => {
      if (!cycleId || !isMatriculadorOrAdmin) {
        setStudents([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const filters = { cycleId, q: query, roleName: 'students' };
        const response = await studentService.getstudentMatriculados(filters);
        setStudents(response);
      } catch (err) {
        setError(err.response?.data?.error || 'Error al cargar la lista de estudiantes.');
      } finally {
        setLoading(false);
      }
    },
    [isMatriculadorOrAdmin]
  );

  useEffect(() => {
    fetchStudents(searchTerm, activeCycleId);
  }, [activeCycleId, searchTerm, fetchStudents]);

  useEffect(() => {
    const loadCycle = async () => {
      if (!activeCycleId) {
        setCycleClosed(false);
        return;
      }

      try {
        const cycle = await cycleService.getCycleById(activeCycleId);
        setCycleClosed(!isCycleOperable(cycle));
      } catch (err) {
        setCycleClosed(false);
      }
    };

    loadCycle();
  }, [activeCycleId]);

  const handleSearch = (query) => setSearchTerm(query);

  const handleEdit = (student) => {
    if (cycleClosed) {
      setError('El ciclo seleccionado ya se encuentra cerrado.');
      return;
    }

    setStudentToEdit(student);
    setShowEnrollmentForm(true);
  };

  const handleEnrollmentSuccess = () => {
    setShowEnrollmentForm(false);
    setStudentToEdit(null);
    fetchStudents(searchTerm, activeCycleId);
  };

  const handleViewStudent = (student) => {
    setStudentToView(student);
  };

  const handleCycleSelected = (cycleId) => {
    setActiveCycleId(cycleId);
    setSearchTerm('');
    setError(null);
  };

  const handleBulkEnrollmentSuccess = () => {
    fetchStudents(searchTerm, activeCycleId);
  };

  if (!isMatriculadorOrAdmin) {
    return (
      <div className={styles.noAccess}>
        <h3>Acceso restringido al módulo de Matrícula</h3>
      </div>
    );
  }

  return (
    <div className={styles.enrollmentModuleContainer}>
      <header className={styles.moduleHeader}>
        <div className={styles.titleBlock}>
          <h2 className={styles.pageTitle}>Estudiantes Matriculados</h2>
          <p className={styles.pageSubtitle}>
            {activeCycleId && !loading
              ? `${students.length} estudiante${students.length !== 1 ? 's' : ''} registrado${students.length !== 1 ? 's' : ''} en el ciclo`
              : 'Gestión de inscripciones, carnets e importación masiva'}
          </p>
        </div>

        <div className={styles.cycleSelectorWrapper}>
          <CycleManager
            onCycleSelected={handleCycleSelected}
            activeCycleId={activeCycleId}
            onCycleCreated={refreshCycles}
          />
        </div>
      </header>

      {activeCycleId ? (
        <section className={styles.studentTableCard}>
          <div className={styles.tableControlsBar}>
            <div className={styles.searchBarWrapper}>
              <StudentSearchBar onSearch={handleSearch} />
            </div>

            <div className={styles.actionsGroup}>
              <button
                type="button"
                className={styles.importButton}
                disabled={cycleClosed}
                onClick={() => {
                  if (cycleClosed) {
                    setError('El ciclo seleccionado ya se encuentra cerrado.');
                    return;
                  }
                  setShowBulkEnrollmentModal(true);
                }}
              >
                <FileSpreadsheet size={16} />
                <span>Importar Excel</span>
              </button>

              <button
                type="button"
                className={styles.enrollStudentButton}
                disabled={cycleClosed}
                onClick={() => {
                  if (cycleClosed) {
                    setError('El ciclo seleccionado ya se encuentra cerrado.');
                    return;
                  }
                  setStudentToEdit(null);
                  setShowEnrollmentForm(true);
                }}
              >
                <UserPlus size={16} />
                <span>Matricular Estudiante</span>
              </button>
            </div>
          </div>

          {cycleClosed && (
            <div className={styles.cycleClosedNotice}>
              <AlertCircle size={16} />
              <span>Ciclo finalizado — solo lectura habilitada.</span>
            </div>
          )}

          {loading ? (
            <div className={styles.enrollmentLoading}>Cargando estudiantes...</div>
          ) : error ? (
            <div className={styles.enrollmentError}>Error: {error}</div>
          ) : students.length === 0 ? (
            <div className={styles.noStudents}>
              No se encontraron estudiantes matriculados con los criterios actuales.
            </div>
          ) : (
            <StudentTable
              students={students}
              onEdit={handleEdit}
              onView={handleViewStudent}
            />
          )}
        </section>
      ) : (
        <div className={styles.noCycleSelected}>
          <p>Selecciona o crea un ciclo académico para visualizar y matricular estudiantes.</p>
        </div>
      )}

      {showEnrollmentForm && activeCycleId && (
        <EnrollmentForm
          onClose={() => {
            setShowEnrollmentForm(false);
            setStudentToEdit(null);
          }}
          onSuccess={handleEnrollmentSuccess}
          cycleId={activeCycleId}
          cycleClosed={cycleClosed}
          studentData={studentToEdit}
        />
      )}

      {studentToView && activeCycleId && (
        <StudentCardModal
          studentId={studentToView.id}
          cycleId={activeCycleId}
          onClose={() => setStudentToView(null)}
        />
      )}

      {showBulkEnrollmentModal && activeCycleId && (
        <BulkEnrollmentModal
          cycleId={activeCycleId}
          onClose={() => setShowBulkEnrollmentModal(false)}
          onSuccess={handleBulkEnrollmentSuccess}
        />
      )}
    </div>
  );
}

export default EnrollmentModule;
