/*
 * Sound and vibration behind one interface. The browser uses what it has; the
 * Android app can put native channels and system haptics in its place.
 *
 * Touching the interface never makes a sound: sounds only bring news. Where
 * there is no vibration (iPhone, desktop) every moment is also said on screen.
 */

export type SoundName = 'sighting' | 'held' | 'home';

export type HapticName =
  | 'tick' // one step of a slider
  | 'tap' // a decision, or undoing it
  | 'success' // published, contact shown, home again
  | 'error' // something could not be sent
  | 'sighting' // news: there is a sighting
  | 'held'; // news: somebody has the animal

export interface Feedback {
  play: (sound: SoundName) => void;
  /** Called on the tap that will end in a sound, which may come after the network. */
  prime?: () => void;
  vibrate: (haptic: HapticName) => void;
}

/** Milliseconds on and off, as `navigator.vibrate` takes them. */
export const HAPTIC_PATTERNS: Record<HapticName, number[]> = {
  tick: [8],
  tap: [14],
  success: [18, 60, 28],
  error: [30, 50, 30],
  sighting: [40, 90, 40],
  held: [40, 80, 40, 80, 70],
};

export interface Note {
  from: number;
  to: number;
  /** Seconds after the sound starts. */
  at: number;
  length: number;
  peak: number;
  attack: number;
}

const note = (hz: number, at: number, length: number, peak: number, attack = 0.02): Note => ({
  from: hz,
  to: hz,
  at,
  length,
  peak,
  attack,
});

// A whistle, which is how a dog is called in any street. Notes of A major.
export const SOUNDS: Record<SoundName, Note[]> = {
  // Goes up: "look at this".
  sighting: [note(659, 0, 0.2, 0.28), note(880, 0.15, 0.3, 0.3)],
  // One note more, and livelier.
  held: [note(659, 0, 0.17, 0.3), note(880, 0.12, 0.18, 0.32), note(1109, 0.24, 0.46, 0.35)],
  // Comes down and rests.
  home: [
    note(659, 0, 0.26, 0.2, 0.03),
    note(554, 0.18, 0.28, 0.2, 0.03),
    note(440, 0.36, 0.84, 0.22, 0.03),
    note(659, 0.36, 0.8, 0.09, 0.05),
  ],
};

/** Draws one whistled note. Also works on an `OfflineAudioContext`. */
export function whistle(context: BaseAudioContext, tone: Note, start: number): void {
  const { from, to, length, peak, attack } = tone;
  const t = start + tone.at;
  const output = context.createGain();
  output.gain.setValueAtTime(0, t);
  output.gain.linearRampToValueAtTime(peak, t + attack);
  output.gain.setValueAtTime(peak, t + length * 0.35);
  output.gain.exponentialRampToValueAtTime(0.001, t + length);
  output.connect(context.destination);

  // The fundamental and a faint second harmonic, both sliding up into the note.
  for (const [multiple, level] of [
    [1, 1],
    [2, 0.16],
  ] as const) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    gain.gain.value = level;
    oscillator.frequency.setValueAtTime(from * multiple * 0.94, t);
    oscillator.frequency.exponentialRampToValueAtTime(from * multiple, t + 0.05);
    if (to !== from) {
      oscillator.frequency.setValueAtTime(from * multiple, t + length * 0.45);
      oscillator.frequency.exponentialRampToValueAtTime(to * multiple, t + length * 0.8);
    }
    oscillator.connect(gain).connect(output);
    oscillator.start(t);
    oscillator.stop(t + length + 0.02);
  }
}

interface Settings {
  sound?: () => boolean;
  haptics?: () => boolean;
}

export function webFeedback({ sound = () => true, haptics = () => true }: Settings = {}): Feedback {
  let context: AudioContext | undefined;

  const wake = (): AudioContext | undefined => {
    if (!sound() || typeof AudioContext === 'undefined') return undefined;
    // On iPhone, "ambient" obeys the silent switch.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    context ??= new AudioContext();
    // Before any gesture the browser keeps it suspended: then there is silence.
    void context.resume().catch(() => undefined);
    return context;
  };

  return {
    prime: () => void wake(),
    play(name) {
      const context = wake();
      if (!context) return;
      const start = context.currentTime + 0.03;
      for (const tone of SOUNDS[name]) whistle(context, tone, start);
    },
    vibrate(name) {
      if (!haptics() || typeof navigator.vibrate !== 'function') return;
      // A laptop may claim it can; only a touch screen is worth asking.
      if (!window.matchMedia('(pointer: coarse)').matches) return;
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      navigator.vibrate(HAPTIC_PATTERNS[name]);
    },
  };
}
