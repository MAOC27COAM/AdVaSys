import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, Outlet } from 'react-router-dom';
import { CalendarRange, GraduationCap, LogOut, Menu, User, X } from 'lucide-react';
import Sidebar from './Sidebar';
import { useAuth } from '../../context/AuthContext.js';
import { cycleService } from '../../services/cycleService';
import { isCycleOperable } from '../../utils/cycleUtils';
import styles from './Dashboard.module.css';

const ROLE_REDIRECTS = {
  kami: '/dashboard/matricula',
  admin: '/dashboard/matricula',
  matriculador: '/dashboard/matricula',
  student: '/dashboard/cursos',
  teacher: '/dashboard/cursos',
};

const ROLE_LABELS = {
  kami: 'Super Admin',
  admin: 'Administrador',
  matriculador: 'Matriculador',
  teacher: 'Docente',
  student: 'Estudiante',
};

const CYCLE_SCOPED_ROLES = ['admin', 'matriculador', 'kami'];

function Dashboard() {
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [cycles, setCycles] = useState([]);
  const [activeCycleId, setActiveCycleIdState] = useState(() => {
    const saved = localStorage.getItem('activeCycleId');
    const parsed = saved ? Number(saved) : null;
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  });

  const setActiveCycleId = useCallback((cycleId) => {
    const parsed = cycleId ? Number(cycleId) : null;
    const validId = Number.isInteger(parsed) && parsed > 0 ? parsed : null;
    setActiveCycleIdState(validId);
    if (validId) {
      localStorage.setItem('activeCycleId', String(validId));
    } else {
      localStorage.removeItem('activeCycleId');
    }
  }, []);

  const refreshCycles = useCallback(async () => {
    if (!user || !CYCLE_SCOPED_ROLES.includes(user.role?.name)) return [];
    try {
      const data = await cycleService.getAllCycles();
      const list = Array.isArray(data) ? data : [];
      const sorted = [...list].sort(
        (a, b) => new Date(b.startDate) - new Date(a.startDate)
      );
      setCycles(sorted);

      if (sorted.length > 0) {
        setActiveCycleIdState((currentId) => {
          const exists = currentId && sorted.some((c) => Number(c.id) === Number(currentId));
          if (exists) return Number(currentId);
          const operable = sorted.find((c) => isCycleOperable(c)) || sorted[0];
          if (operable?.id) {
            localStorage.setItem('activeCycleId', String(operable.id));
            return Number(operable.id);
          }
          return null;
        });
      }
      return sorted;
    } catch (err) {
      console.error('Error al cargar ciclos globales:', err);
      return [];
    }
  }, [user]);

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      navigate('/login');
      return;
    }

    const isRoot = ['/dashboard', '/dashboard/'].includes(window.location.pathname);
    if (isRoot) {
      navigate(ROLE_REDIRECTS[user.role.name] ?? '/dashboard/cursos', { replace: true });
    }
  }, [isLoading, user, navigate]);

  useEffect(() => {
    if (!isLoading && user && CYCLE_SCOPED_ROLES.includes(user.role?.name)) {
      refreshCycles();
    }
  }, [isLoading, user, refreshCycles]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (isLoading) {
    return (
      <div className={styles.loadingContainer}>
        <div className={styles.loadingSpinner} />
        <p>Cargando entorno académico...</p>
      </div>
    );
  }

  if (!user) return null;

  const roleName = user.role?.name || 'student';
  const showGlobalCycleSelector = CYCLE_SCOPED_ROLES.includes(roleName);
  const displayName =
    [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
    user.username ||
    'Usuario';

  return (
    <div className={styles.dashboardContainer}>
      <header className={styles.dashboardHeader}>
        <div className={styles.headerContent}>
          <div className={styles.headerLeft}>
            <button
              type="button"
              className={styles.mobileMenuBtn}
              onClick={() => setIsSidebarOpen((o) => !o)}
              aria-label={isSidebarOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
            >
              {isSidebarOpen ? <X size={22} /> : <Menu size={22} />}
            </button>

            <div className={styles.brandGroup}>
              <span className={styles.brandMark}>
                <img
                  src="/favicon21.ico"
                  alt="Logo"
                  width={60}
                  height={60}
                />
              </span>
              <div className={styles.brandText}>
                <h1 className={styles.dashboardTitle}>Aduni Vallejo</h1>
                <span className={styles.brandTag}>Intranet Académica</span>
              </div>
            </div>
          </div>

          <div className={styles.headerRight}>
            {showGlobalCycleSelector && (
              <div className={styles.cyclePill} title="Ciclo académico de trabajo">
                <CalendarRange size={15} className={styles.cycleIcon} />
                <span className={styles.cycleLabel}>Ciclo:</span>
                <select
                  aria-label="Seleccionar ciclo académico activo"
                  className={styles.headerCycleSelect}
                  value={activeCycleId || ''}
                  onChange={(e) => setActiveCycleId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">Seleccionar ciclo</option>
                  {cycles.map((cycle) => (
                    <option key={cycle.id} value={cycle.id}>
                      {cycle.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={styles.userInfo}>
              <span className={styles.userIcon}>
                <User size={15} />
              </span>
              <span className={styles.userName}>{displayName}</span>
              <span className={`${styles.userRole} ${styles['role-' + roleName] || ''}`}>
                {ROLE_LABELS[roleName] || roleName}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className={styles.logoutButton}
              title="Cerrar sesión"
            >
              <LogOut size={16} />
              <span className={styles.logoutLabel}>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <div className={styles.dashboardMain}>
        <Sidebar
          userRole={roleName}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />
        <main className={styles.dashboardContentArea}>
          <Outlet
            context={{
              userRole: roleName,
              activeCycleId,
              setActiveCycleId,
              cycles,
              refreshCycles,
            }}
          />
        </main>
      </div>
    </div>
  );
}

export default Dashboard;
