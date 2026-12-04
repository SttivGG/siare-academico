let context;
const notes = { correct:[523,659,784], wrong:[349,262], win:[523,659,784,1047], click:[440] };

export function playSound(kind, enabled) {
  if (!enabled || !window.AudioContext) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => {});
    for (const [index, frequency] of notes[kind].entries()) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const at = context.currentTime + index * .075;
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.001, at);
      gain.gain.exponentialRampToValueAtTime(.055, at + .015);
      gain.gain.exponentialRampToValueAtTime(.001, at + .14);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + .15);
    }
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
  }
}
