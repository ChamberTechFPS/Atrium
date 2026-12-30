let audio: AudioContext | undefined;
let playing = 0;

/** Plays one tone. `shape` sets how its pitch and volume move from its start on. */
export function playTone(
  seconds: number,
  shape: (pitch: AudioParam, volume: AudioParam, start: number) => void,
  delay = 0,
) {
  try {
    const context = (audio ??= new AudioContext());
    void context.resume().catch(() => {});
    const tone = context.createOscillator();
    const volume = context.createGain();
    const start = context.currentTime + delay;
    shape(tone.frequency, volume.gain, start);
    tone.connect(volume).connect(context.destination);
    playing++;
    // An idle audio context keeps the sound device awake.
    tone.onended = () => {
      if (!--playing) void context.suspend().catch(() => {});
    };
    tone.start(start);
    tone.stop(start + seconds);
  } catch {
    // No sound output. Everything a tone says is on the page too.
  }
}
