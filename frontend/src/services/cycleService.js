import api from './api';

export const cycleService = {
  getAllCycles: async () => {
    const response = await api.get('/cycles');
    return response.data;
  },
  getCycleById: async (cycleId) => {
    const response = await api.get(`/cycles/${cycleId}`);
    return response.data;
  },
  createCycle: async (payload) => {
    const response = await api.post('/cycles', payload);
    return response.data;
  },
};
