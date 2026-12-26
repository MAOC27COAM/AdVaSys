import React, { useEffect, useState } from 'react';
import { Grid3X3, Play, Trash2, ChevronRight } from 'lucide-react';
import { attendanceService } from '../../services/attendanceService';
import style from './AttendanceModule.module.css';
import dashStyles from './AttendanceDashboard.module.css';

function AttendanceDashboard({
  activeCycleId,
  onActionStart,
  onActionViewHistory,
  onActionPuzzle,
}) {
  const [activeSessions, setActiveSessions] = useState([]);
  const [pastSessions, setPastSessions] = useState({});
  const [loading, setLoading] = useState(true);
  const [newSessionName, setNewSessionName] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!activeCycleId) {
      setActiveSessions([]);
      setPastSessions({});
      setLoading(false);
      return;
    }

    loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCycleId]);

  const formatLongDate = (value) =>
    new Date(value).toLocaleDateString('es-PE', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

  const loadSessions = async () => {
    try {
      setLoading(true);
      const data = await attendanceService.getAllSessions(activeCycleId);
      const active = data.filter((session) => !session.endTime);
      const past = data.filter((session) => session.endTime);

      const grouped = past.reduce((acc, session) => {
        const sessionDate = new Date(session.startTime || session.StartTime);
        const dateKey = sessionDate.toISOString().slice(0, 10);
        if (!acc[dateKey]) {
          acc[dateKey] = {
            label: formatLongDate(sessionDate),
            sessions: [],
          };
        }
        acc[dateKey].sessions.push(session);
        return acc;
      }, {});

      setActiveSessions(active);
      setPastSessions(grouped);
    } catch (err) {
      console.error('Error al cargar sesiones:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSession = async (e) => {
    if (e) e.preventDefault();
    setFormError('');
    if (!newSessionName.trim()) {
      setFormError('Ingresa un nombre descriptivo para la sesión.');
      return;
    }
    try {
      const newSession = await attendanceService.startSession(newSessionName, activeCycleId);
      onActionStart(newSession);
    } catch (err) {
      setFormError(err.response?.data?.error || 'Error al crear la sesión.');
    }
  };

  const handleDeleteSession = async (sessionId, sessionName) => {
    const confirmed = window.confirm(
      `¿Eliminar la sesión en curso "${sessionName || 'Sin nombre'}"? Esta acción borrará sus registros de asistencia.`
    );

    if (!confirmed) return;

    try {
      await attendanceService.deleteSession(sessionId, activeCycleId);
      await loadSessions();
    } catch (err) {
      console.error('Error al eliminar sesión:', err);
      setFormError(err.response?.data?.error || 'No se pudo eliminar la sesión.');
    }
  };

  if (loading) {
    return <div className={style.mainContent}>Cargando panel de asistencia...</div>;
  }

  return (
    <div className={style.contentWrapper}>
      <div className={style.leftPanel}>
        <div className={style.glassSection}>
          <div className={style.sectionHeader}>
            <h4>Nuevo Pase de Lista</h4>
          </div>
          <form onSubmit={handleCreateSession} className={dashStyles.createForm}>
            <input
              type="text"
              placeholder="Ej: Turno Mañana — Aula A"
              value={newSessionName}
              onChange={(e) => setNewSessionName(e.target.value)}
              className={dashStyles.sessionInput}
            />
            {formError && <p className={dashStyles.inlineError}>{formError}</p>}
            <button type="submit" className={`${style.primaryBtn} ${dashStyles.fullWidthBtn}`}>
              <Play size={16} />
              <span>Iniciar Nuevo Pase</span>
            </button>
          </form>
        </div>

        <div className={style.glassSection}>
          <div className={style.sectionHeader}>
            <h4>Sesiones en Curso ({activeSessions.length})</h4>
          </div>
          <div className={dashStyles.activeList}>
            {activeSessions.length > 0 ? (
              activeSessions.map((session) => (
                <div key={session.id} className={dashStyles.activeSessionCard}>
                  <div className={dashStyles.activeSessionTop}>
                    <span className={dashStyles.activeSessionName}>{session.name}</span>
                    <span className={dashStyles.activeSessionTime}>
                      {new Date(session.startTime || session.StartTime).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className={dashStyles.activeSessionActions}>
                    <button
                      type="button"
                      className={dashStyles.continueBtn}
                      onClick={() => onActionStart(session)}
                    >
                      Continuar marcación
                    </button>
                    <button
                      type="button"
                      className={dashStyles.iconDeleteBtn}
                      title="Eliminar sesión"
                      aria-label={`Eliminar sesión ${session.name}`}
                      onClick={() => handleDeleteSession(session.id, session.name)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className={dashStyles.emptyHint}>No hay sesiones abiertas actualmente.</p>
            )}
          </div>
        </div>
      </div>

      <div className={style.mainContent}>
        <div className={style.sectionHeader}>
          <h4>Historial de Sesiones Cerradas</h4>
          <button type="button" className={style.secondaryBtn} onClick={onActionPuzzle}>
            <Grid3X3 size={15} />
            <span>Matriz General</span>
          </button>
        </div>

        <div className={dashStyles.historyScroll}>
          {Object.keys(pastSessions).length > 0 ? (
            Object.keys(pastSessions)
              .sort((a, b) => new Date(b) - new Date(a))
              .map((dateKey) => (
                <div key={dateKey} className={dashStyles.dateGroup}>
                  <div className={dashStyles.dateBadge}>{pastSessions[dateKey].label}</div>
                  <div className={dashStyles.pastList}>
                    {pastSessions[dateKey].sessions.map((session) => (
                      <button
                        type="button"
                        key={session.id}
                        className={dashStyles.pastSessionRow}
                        onClick={() => onActionViewHistory(session)}
                      >
                        <span className={dashStyles.pastSessionName}>{session.name}</span>
                        <span className={dashStyles.viewReportLabel}>
                          Ver reporte <ChevronRight size={15} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))
          ) : (
            <p className={dashStyles.emptyHint}>No hay sesiones cerradas registradas en este ciclo.</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default AttendanceDashboard;
