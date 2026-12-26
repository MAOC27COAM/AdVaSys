import React, { useState, useEffect, useCallback } from 'react';
import { Plus, CheckCircle2, AlertCircle } from 'lucide-react';
import { cycleService } from '../../services/cycleService';
import { isCycleOperable } from '../../utils/cycleUtils';
import styles from './CycleManager.module.css';

function CycleManager({ onCycleSelected, activeCycleId, onCycleCreated }) {
  const [cycles, setCycles] = useState([]);
  const [newCycleName, setNewCycleName] = useState('');
  const [newCycleStartDate, setNewCycleStartDate] = useState('');
  const [newCycleEndDate, setNewCycleEndDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const fetchCycles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await cycleService.getAllCycles();
      const list = Array.isArray(data) ? data : [];
      const sorted = [...list].sort(
        (a, b) => new Date(b.startDate) - new Date(a.startDate)
      );
      setCycles(sorted);

      if (sorted.length > 0 && !activeCycleId) {
        const mostRecentOperableCycle =
          sorted.find((cycle) => isCycleOperable(cycle)) || sorted[0];
        if (mostRecentOperableCycle) {
          onCycleSelected(mostRecentOperableCycle.id);
        }
      }
    } catch (err) {
      console.error('Error al cargar ciclos:', err);
      setError('Error al cargar los ciclos disponibles.');
    } finally {
      setLoading(false);
    }
  }, [activeCycleId, onCycleSelected]);

  useEffect(() => {
    fetchCycles();
  }, [fetchCycles]);

  const handleCreateCycle = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    if (!newCycleName || !newCycleStartDate || !newCycleEndDate) {
      setError('Todos los campos del nuevo ciclo son obligatorios.');
      setLoading(false);
      return;
    }

    try {
      const created = await cycleService.createCycle({
        name: newCycleName,
        startDate: new Date(newCycleStartDate),
        endDate: new Date(newCycleEndDate),
        status: 'PLANNED',
      });

      setSuccessMessage(`Ciclo "${created.name}" creado.`);
      setNewCycleName('');
      setNewCycleStartDate('');
      setNewCycleEndDate('');
      setShowCreateForm(false);
      await fetchCycles();
      if (onCycleCreated) {
        await onCycleCreated();
      }
      if (created?.id) {
        onCycleSelected(created.id);
      }
    } catch (err) {
      console.error('Error al crear ciclo:', err.response?.data || err);
      setError(err.response?.data?.error || 'Error al crear el ciclo.');
    } finally {
      setLoading(false);
    }
  };

  const handleCycleChange = (e) => {
    const val = e.target.value;
    onCycleSelected(val ? parseInt(val, 10) : null);
  };

  return (
    <div className={styles.cycleManagerContainer}>
      <div className={styles.topRow}>
        <select
          id="active-cycle-select"
          value={activeCycleId || ''}
          onChange={handleCycleChange}
          disabled={loading}
          className={styles.cycleSelect}
          aria-label="Ciclo académico"
        >
          <option value="">-- Selecciona un Ciclo --</option>
          {cycles.map((cycle) => (
            <option key={cycle.id} value={cycle.id}>
              {cycle.name} ({new Date(cycle.startDate).getFullYear()})
            </option>
          ))}
        </select>

        {!showCreateForm && (
          <button
            type="button"
            onClick={() => {
              setSuccessMessage(null);
              setError(null);
              setShowCreateForm(true);
            }}
            className={styles.toggleCreateBtn}
            disabled={loading}
          >
            <Plus size={15} />
            <span>Nuevo Ciclo</span>
          </button>
        )}
      </div>

      {error && (
        <div className={styles.errorMessage}>
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}
      {successMessage && (
        <div className={styles.successMessage}>
          <CheckCircle2 size={15} />
          <span>{successMessage}</span>
        </div>
      )}

      {showCreateForm && (
        <form onSubmit={handleCreateCycle} className={styles.inlineCreateForm}>
          <div className={styles.fieldCol}>
            <label>Nombre del ciclo</label>
            <input
              type="text"
              placeholder="Ej: 2026-I"
              value={newCycleName}
              onChange={(e) => setNewCycleName(e.target.value)}
              required
              className={styles.inlineInput}
              disabled={loading}
            />
          </div>
          <div className={styles.fieldCol}>
            <label>Fecha inicio</label>
            <input
              type="date"
              value={newCycleStartDate}
              onChange={(e) => setNewCycleStartDate(e.target.value)}
              required
              className={styles.inlineInput}
              disabled={loading}
            />
          </div>
          <div className={styles.fieldCol}>
            <label>Fecha cierre</label>
            <input
              type="date"
              value={newCycleEndDate}
              onChange={(e) => setNewCycleEndDate(e.target.value)}
              required
              className={styles.inlineInput}
              disabled={loading}
            />
          </div>
          <div className={styles.formActions}>
            <button type="submit" disabled={loading} className={styles.submitBtn}>
              {loading ? 'Creando...' : 'Guardar'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setNewCycleName('');
                setNewCycleStartDate('');
                setNewCycleEndDate('');
              }}
              className={styles.cancelBtn}
              disabled={loading}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default CycleManager;
