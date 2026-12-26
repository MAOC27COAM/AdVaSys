import React from 'react';
import styles from './StudentTable.module.css';

const MODALITY_LABELS = {
  PRE_U: 'Pre-U',
  SECUNDARIA: 'Secundaria',
  PRIMERA_OPCION: '1ra Opción',
  COAR: 'COAR',
  BECA_18: 'Beca 18',
  PRIMARIA: 'Primaria',
};

const SCHEDULE_LABELS = {
  TURNO_MANANA: 'Mañana',
  TURNO_TARDE: 'Tarde',
  TURNO_COMPLETO: 'Completo',
};

const STATUS_LABELS = {
  ACTIVE: 'Activo',
  RETIRED: 'Retirado',
  OBSERVATION: 'Observación',
};

function StudentTable({ students, onEdit, onView }) {
  const renderBadge = (value, type) => {
    if (!value || value === 'N/A') {
      return <span className={styles.badgeNa}>—</span>;
    }

    let badgeClass = '';
    let label = value;

    switch (type) {
      case 'modality':
        badgeClass = styles.badgeModality;
        label = MODALITY_LABELS[value] || value;
        break;
      case 'group':
        badgeClass = styles.badgeGroup;
        break;
      case 'schedule':
        badgeClass = styles.badgeSchedule;
        label = SCHEDULE_LABELS[value] || value;
        break;
      case 'status':
        badgeClass =
          value === 'ACTIVE'
            ? styles.badgeStatusActive
            : value === 'RETIRED'
              ? styles.badgeStatusRetired
              : styles.badgeStatusObservation;
        label = STATUS_LABELS[value] || value;
        break;
      default:
        badgeClass = '';
    }

    return <span className={`${styles.badge} ${badgeClass}`}>{label}</span>;
  };

  return (
    <div className={styles.studentTableContainer}>
      <table className={styles.studentTable}>
        <thead>
          <tr>
            <th className={styles.numCol}>#</th>
            <th>DNI</th>
            <th>Nombres</th>
            <th>Apellidos</th>
            <th>Modalidad</th>
            <th>Grupo</th>
            <th>Turno</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {students.length > 0 ? (
            students.map((student, index) => (
              <tr
                key={student.id}
                className={onView ? styles.clickableRow : ''}
                onClick={() => onView && onView(student)}
                onKeyDown={(event) => {
                  if (!onView) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onView(student);
                  }
                }}
                tabIndex={onView ? 0 : undefined}
                aria-label={
                  onView
                    ? `Ver detalle de ${student.firstName} ${student.lastName}`
                    : undefined
                }
              >
                <td className={styles.numCol}>{index + 1}</td>
                <td className={styles.monoCell}>{student.documentId}</td>
                <td className={styles.nameCell}>{student.firstName}</td>
                <td className={styles.nameCell}>{student.lastName}</td>
                <td>{renderBadge(student.modality || 'N/A', 'modality')}</td>
                <td>{renderBadge(student.group || 'N/A', 'group')}</td>
                <td>{renderBadge(student.schedule || 'N/A', 'schedule')}</td>
                <td>{renderBadge(student.status || 'N/A', 'status')}</td>
                <td>
                  <button
                    type="button"
                    className={styles.editButton}
                    onClick={(event) => {
                      event.stopPropagation();
                      onEdit && onEdit(student);
                    }}
                    aria-label={`Editar ${student.firstName} ${student.lastName}`}
                  >
                    Editar
                  </button>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan="9" className={styles.noStudentsFound}>
                No se encontraron estudiantes.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default StudentTable;
