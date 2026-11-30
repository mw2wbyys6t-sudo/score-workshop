import { BAND_MEMBERS, type BandRole } from "./band";

export const VOICE_DISCLOSURE = "合成声线 · 非官方";

export interface VoiceOption {
  name: string;
  lang: string;
}

export interface PersonaVoiceCallbacks {
  onEnd?: () => void;
  onError?: () => void;
}

export interface PersonaSequenceCallbacks extends PersonaVoiceCallbacks {
  onRole?: (role: BandRole, index: number) => void;
}

let speechEpoch = 0;

function createPersonaUtterance(role: BandRole): SpeechSynthesisUtterance | null {
  const member = BAND_MEMBERS.find((candidate) => candidate.role === role);
  if (!member) return null;
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(member.persona.voice.line);
  const voice = selectPersonaVoice(synth.getVoices(), member.persona.voice.hints);
  if (voice) {
    utterance.voice = voice as SpeechSynthesisVoice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = "zh-CN";
  }
  utterance.rate = member.persona.voice.rate;
  utterance.pitch = member.persona.voice.pitch;
  utterance.volume = member.persona.voice.volume;
  return utterance;
}

export function selectPersonaVoice<T extends VoiceOption>(
  voices: readonly T[],
  hints: readonly string[],
): T | undefined {
  const normalized = voices.map((voice) => ({ voice, name: voice.name.toLowerCase(), lang: voice.lang.toLowerCase() }));
  for (const hint of hints) {
    const match = normalized.find((item) => item.name.includes(hint.toLowerCase()));
    if (match) return match.voice;
  }
  return normalized.find((item) => item.lang.startsWith("zh"))?.voice ?? voices[0];
}

export function hasSpeechSynthesis(): boolean {
  return typeof window !== "undefined"
    && "speechSynthesis" in window
    && typeof SpeechSynthesisUtterance !== "undefined";
}

export function cancelPersonaSpeech(): void {
  speechEpoch += 1;
  if (hasSpeechSynthesis()) window.speechSynthesis.cancel();
}

export function speakPersona(role: BandRole, callbacks: PersonaVoiceCallbacks = {}): boolean {
  if (!hasSpeechSynthesis()) return false;
  const epoch = ++speechEpoch;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = createPersonaUtterance(role);
  if (!utterance) return false;
  utterance.onend = () => { if (epoch === speechEpoch) callbacks.onEnd?.(); };
  utterance.onerror = () => { if (epoch === speechEpoch) callbacks.onError?.(); };
  synth.speak(utterance);
  return true;
}

export function speakPersonaSequence(
  roles: readonly BandRole[],
  callbacks: PersonaSequenceCallbacks = {},
  gapMs = 520,
): boolean {
  if (roles.length === 0 || !hasSpeechSynthesis()) return false;
  const epoch = ++speechEpoch;
  const synth = window.speechSynthesis;
  synth.cancel();
  let index = 0;

  const next = () => {
    if (epoch !== speechEpoch) return;
    if (index >= roles.length) {
      callbacks.onEnd?.();
      return;
    }
    const role = roles[index++]!;
    const utterance = createPersonaUtterance(role);
    if (!utterance) {
      callbacks.onError?.();
      return;
    }
    callbacks.onRole?.(role, index - 1);
    utterance.onend = () => {
      if (epoch !== speechEpoch) return;
      window.setTimeout(next, gapMs);
    };
    utterance.onerror = () => {
      if (epoch === speechEpoch) callbacks.onError?.();
    };
    synth.speak(utterance);
  };

  next();
  return true;
}
