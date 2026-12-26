import React, { useEffect, useState } from 'react';
import { Routes, Route, useOutletContext, NavLink, useParams, useLocation, Link } from 'react-router-dom';
import { Plus, Trash2, Upload } from 'lucide-react';
import styles from './SimulationModule.module.css';
import { simulationService } from '../../services/simulationService';
import SimulationInstanceUpload from './SimulationInstanceUpload';
import SimulationResultsViewer from './SimulationResultsViewer';
import CreateEventModal from './CreateEventModal';
import StudentSearchBar from './StudentSearchBar';
import EstadoAcademicoView from './EstadoAcademicoView';

function SimulationModule() {
  const { userRole, activeCycleId } = useOutletContext();

  const [allSimulationEvents, setAllSimulationEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [simulationInstances, setSimulationInstances] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [instancesLoading, setInstancesLoading] = useState(false);
  const [error, setError] = useState('');
  const [isCreateModalOpen, setCreateModalOpen] = useState(false);

  useEffect(() => {
    if (!activeCycleId) {
      setAllSimulationEvents([]);
      setSelectedEventId(null);
      setSimulationInstances([]);
      setEventsLoading(false);
      return;
    }

    fetchAllSimulationEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCycleId]);

  useEffect(() => {
    if (selectedEventId && activeCycleId) {
      fetchSimulationInstances(selectedEventId);
    } else {
      setSimulationInstances([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEventId, activeCycleId]);

  const fetchAllSimulationEvents = async () => {
    setEventsLoading(true);
    setError('');
    try {
      const data = await simulationService.getSimulationEvents(activeCycleId);
      setAllSimulationEvents(data);
      setSelectedEventId(data.length > 0 ? data[0].id : null);
    } catch (err) {
      setError(err.response?.data?.error || 'Error al cargar los eventos de simulacro.');
    } finally {
      setEventsLoading(false);
    }
  };

  const fetchSimulationInstances = async (eventId) => {
    setInstancesLoading(true);
    setError('');
    try {
      const data = await simulationService.getSimulationInstancesByEvent(eventId, activeCycleId);
      setSimulationInstances(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Error al cargar el historial de archivos.');
    } finally {
      setInstancesLoading(false);
    }
  };

  const handleEventSelect = (eventId) => {
    setSelectedEventId(eventId);
  };

  const handleDeleteEvent = async (eventId, eventName, event) => {
    event.stopPropagation();
    const confirmDelete = window.confirm(
      `¿Estás seguro de que deseas eliminar el evento "${eventName}"? Se borrarán todos los resultados asociados.`
    );

    if (!confirmDelete) return;

    try {
      await simulationService.deleteSimulationEvent(eventId);
      const updatedEvents = allSimulationEvents.filter((item) => item.id !== eventId);
      setAllSimulationEvents(updatedEvents);
      if (selectedEventId === eventId) {
        setSelectedEventId(updatedEvents.length > 0 ? updatedEvents[0].id : null);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo eliminar el evento.');
    }
  };

  const handleSaveEvent = async (payload) => {
    await simulationService.createSimulationEvent(payload);
    fetchAllSimulationEvents();
  };

  const handleDeleteInstance = async (instanceId, event) => {
    event.stopPropagation();
    const confirmDelete = window.confirm(
      '¿Estás seguro de que deseas eliminar esta instancia de simulacro? Esta acción no se puede deshacer.'
    );

    if (!confirmDelete) return;

    try {
      await simulationService.deleteSimulationInstance(instanceId);
      setSimulationInstances((prev) =>
        prev.filter((instance) => Number(instance.id) !== Number(instanceId))
      );
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo eliminar la instancia de simulacro.');
    }
  };

  if (!activeCycleId) {
    return (
      <div className={styles.simulationModule}>
        <h2 className={styles.moduleTitle}>Simulacros</h2>
        <div className={styles.emptyNotice}>
          Selecciona un ciclo académico en la barra superior para gestionar simulacros.
        </div>
      </div>
    );
  }

  return (
    <div className={styles.simulationModule}>
      <CreateEventModal
        isOpen={isCreateModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSave={handleSaveEvent}
        activeCycleId={activeCycleId}
      />

      <header className={styles.pageHeader}>
        <h2 className={styles.moduleTitle}>Simulacros</h2>
        <p className={styles.moduleSubtitle}>
          Gestión de eventos de evaluación, importación de claves y resultados por ciclo
        </p>
      </header>

      {(userRole === 'admin' || userRole === 'matriculador' || userRole === 'kami') && (
        <StudentSearchBar activeCycleId={activeCycleId} />
      )}

      <div className={styles.contentWrapper}>
        <div className={styles.leftPanel}>
          <div className={styles.leftSection}>
            <div className={styles.leftSectionHeader}>
              <h4>Eventos de Simulacro</h4>
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className={styles.addEventButton}
                aria-label="Crear nuevo evento de simulacro"
                title="Nuevo evento"
              >
                <Plus size={16} />
              </button>
            </div>

            {eventsLoading && <p className={styles.mutedText}>Cargando eventos...</p>}
            {error && !eventsLoading && <p className={styles.errorMessage}>{error}</p>}

            {allSimulationEvents.length > 0 ? (
              <ul className={styles.modalityList}>
                {allSimulationEvents.map((eventItem) => (
                  <li key={eventItem.id} className={styles.modalityItem}>
                    <button
                      type="button"
                      onClick={() => handleEventSelect(eventItem.id)}
                      className={`${styles.modalityButton} ${
                        eventItem.id === selectedEventId ? styles.selected : ''
                      }`}
                    >
                      {eventItem.name}
                    </button>

                    {(userRole === 'admin' || userRole === 'kami') && (
                      <button
                        type="button"
                        className={styles.deleteEventButton}
                        onClick={(event) =>
                          handleDeleteEvent(eventItem.id, eventItem.name, event)
                        }
                        title="Eliminar evento"
                        aria-label={`Eliminar evento ${eventItem.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              !eventsLoading && <p className={styles.mutedText}>No hay eventos creados.</p>
            )}
          </div>

          {selectedEventId && (
            <div className={styles.leftSection}>
              <div className={styles.leftSectionHeader}>
                <h4>Archivos Importados</h4>
              </div>

              {instancesLoading && <p className={styles.mutedText}>Cargando historial...</p>}

              {simulationInstances.length > 0 ? (
                <ul className={styles.modalityList}>
                  {simulationInstances.map((instance) => (
                    <li key={instance.id} className={styles.modalityItem}>
                      <NavLink
                        to={`/dashboard/simulacros/resultados/${instance.id}`}
                        className={({ isActive }) =>
                          `${styles.eventLink} ${isActive ? styles.activeEventLink : ''}`
                        }
                      >
                        {instance.fileName}
                      </NavLink>
                      {(userRole === 'admin' || userRole === 'kami') && (
                        <button
                          type="button"
                          className={styles.deleteEventButton}
                          onClick={(event) => handleDeleteInstance(instance.id, event)}
                          title="Eliminar instancia"
                          aria-label={`Eliminar ${instance.fileName}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                !instancesLoading && (
                  <p className={styles.mutedText}>
                    Sin archivos cargados para este evento.
                  </p>
                )
              )}
            </div>
          )}
        </div>

        <div className={styles.mainContent}>
          <Routes>
            <Route
              index
              element={
                <EventDashboard
                  selectedEventId={selectedEventId}
                  allSimulationEvents={allSimulationEvents}
                />
              }
            />
            <Route
              path=":eventId/upload"
              element={
                <SimulationInstanceUploadWrapper
                  activeCycleId={activeCycleId}
                  userRole={userRole}
                  allSimulationEvents={allSimulationEvents}
                  onUploadComplete={fetchSimulationInstances}
                />
              }
            />
            <Route
              path="resultados/:instanceId"
              element={
                <SimulationResultsViewer
                  activeCycleId={activeCycleId}
                  userRole={userRole}
                />
              }
            />
            <Route
              path="estado-academico/:studentId"
              element={
                <EstadoAcademicoView
                  activeCycleId={activeCycleId}
                  userRole={userRole}
                />
              }
            />
          </Routes>
        </div>
      </div>
    </div>
  );
}

function EventDashboard({ selectedEventId, allSimulationEvents }) {
  const location = useLocation();
  const uploadState = location.state;

  if (!selectedEventId) {
    return (
      <div className={styles.eventDashboard}>
        <p className={styles.mutedText}>
          Selecciona un evento de simulacro en el panel izquierdo o crea uno nuevo.
        </p>
      </div>
    );
  }

  const selectedEvent = allSimulationEvents.find((event) => event.id === selectedEventId);

  if (!selectedEvent) {
    return (
      <div className={styles.eventDashboard}>
        <p className={styles.mutedText}>Evento no encontrado.</p>
      </div>
    );
  }

  return (
    <div className={styles.eventDashboard}>
      <h3>{selectedEvent.name}</h3>
      {uploadState?.uploadSuccess && (
        <div className={styles.successMessage}>
          <p>Resultados importados correctamente.</p>
          {uploadState.instanceId && (
            <Link to={`/dashboard/simulacros/resultados/${uploadState.instanceId}`}>
              Ver resultados importados →
            </Link>
          )}
        </div>
      )}
      <p className={styles.dashboardDesc}>
        Sube una nueva plantilla de respuestas para calificar y publicar resultados de este evento.
      </p>
      <NavLink to={`${selectedEventId}/upload`} className={styles.uploadActionLink}>
        <Upload size={17} />
        <span>Subir Nuevos Resultados</span>
      </NavLink>
    </div>
  );
}

function SimulationInstanceUploadWrapper({
  activeCycleId,
  userRole,
  allSimulationEvents,
  onUploadComplete,
}) {
  const { eventId } = useParams();
  const currentEvent = allSimulationEvents.find((event) => String(event.id) === eventId);

  if (!currentEvent) {
    return <p className={styles.mutedText}>Cargando evento...</p>;
  }

  return (
    <SimulationInstanceUpload
      activeCycleId={activeCycleId}
      userRole={userRole}
      eventId={parseInt(eventId, 10)}
      simulationEvent={currentEvent}
      modalityName={currentEvent.name}
      onUploadComplete={onUploadComplete}
    />
  );
}

export default SimulationModule;
