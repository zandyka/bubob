/**
 * Minimal Web Audio API harmonic chimes — zero external audio files.
 */
function playTone(freq: number, startOffsetSec: number, durationSec: number, gainPeak: number): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffsetSec);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffsetSec);
    gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffsetSec + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffsetSec + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffsetSec);
    osc.stop(ctx.currentTime + startOffsetSec + durationSec + 0.05);
    setTimeout(() => void ctx.close(), (startOffsetSec + durationSec + 0.2) * 1000);
  } catch {
    // Ignore autoplay or headless audio restrictions
  }
}

export function playCompletionChime(): void {
  playTone(587.33, 0, 0.22, 0.08); // D5
  playTone(880.0, 0.11, 0.32, 0.07); // A5
}

export function playApprovalPing(): void {
  playTone(698.46, 0, 0.14, 0.07); // F5
  playTone(698.46, 0.18, 0.16, 0.07); // F5 double tap
}
