import { AppSettings, DiscoveryEntry } from '../types';

const DISCOVERIES_KEY = 'frogseek_discoveries_v1';
const SETTINGS_KEY = 'frogseek_settings_v1';
const GAME_BEST_KEY = 'frogseek_game_best_v1';

export function loadDiscoveries(): Record<string, DiscoveryEntry> {
  try {
    const raw = localStorage.getItem(DISCOVERIES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function recordDiscovery(
  frogId: string,
  via: 'photo' | 'audio' | 'manual'
): { entries: Record<string, DiscoveryEntry>; isNew: boolean } {
  const entries = loadDiscoveries();
  const existing = entries[frogId];
  const isNew = !existing;
  entries[frogId] = {
    frogId,
    firstFoundAt: existing ? existing.firstFoundAt : Date.now(),
    count: existing ? existing.count + 1 : 1,
    via: existing ? existing.via : via,
  };
  try {
    localStorage.setItem(DISCOVERIES_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors
  }
  return { entries, isNew };
}

export function clearDiscoveries(): void {
  localStorage.removeItem(DISCOVERIES_KEY);
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : '',
        autoPlayAfterIdentify:
          typeof parsed.autoPlayAfterIdentify === 'boolean' ? parsed.autoPlayAfterIdentify : true,
      };
    }
  } catch {
    // ignore
  }
  return {
    geminiApiKey: '',
    autoPlayAfterIdentify: true,
  };
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadGameBest(): number {
  try {
    return Number(localStorage.getItem(GAME_BEST_KEY) || '0') || 0;
  } catch {
    return 0;
  }
}

export function saveGameBest(score: number): void {
  try {
    localStorage.setItem(GAME_BEST_KEY, String(score));
  } catch {
    // ignore
  }
}

// Gentle cheerful synthesized chime for kid-friendly discovery / correct match
export function playFeedbackTone(kind: 'success' | 'tryagain'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = kind === 'success' ? [523.25, 659.25, 783.99, 1046.5] : [330, 261.63];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'success' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.25);
    });
    setTimeout(() => ctx.close().catch(() => {}), 900);
  } catch {
    // ignore audio context restrictions
  }
}
