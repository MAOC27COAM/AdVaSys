import api from './api';

export const configService = {
  getSettings: async () => (await api.get('/config/whatsapp')).data,
  saveSettings: async (patch) => (await api.put('/config/whatsapp', patch)).data,
  uploadAttendanceSound: async (formData) =>
    (await api.post('/config/attendance/sound', formData, { headers: { 'Content-Type': undefined } })).data,
  getSenders: async () => (await api.get('/config/whatsapp/senders')).data,
  saveSender: async (payload) => (await api.post('/config/whatsapp/senders', payload)).data,
  deleteSender: async (id) => (await api.delete(`/config/whatsapp/senders/${id}`)).data,
  getContacts: async (params) => (await api.get('/config/whatsapp/contacts', { params })).data,
  setOptOut: async (id, optOut = true) =>
    (await api.patch(`/config/whatsapp/contacts/${id}/opt-out`, { optOut })).data,
  getLogs: async (params) => (await api.get('/config/whatsapp/logs', { params })).data,
  retryLog: async (id) => (await api.post(`/config/whatsapp/logs/${id}/retry`)).data,
  getSession: async () => (await api.get('/config/whatsapp/session')).data,
  requestPairingCode: async (phoneE164) =>
    (await api.post('/config/whatsapp/session/pairing-code', { phoneE164 })).data,
  requestLink: async (phoneE164, label) =>
    (await api.post('/config/whatsapp/session/link', { phoneE164, label })).data,
  cancelLink: async () => (await api.post('/config/whatsapp/session/link/cancel')).data,
};
