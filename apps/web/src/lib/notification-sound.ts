export type NotificationSoundId = "chime" | "bell" | "triple" | "soft" | "mute";

export const NOTIFICATION_SOUND_OPTIONS: {
  value: NotificationSoundId;
  label: string;
}[] = [
  { value: "chime", label: "Two-Tone Chime (Default)" },
  { value: "bell", label: "Service Bell" },
  { value: "triple", label: "Urgent Triple Beep" },
  { value: "soft", label: "Soft Ding" },
  { value: "mute", label: "Muted (Silent)" },
];

const STORAGE_KEY_PREFIX = "rv_notif_sound_";

export function getSavedNotificationSound(
  portal: "manager" | "kitchen",
): NotificationSoundId {
  if (typeof window === "undefined") return "chime";
  const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${portal}`);
  if (
    raw === "chime" ||
    raw === "bell" ||
    raw === "triple" ||
    raw === "soft" ||
    raw === "mute"
  ) {
    return raw;
  }
  return "chime";
}

export function saveNotificationSound(
  portal: "manager" | "kitchen",
  sound: NotificationSoundId,
): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${portal}`, sound);
  window.dispatchEvent(new Event("rv:sound-changed"));
}

export function playNotificationSound(sound: NotificationSoundId): void {
  if (typeof window === "undefined" || sound === "mute") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const scheduleTone = (
      freq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType,
      peakGain: number,
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + startOffset + duration,
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (sound === "chime") {
      scheduleTone(1046.5, 0, 0.28, "sine", 0.18);
      scheduleTone(1318.5, 0.12, 0.3, "sine", 0.18);
    } else if (sound === "bell") {
      scheduleTone(1567.98, 0, 0.55, "triangle", 0.22);
      scheduleTone(3135.96, 0, 0.35, "sine", 0.08);
    } else if (sound === "triple") {
      scheduleTone(880, 0, 0.14, "square", 0.1);
      scheduleTone(880, 0.18, 0.14, "square", 0.1);
      scheduleTone(1174.66, 0.36, 0.22, "square", 0.12);
    } else if (sound === "soft") {
      scheduleTone(587.33, 0, 0.35, "sine", 0.14);
    }
  } catch {
    // Ignore autoplay restriction before first user gesture
  }
}
