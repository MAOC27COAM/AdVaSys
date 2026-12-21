let audioContext = null;

export const playAttendanceBeep = (estadoCobro = 'PUNTUAL', preferences = {}) => {
  const isDebtAlert = estadoCobro === 'TOCA_COBRAR' && preferences.debtSoundEnabled !== false;
  if (isDebtAlert && preferences.debtSoundUrl) {
    const audio = new Audio(preferences.debtSoundUrl);
    audio.play().catch(() => playTone(true));
    return;
  }
  playTone(isDebtAlert);
};

const playTone = (isDue) => {
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextCtor) {
    return;
  }

  if (!audioContext) {
    audioContext = new AudioContextCtor();
  }

  if (audioContext.state === 'suspended') {
    audioContext.resume().catch(() => {});
  }

  const frequencies = isDue ? [440, 440] : [880];
  frequencies.forEach((frequency, index) => {
    const startAt = audioContext.currentTime + index * 0.18;
    const duration = isDue ? 0.12 : 0.2;
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gainNode.gain.setValueAtTime(0.0001, startAt);
    gainNode.gain.exponentialRampToValueAtTime(0.6, startAt + 0.015);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration);
  });
};
