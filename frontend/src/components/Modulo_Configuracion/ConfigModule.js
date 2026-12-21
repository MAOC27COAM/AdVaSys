import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  MessageCircle,
  QrCode,
  Phone,
  Users,
  Send,
  Trash2,
  RefreshCw,
  Clock,
  BadgeCheck,
  AlertTriangle,
  Settings2,
  AudioLines,
  Upload,
} from 'lucide-react';
import { configService } from '../../services/configService';
import styles from './ConfigModule.module.css';

const TABS = [
  { id: 'sender', label: 'Emisor y sesión', icon: QrCode },
  { id: 'contacts', label: 'Apoderados', icon: Users },
  { id: 'logs', label: 'Envíos', icon: Send },
];

const isAllowed = (role) => role === 'admin' || role === 'kami';

const SESSION_META = {
  OPEN: { label: 'Sesión abierta', className: 'pillOpen', icon: BadgeCheck },
  AWAITING_QR: { label: 'Esperando escaneo QR', className: 'pillWarn', icon: QrCode },
  AWAITING_PAIRING: { label: 'Esperando pairing-code', className: 'pillWarn', icon: Phone },
  DOWN: { label: 'Sesión caída / no vinculada', className: 'pillDown', icon: AlertTriangle },
};

const LOG_META = {
  ENVIADO: 'badgeOk',
  PENDIENTE: 'badgeWarn',
  DIFERIDO: 'badgeInfo',
  FALLIDO: 'badgeErr',
};

function ConfigModule({ userRole: userRoleProp }) {
  const outlet = useOutletContext() || {};
  const userRole = userRoleProp || outlet.userRole;
  const [tab, setTab] = useState('sender');
  const [mainSection, setMainSection] = useState('whatsapp');
  const [settings, setSettings] = useState(null);
  const [senders, setSenders] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [logs, setLogs] = useState([]);
  const [senderForm, setSenderForm] = useState({ label: 'Principal', phoneE164: '', active: true });
  const [session, setSession] = useState(null);
  const [sessionError, setSessionError] = useState('');
  const [pairingPhone, setPairingPhone] = useState('');
  const [linkPhone, setLinkPhone] = useState('');
  const [linking, setLinking] = useState(false);
  const [msg, setMsg] = useState(null);
  const [msgError, setMsgError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadingSound, setUploadingSound] = useState(false);

  const flash = (text, isErr = false) => {
    setMsg(text);
    setMsgError(isErr);
  };

  useEffect(() => {
    if (!isAllowed(userRole)) return;
    setLoading(true);
    Promise.all([
      configService.getSettings().catch((e) => { flash(String(e?.response?.data?.error || e.message), true); return null; }),
      configService.getSenders().catch(() => []),
    ]).then(([s, list]) => {
      if (s) setSettings(s);
      setSenders(list || []);
      setLoading(false);
    });
  }, [userRole]);

  // Polling de sesión solo en pestaña emisor (QR expira en 60s)
  useEffect(() => {
    if (!isAllowed(userRole) || mainSection !== 'whatsapp' || tab !== 'sender') return undefined;
    let alive = true;
    const poll = () => {
      configService.getSession()
        .then((s) => {
          if (!alive) return;
          setSession(s);
          setSessionError('');
        })
        .catch((e) => {
          if (alive) setSessionError(String(e?.response?.data?.error || e.message || 'No se pudo consultar la sesión.'));
        });
    };
    poll();
    const id = setInterval(poll, 4000);
    return () => { alive = false; clearInterval(id); };
  }, [tab, userRole, mainSection]);

  useEffect(() => {
    if (!isAllowed(userRole) || mainSection !== 'whatsapp') return;
    if (tab === 'contacts') configService.getContacts().then(setContacts).catch(() => {});
    if (tab === 'logs') configService.getLogs().then(setLogs).catch(() => {});
  }, [tab, userRole, mainSection]);

  if (!isAllowed(userRole)) {
    return (
      <div className={styles.noAccess}>
        <AlertTriangle size={40} />
        <p>Acceso denegado. Solo admin/kami.</p>
      </div>
    );
  }

  const saveSettings = async () => {
    setSaving(true);
    try {
      const next = await configService.saveSettings(settings);
      setSettings(next);
      flash('Configuración guardada.');
    } catch (e) {
      flash(String(e?.response?.data?.error || e.message), true);
    } finally {
      setSaving(false);
    }
  };

  const uploadSound = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const allowedTypes = ['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/ogg', 'audio/webm'];
    if (!allowedTypes.includes(file.type)) {
      flash('Formato no permitido. Selecciona un archivo WAV, MP3, OGG o WEBM.', true);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      flash('El audio no puede superar 5 MB.', true);
      return;
    }
    const durationIsAllowed = await new Promise((resolve) => {
      const previewUrl = URL.createObjectURL(file);
      const audio = new Audio();
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        const allowed = Number.isFinite(audio.duration) && audio.duration <= 15;
        URL.revokeObjectURL(previewUrl);
        resolve(allowed);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(previewUrl);
        resolve(false);
      };
      audio.src = previewUrl;
    });
    if (!durationIsAllowed) {
      flash('El audio debe poder reproducirse y durar como máximo 15 segundos.', true);
      return;
    }
    const formData = new FormData();
    formData.append('sound', file);
    setUploadingSound(true);
    try {
      const result = await configService.uploadAttendanceSound(formData);
      setSettings((current) => ({ ...current, ATTENDANCE_DEBT_SOUND_URL: result.soundUrl }));
      flash('Sonido de alerta cargado y guardado.');
    } catch (error) {
      flash(String(error?.response?.data?.error || error.message || 'No se pudo cargar el audio.'), true);
    } finally {
      setUploadingSound(false);
    }
  };

  const saveSender = async (ev) => {
    ev.preventDefault();
    try {
      await configService.saveSender(senderForm);
      setSenders(await configService.getSenders());
      setPairingPhone(senderForm.phoneE164);
      flash('Número emisor guardado. Para generar un QR, inicia “Vincular nuevo número”.');
    } catch (e) {
      flash(String(e?.response?.data?.error || e.message), true);
    }
  };

  const requestPairing = async (ev) => {
    ev.preventDefault();
    try {
      const r = await configService.requestPairingCode(pairingPhone);
      flash(`Código solicitado para ${r.phoneE164}. Aparecerá abajo en ~5s: ingrésalo en WhatsApp > Dispositivos vinculados.`);
    } catch (e) {
      flash(String(e?.response?.data?.error || e.message), true);
    }
  };

  const requestLink = async (ev) => {
    ev.preventDefault();
    if (!window.confirm(`¿Vincular el ${linkPhone}? La sesión actual se cerrará y deberás escanear el QR nuevo con ese número.`)) return;
    setLinking(true);
    try {
      const r = await configService.requestLink(linkPhone, senderForm.label || 'Principal');
      setSenders(await configService.getSenders());
      flash(`Vinculación iniciada para ${r.phoneE164}. Escanea el QR de abajo con ese número.`);
    } catch (e) {
      flash(String(e?.response?.data?.error || e.message), true);
    } finally {
      setLinking(false);
    }
  };

  const cancelLink = async () => {
    try {
      await configService.cancelLink();
      flash('Vinculación cancelada. La sesión anterior sigue su curso normal.');
    } catch (e) {
      flash(String(e?.response?.data?.error || e.message), true);
    }
  };

  const deleteSender = async (s) => {
    if (!window.confirm(`¿Eliminar el emisor ${s.label} ${s.phoneE164}? Se limpiará la sesión y se pausarán los envíos.`)) return;
    try {
      await configService.deleteSender(s.id);
      setSenders(await configService.getSenders());
      setSettings(await configService.getSettings());
      flash('Emisor eliminado. Sesión limpiada y envíos pausados: registra el reemplazo y vincúlalo.');
    } catch (e) {
      flash(String(e?.response?.data?.error || e.message), true);
    }
  };

  const sessionMeta = SESSION_META[session?.status] || SESSION_META.DOWN;
  const SessionIcon = sessionMeta.icon;
  const hasQr = Boolean(session?.qr && !session?.qrExpired);

  return (
    <div className={styles.panel}>
      <h1 className={styles.title}>
        <Settings2 size={26} />
        Configuración
      </h1>

      <div className={styles.sectionTabs}>
        <button type="button" className={mainSection === 'whatsapp' ? styles.sectionTabActive : styles.sectionTab} onClick={() => setMainSection('whatsapp')}>
          <MessageCircle size={17} /> WhatsApp
        </button>
        <button type="button" className={mainSection === 'attendance' ? styles.sectionTabActive : styles.sectionTab} onClick={() => setMainSection('attendance')}>
          <AudioLines size={17} /> Asistencia
        </button>
      </div>

      {mainSection === 'attendance' ? (
        <>
          {msg && (
            <div className={msgError ? styles.errorBanner : styles.successBanner}>
              {msgError ? <AlertTriangle size={18} /> : <BadgeCheck size={18} />}
              <span>{msg}</span>
            </div>
          )}
          <section className={styles.card}>
            <div className={styles.cardHeader}><AudioLines size={20} /><h2>Sonido de alerta por deuda</h2></div>
            <p className={styles.cardDesc}>Controla el sonido diferenciado cuando se registra asistencia de un estudiante con estado “Toca cobrar”. El sonido estándar de asistencia se mantiene.</p>
            <label className={styles.settingToggle}>
              <input
                type="checkbox"
                checked={settings?.ATTENDANCE_DEBT_SOUND_ENABLED !== 'false'}
                onChange={(event) => setSettings((current) => ({ ...current, ATTENDANCE_DEBT_SOUND_ENABLED: String(event.target.checked) }))}
                disabled={loading || saving}
              />
              Activar sonido de alerta por deuda
            </label>
            <div className={styles.soundUpload}>
              <label htmlFor="attendance-sound-upload">Sonido personalizado (WAV, MP3, OGG o WEBM; máximo 5 MB y 15 segundos)</label>
              <input id="attendance-sound-upload" type="file" accept="audio/wav,audio/x-wav,audio/mpeg,audio/ogg,audio/webm" onChange={uploadSound} disabled={loading || saving || uploadingSound || !settings} />
              {uploadingSound && <p className={styles.muted}>Cargando sonido…</p>}
              {settings?.ATTENDANCE_DEBT_SOUND_URL ? (
                <>
                  <audio className={styles.audioPreview} controls preload="none" src={settings.ATTENDANCE_DEBT_SOUND_URL}>Tu navegador no puede reproducir este audio.</audio>
                  <button type="button" className={styles.btnSecondary} disabled={saving} onClick={() => setSettings((current) => ({ ...current, ATTENDANCE_DEBT_SOUND_URL: '' }))}>Usar sonido predeterminado</button>
                </>
              ) : (
                <p className={styles.hint}>Se usan los tonos predeterminados actuales del sistema.</p>
              )}
            </div>
            <button type="button" className={styles.btnPrimary} onClick={saveSettings} disabled={loading || saving || !settings}>
              {saving ? 'Guardando…' : 'Guardar configuración de asistencia'}
            </button>
          </section>
        </>
      ) : (
        <>

      {msg && (
        <div className={msgError ? styles.errorBanner : styles.successBanner}>
          {msgError ? <AlertTriangle size={18} /> : <BadgeCheck size={18} />}
          <span>{msg}</span>
        </div>
      )}

      <div className={styles.tabs}>
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              className={tab === t.id ? `${styles.tabBtn} ${styles.tabActive}` : styles.tabBtn}
              onClick={() => setTab(t.id)}
            >
              <Icon size={17} />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading && tab === 'sender' && <div className={styles.card}><p className={styles.muted}>Cargando configuración…</p></div>}

      {!loading && tab === 'sender' && (
        <div className={styles.grid}>
          {/* Vincular nuevo número (flujo principal) */}
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <Phone size={20} />
              <h2>Vincular nuevo número</h2>
            </div>
            <p className={styles.cardDesc}>
              Sesión actual: <strong>{session?.linkedPhone ? `+${session.linkedPhone}` : senders.find((s) => s.active)?.phoneE164 || 'ninguna'}</strong>
              {session?.status === 'OPEN' ? ' (abierta)' : ' (no vinculada)'}. La sesión vigente sigue intacta
              hasta que confirmes aquí.
            </p>
            <form onSubmit={requestLink} className={styles.formRow}>
              <div className={styles.field}>
                <label htmlFor="linkPhone">Número a vincular</label>
                <input
                  id="linkPhone"
                  placeholder="9xxxxxxxx"
                  inputMode="numeric"
                  maxLength={9}
                  value={linkPhone}
                  onChange={(e) => setLinkPhone(e.target.value.replace(/\D/g, '').slice(0, 9))}
                />
              </div>
              <button type="submit" className={styles.btnPrimary} disabled={linking || linkPhone.length !== 9}>
                {linking ? 'Solicitando…' : 'Vincular'}
              </button>
              {session?.linkRequested && (
                <button type="button" className={styles.btnSecondary} onClick={cancelLink}>
                  Cancelar
                </button>
              )}
            </form>
            {session?.linkRequested && (
              <p className={styles.okLine}>
                <QrCode size={17} /> Vinculando +{session.linkPhone}… escanea el QR de la tarjeta de sesión con ese número.
              </p>
            )}
            {session?.linkWarning && (
              <div className={styles.errorBanner}><AlertTriangle size={18} /><span>{session.linkWarning}</span></div>
            )}
            <p className={styles.hint}>Al confirmar, la sesión anterior se cierra y se genera QR fresco. Si el QR expira, se regenera solo.</p>
          </section>

          {/* Estado de sesión */}
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <QrCode size={20} />
              <h2>Vinculación de sesión</h2>
              <span className={`${styles.pill} ${styles[sessionMeta.className]}`}>
                <SessionIcon size={15} />
                {session ? sessionMeta.label : 'cargando…'}
              </span>
            </div>

            {sessionError && (
              <div className={styles.errorBanner}>
                <AlertTriangle size={18} />
                <span>No se pudo consultar el estado de WhatsApp: {sessionError}</span>
              </div>
            )}

            {session?.status === 'OPEN' && (
              <p className={styles.okLine}>
                <BadgeCheck size={17} /> Sesión abierta. Los envíos PENDIENTE fluirán vía wa-service.
              </p>
            )}

            {hasQr ? (
              <div className={styles.qrBox}>
                <div className={styles.qrFrame}>
                  <QRCodeSVG value={session.qr} size={210} />
                </div>
                <div>
                  <p className={styles.qrTitle}>
                    {session?.linkRequested
                      ? `Escanea con el +${session.linkPhone}`
                      : 'Escanea con el WhatsApp del número desechable'}
                  </p>
                  <p className={styles.hint}>QR válido ~60s (hace {session.qrAgeSec ?? '?'}s). Se refresca solo cada 4s.</p>
                </div>
              </div>
            ) : (
              session && session.status !== 'OPEN' && (
                <p className={styles.hint}>Sin QR activo. Si wa-service está corriendo, el QR aparece aquí al generarse (o usa pairing-code abajo).</p>
              )
            )}

            <form onSubmit={requestPairing} className={styles.formRow}>
              <div className={styles.field}>
                <label htmlFor="pairingPhone">Pairing-code (ideal si el celular está lejos)</label>
                <input
                  id="pairingPhone"
                  placeholder="+519xxxxxxxx"
                  value={pairingPhone}
                  onChange={(e) => setPairingPhone(e.target.value)}
                />
              </div>
              <button type="submit" className={styles.btnSecondary}>Solicitar código</button>
            </form>

            {session?.pairingCode && (
              <div className={styles.codeBox}>
                <span>Código para {session.pairingPhone}:</span>
                <strong>{session.pairingCode}</strong>
                <small>WhatsApp → Dispositivos vinculados → Vincular con código. Válido pocos minutos.</small>
              </div>
            )}
            {session?.pairingError && (
              <p className={styles.errorBanner}>Pairing falló: {session.pairingError}</p>
            )}

            <p className={styles.hint}>
              Seguridad: el QR/código es secreto total (quien lo usa secuestra la sesión). Solo visible para
              admin/kami, un solo uso, expira en ~60s.
            </p>
          </section>

          {/* Emisores */}
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <Phone size={20} />
              <h2>Números emisores</h2>
            </div>
            <p className={styles.cardDesc}>
              Usa líneas <strong>desechables</strong>, nunca la institucional. Ante ban: registra el reemplazo,
              vincúlalo y recaptura (los apoderados deben escribir al número nuevo).
            </p>
            <form onSubmit={saveSender} className={styles.formRow}>
              <div className={styles.field}>
                <label htmlFor="senderLabel">Etiqueta</label>
                <input id="senderLabel" placeholder="Principal" value={senderForm.label} onChange={(e) => setSenderForm({ ...senderForm, label: e.target.value })} />
              </div>
              <div className={styles.field}>
                <label htmlFor="senderPhone">Número</label>
                <input id="senderPhone" placeholder="+519xxxxxxxx" value={senderForm.phoneE164} onChange={(e) => setSenderForm({ ...senderForm, phoneE164: e.target.value })} />
              </div>
              <button type="submit" className={styles.btnPrimary}>Guardar emisor</button>
            </form>
            {senders.length === 0 ? (
              <p className={styles.muted}>Sin emisores registrados. Guarda el primero arriba.</p>
            ) : (
              <ul className={styles.senderList}>
                {senders.map((s) => (
                  <li key={s.id} className={styles.senderItem}>
                    <div>
                      <strong>{s.label}</strong>
                      <span className={styles.muted}> · {s.phoneE164}</span>
                      {s.active && <span className={`${styles.pill} ${styles.pillOpen}`}>activo</span>}
                    </div>
                    <button type="button" className={styles.btnDangerGhost} onClick={() => deleteSender(s)}>
                      <Trash2 size={15} /> Eliminar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Ajustes */}
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <Clock size={20} />
              <h2>Ajustes de envío</h2>
            </div>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={settings?.WA_ENABLED === 'true'}
                onChange={(e) => setSettings({ ...settings, WA_ENABLED: e.target.checked ? 'true' : 'false' })}
              />
              Envíos activados <span className={styles.muted}>(warm-up 30/día la primera semana)</span>
            </label>
            <div className={styles.formRow}>
              <div className={styles.field}>
                <label htmlFor="quietStart">Silencio desde</label>
                <input id="quietStart" value={settings?.WA_QUIET_START || ''} onChange={(e) => setSettings({ ...settings, WA_QUIET_START: e.target.value })} placeholder="21:00" />
              </div>
              <div className={styles.field}>
                <label htmlFor="quietEnd">Silencio hasta</label>
                <input id="quietEnd" value={settings?.WA_QUIET_END || ''} onChange={(e) => setSettings({ ...settings, WA_QUIET_END: e.target.value })} placeholder="07:00" />
              </div>
              <button type="button" className={styles.btnPrimary} onClick={saveSettings} disabled={saving}>
                {saving ? 'Guardando…' : 'Guardar ajustes'}
              </button>
            </div>
            <p className={styles.hint}>Los mensajes en horario silencioso quedan DIFERIDO y se envían a las 07:00. Un mensaje por apoderado aunque tenga varios hijos.</p>
          </section>
        </div>
      )}

      {tab === 'contacts' && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <Users size={20} />
            <h2>Apoderados vinculados ({contacts.length})</h2>
          </div>
          {contacts.length === 0 ? (
            <p className={styles.muted}>Sin vínculos. Se crean al matricular con celular válido + autorización.</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Apoderado</th><th>Alumno</th><th>Estado</th><th>Acción</th></tr></thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id}>
                      <td className={styles.mono}>{c.phoneE164}</td>
                      <td>{c.student?.firstName} {c.student?.lastName} <span className={styles.muted}>({c.student?.documentId})</span></td>
                      <td>
                        {c.optOutAt
                          ? <span className={`${styles.pill} ${styles.pillErr}`}>OPT-OUT</span>
                          : <span className={`${styles.pill} ${styles.pillOpen}`}>vinculado</span>}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.btnDangerGhost}
                          onClick={async () => {
                            await configService.setOptOut(c.id, !c.optOutAt);
                            setContacts(await configService.getContacts());
                          }}
                        >
                          {c.optOutAt ? 'Reactivar' : 'Dar de baja'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'logs' && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <Send size={20} />
            <h2>Historial de envíos</h2>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => configService.getLogs().then(setLogs).catch(() => {})}
            >
              <RefreshCw size={15} /> Actualizar
            </button>
          </div>
          {logs.length === 0 ? (
            <p className={styles.muted}>Sin envíos aún. Marca una asistencia para generar el primero.</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Fecha</th><th>Tipo</th><th>Teléfono</th><th>Estado</th><th>Intentos</th><th>Acción</th></tr></thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td>{new Date(l.createdAt).toLocaleString('es-PE')}</td>
                      <td>{l.tipo}</td>
                      <td className={styles.mono}>{l.phoneE164}</td>
                      <td><span className={`${styles.pill} ${styles[LOG_META[l.estado] || 'pillWarn']}`}>{l.estado}</span></td>
                      <td>{l.intentos}</td>
                      <td>
                        {l.estado === 'FALLIDO' && (
                          <button
                            type="button"
                            className={styles.btnSecondary}
                            onClick={async () => {
                              await configService.retryLog(l.id);
                              setLogs(await configService.getLogs());
                            }}
                          >
                            <RefreshCw size={14} /> Reintentar
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
        </>
      )}
    </div>
  );
}

export default ConfigModule;
