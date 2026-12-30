let audio: AudioContext | null = null;

/** Browsers only allow audio after a gesture; call once from any click. */
export function unlockSound() {
  if (typeof window === 'undefined') return;
  audio ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  void audio.resume();
}

export function chime(urgent = false) {
  try {
    navigator.vibrate?.(urgent ? [180, 80, 180] : 90);
    if (!audio || audio.state !== 'running') return;
    const notes = urgent ? [880, 1175, 880, 1175] : [660, 990];
    notes.forEach((f, i) => {
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      const at = audio!.currentTime + i * 0.16;
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
      o.connect(g).connect(audio!.destination);
      o.start(at);
      o.stop(at + 0.16);
    });
  } catch { /* sound is a bonus */ }
}
