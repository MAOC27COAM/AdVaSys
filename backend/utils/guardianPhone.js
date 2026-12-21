/**
 * Validación y normalización de celular de apoderado (Perú) — V1 manual.
 * Regla: 9 dígitos, inicia en 9. Normaliza a E.164 (+51) y JID WhatsApp.
 * Masiva: NO bloquea, marca advertencia (whatsappCoverage).
 */

const GUARDIAN_PE_REGEX = /^9\d{8}$/;

const trimToNullLocal = (value) => {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().replace(/[\s-]/g, '');
  return normalized === '' ? null : normalized;
};

const normalizeGuardianPhonePE = (value) => {
  const normalized = trimToNullLocal(value);
  if (!normalized) return null;
  // Acepta 9 dígitos o con prefijo 51/+51
  let digits = normalized.replace(/^\+/, '');
  if (digits.startsWith('51') && digits.length === 11) {
    digits = digits.slice(2);
  }
  return digits;
};

const validateGuardianPhonePE = (value, { required = true } = {}) => {
  const digits = normalizeGuardianPhonePE(value);
  if (!digits) {
    if (required) {
      throw new Error('El celular del apoderado es obligatorio (9 dígitos, empieza en 9).');
    }
    return null;
  }
  if (!GUARDIAN_PE_REGEX.test(digits)) {
    throw new Error('El celular del apoderado debe tener 9 dígitos y empezar en 9.');
  }
  return digits;
};

const toE164PE = (digits9) => (digits9 ? `+51${digits9}` : null);

const toWhatsappJid = (digits9) => (digits9 ? `51${digits9}@s.whatsapp.net` : null);

/**
 * Evalúa cobertura sin lanzar: { digits, e164, jid, valid, reason }
 * Usado por matrícula masiva (advertencia) y auditoría.
 */
const evaluateGuardianCoverage = (value) => {
  const digits = normalizeGuardianPhonePE(value);
  if (!digits) {
    return { digits: null, e164: null, jid: null, valid: false, reason: 'SIN_NUMERO' };
  }
  if (!GUARDIAN_PE_REGEX.test(digits)) {
    return { digits, e164: null, jid: null, valid: false, reason: 'FORMATO_INVALIDO' };
  }
  return { digits, e164: toE164PE(digits), jid: toWhatsappJid(digits), valid: true, reason: 'OK' };
};

module.exports = {
  GUARDIAN_PE_REGEX,
  normalizeGuardianPhonePE,
  validateGuardianPhonePE,
  toE164PE,
  toWhatsappJid,
  evaluateGuardianCoverage,
};
