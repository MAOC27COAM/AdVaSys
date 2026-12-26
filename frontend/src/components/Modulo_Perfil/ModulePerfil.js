import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { PerfilService } from '../../services/PerfilService';
import { QRCodeSVG } from 'qrcode.react';
import { X, Maximize2, UserCircle, MapPin, Phone, Mail, Fingerprint } from 'lucide-react';
import styles from './ModulePerfil.module.css';

const TURNO_LABELS = {
  TURNO_MANANA: 'Turno mañana',
  TURNO_TARDE: 'Turno tarde',
  TURNO_COMPLETO: 'Turno completo',
};

const MODALITY_LABELS = {
  PRE_U: 'Pre-U',
  SECUNDARIA: 'Secundaria',
  PRIMERA_OPCION: 'Primera Opción',
  COAR: 'COAR',
  BECA_18: 'Beca 18',
  PRIMARIA: 'Primaria',
};

function PerfilModule() {
  const { user } = useAuth();
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isQrMaximized, setIsQrMaximized] = useState(false);

  const fetchProfileInfo = useCallback(async () => {
    if (!user || !user.id) return;

    setLoading(true);
    setError(null);
    try {
      const response = await PerfilService.getStudentById(user.id);

      const mappedData = {
        nombres: response.firstName,
        apellidos: response.lastName,
        dni: response.documentId,
        email: response.email,
        telefono: response.phone,
        fotoUrl: response.profilePictureUrl,
        modalidad: response.studentProfile?.modality,
        turno: response.studentProfile?.schedule,
        edad: response.studentProfile?.age,
        ciclo: response.cycleEnrollments?.[0]?.cycle?.name || 'Sin ciclo asignado',
        direccion: response.address,
      };

      setProfileData(mappedData);
    } catch (err) {
      console.error('Error al cargar perfil:', err);
      setError(err.response?.data?.error || 'No se pudo cargar la información del perfil.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchProfileInfo();
  }, [fetchProfileInfo]);

  const toggleQrMaximize = () => setIsQrMaximized((prev) => !prev);

  if (loading) {
    return (
      <div className={styles.loaderContainer}>
        <div className={styles.spinner} />
        <p>Sincronizando datos académicos...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.errorContainer}>
        <p className={styles.inlineError}>{error}</p>
        <button type="button" onClick={fetchProfileInfo} className={styles.uploadBtn}>
          Reintentar
        </button>
      </div>
    );
  }

  if (!profileData) return null;

  return (
    <div className={styles.profileContainer}>
      <div className={styles.scrollableContent}>
        <section className={styles.profileHero}>
          <div className={styles.heroOverlay}>
            <div className={styles.avatarWrapper}>
              {profileData.fotoUrl ? (
                <img src={profileData.fotoUrl} alt="Foto de perfil" className={styles.avatarImg} />
              ) : (
                <UserCircle size={112} color="#94a3b8" strokeWidth={1.2} />
              )}
            </div>
            <div className={styles.heroText}>
              <span className={styles.studentBadge}>{profileData.ciclo}</span>
              <h2>
                {profileData.nombres} {profileData.apellidos}
              </h2>
              <p className={styles.heroDescription}>Estudiante de la Academia Aduni Vallejo</p>
            </div>
          </div>
        </section>

        <div className={styles.infoSection}>
          <div className={styles.infoGrid}>
            <div className={styles.infoCard}>
              <label>
                <Fingerprint size={13} /> DNI / Documento
              </label>
              <p className={styles.monoValue}>{profileData.dni}</p>
            </div>
            <div className={styles.infoCard}>
              <label>
                <Mail size={13} /> Correo Institucional
              </label>
              <p>{profileData.email || 'No asignado'}</p>
            </div>
            <div className={styles.infoCard}>
              <label>
                <Phone size={13} /> Teléfono
              </label>
              <p className={styles.monoValue}>{profileData.telefono || 'No registrado'}</p>
            </div>
            <div className={styles.infoCard}>
              <label>Modalidad</label>
              <p>{MODALITY_LABELS[profileData.modalidad] || profileData.modalidad?.replace('_', ' ') || 'No definida'}</p>
            </div>
            <div className={styles.infoCard}>
              <label>Turno</label>
              <p>{TURNO_LABELS[profileData.turno] || profileData.turno || 'No definido'}</p>
            </div>
            <div className={styles.infoCard}>
              <label>Edad</label>
              <p>{profileData.edad ? `${profileData.edad} años` : '—'}</p>
            </div>
            <div className={`${styles.infoCard} ${styles.fullWidth}`}>
              <label>
                <MapPin size={13} /> Dirección
              </label>
              <p>{profileData.direccion || 'Dirección no especificada'}</p>
            </div>
          </div>

          <div className={styles.qrCard}>
            <h4>Pase Digital de Asistencia</h4>
            <button
              type="button"
              className={styles.qrWrapper}
              onClick={toggleQrMaximize}
              aria-label="Ampliar código QR de asistencia"
            >
              <QRCodeSVG
                value={profileData.dni || '00000000'}
                size={148}
                level="H"
                includeMargin={false}
              />
              <div className={styles.qrOverlay}>
                <Maximize2 size={22} />
                <span>Ampliar</span>
              </div>
            </button>
            <p>Toca el código QR para ampliarlo al registrar tu ingreso</p>
          </div>
        </div>
      </div>

      {isQrMaximized && (
        <div
          className={styles.maximizedOverlay}
          onClick={toggleQrMaximize}
          role="dialog"
          aria-modal="true"
        >
          <div className={styles.maximizedContent} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={styles.closeMaxBtn}
              onClick={toggleQrMaximize}
              aria-label="Cerrar código QR"
            >
              <X size={22} />
            </button>
            <h3 className={styles.maximizedTitle}>Control de Asistencia</h3>
            <div className={styles.giantQr}>
              <QRCodeSVG
                value={profileData.dni || '00000000'}
                size={320}
                level="H"
                includeMargin={true}
              />
            </div>
            <div className={styles.maximizedDni}>DNI: {profileData.dni}</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PerfilModule;
