import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  GraduationCap,
  UserPlus,
  Users,
  BookOpen,
  ClipboardCheck,
  Clock,
  Award,
  History,
  Wallet,
  Database,
  Settings,
} from 'lucide-react';
import styles from './Sidebar.module.css';

function Sidebar({ userRole, isOpen, onClose }) {
  const sidebarClass = `${styles.sidebarContainer} ${isOpen ? styles.sidebarOpen : ''}`;

  const isAdmin = userRole === 'admin' || userRole === 'kami';
  const isStaff = isAdmin || userRole === 'matriculador';
  const isTeacher = userRole === 'teacher';
  const isStudent = userRole === 'student';

  const getNavLinkClass = ({ isActive }) =>
    isActive ? `${styles.navLink} ${styles.active}` : styles.navLink;

  return (
    <>
      {isOpen && (
        <div
          className={styles.sidebarOverlay}
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside className={sidebarClass} aria-label="Menú principal">
        <nav className={styles.sidebarNav}>
          {isStaff && (
            <div className={styles.navGroup}>
              <span className={styles.groupLabel}>Gestión Académica</span>
              <ul onClick={onClose}>
                <li>
                  <NavLink to="/dashboard/matricula" className={getNavLinkClass}>
                    <UserPlus size={18} className={styles.navIcon} />
                    <span>Matrícula</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/dashboard/simulacros" className={getNavLinkClass}>
                    <ClipboardCheck size={18} className={styles.navIcon} />
                    <span>Simulacros</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/dashboard/asistencia" className={getNavLinkClass}>
                    <Clock size={18} className={styles.navIcon} />
                    <span>Asistencia</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/dashboard/cursos" className={getNavLinkClass}>
                    <BookOpen size={18} className={styles.navIcon} />
                    <span>Material de Cursos</span>
                  </NavLink>
                </li>
              </ul>
            </div>
          )}

          {isStaff && (
            <div className={styles.navGroup}>
              <span className={styles.groupLabel}>Administración</span>
              <ul onClick={onClose}>
                <li>
                  <NavLink to="/dashboard/pagos" className={getNavLinkClass}>
                    <Wallet size={18} className={styles.navIcon} />
                    <span>Pagos</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/dashboard/usuarios" className={getNavLinkClass}>
                    <Users size={18} className={styles.navIcon} />
                    <span>Usuarios</span>
                  </NavLink>
                </li>
              </ul>
            </div>
          )}

          {isAdmin && (
            <div className={styles.navGroup}>
              <span className={styles.groupLabel}>Sistema</span>
              <ul onClick={onClose}>
                <li>
                  <NavLink to="/dashboard/configuracion" className={getNavLinkClass}>
                    <Settings size={18} className={styles.navIcon} />
                    <span>Configuración</span>
                  </NavLink>
                </li>
                {/* <li>
                  <NavLink to="/dashboard/backup" className={getNavLinkClass}>
                    <Database size={18} className={styles.navIcon} />
                    <span>Backup DB</span>
                  </NavLink>
                </li> */}
              </ul>
            </div>
          )}

          {isTeacher && (
            <div className={styles.navGroup}>
              <span className={styles.groupLabel}>Docencia</span>
              <ul onClick={onClose}>
                <li>
                  <NavLink to="/dashboard/cursos" className={getNavLinkClass}>
                    <BookOpen size={18} className={styles.navIcon} />
                    <span>Material de Cursos</span>
                  </NavLink>
                </li>
              </ul>
            </div>
          )}

          {isStudent && (
            <div className={styles.navGroup}>
              <span className={styles.groupLabel}>Mi Portal</span>
              <ul onClick={onClose}>
                <li>
                  <NavLink to="/dashboard/cursos" className={getNavLinkClass}>
                    <BookOpen size={18} className={styles.navIcon} />
                    <span>Material de Cursos</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/dashboard/mis-resultados" className={getNavLinkClass}>
                    <Award size={18} className={styles.navIcon} />
                    <span>Mis Resultados</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/dashboard/mis-asistencias" className={getNavLinkClass}>
                    <History size={18} className={styles.navIcon} />
                    <span>Mis Asistencias</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/dashboard/perfil" className={getNavLinkClass}>
                    <GraduationCap size={18} className={styles.navIcon} />
                    <span>Mi Perfil</span>
                  </NavLink>
                </li>
              </ul>
            </div>
          )}
        </nav>
      </aside>
    </>
  );
}

export default Sidebar;
