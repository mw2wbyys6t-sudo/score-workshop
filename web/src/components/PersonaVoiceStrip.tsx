import { useEffect, useRef, useState } from "react";
import { BAND_LINEUP, type BandRole } from "../lib/band";
import { cancelPersonaSpeech, hasSpeechSynthesis, speakPersona, speakPersonaSequence, VOICE_DISCLOSURE } from "../lib/personaVoice";

export default function PersonaVoiceStrip() {
  const [speaking, setSpeaking] = useState<BandRole | null>(null);
  const [lastSpoken, setLastSpoken] = useState<BandRole | null>(null);
  const [playingAll, setPlayingAll] = useState(false);
  const [voiceNames, setVoiceNames] = useState<string[]>([]);
  const [unsupported, setUnsupported] = useState(false);
  const token = useRef(0);

  useEffect(() => {
    if (!hasSpeechSynthesis()) return;
    const update = () => {
      const names = window.speechSynthesis.getVoices()
        .filter((voice) => voice.lang.toLowerCase().startsWith("zh"))
        .map((voice) => voice.name.replace(/^Microsoft\s+/i, "").split(" - ")[0]!);
      setVoiceNames([...new Set(names)].slice(0, 4));
    };
    update();
    window.speechSynthesis.addEventListener("voiceschanged", update);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", update);
  }, []);

  useEffect(() => () => { token.current += 1; cancelPersonaSpeech(); }, []);

  const toggle = (role: BandRole) => {
    const current = ++token.current;
    setPlayingAll(false);
    if (speaking === role) {
      cancelPersonaSpeech();
      setSpeaking(null);
      return;
    }
    const started = speakPersona(role, {
      onEnd: () => { if (token.current === current) setSpeaking(null); },
      onError: () => { if (token.current === current) setSpeaking(null); },
    });
    setUnsupported(!started);
    setSpeaking(started ? role : null);
    if (started) setLastSpoken(role);
  };

  const toggleAll = () => {
    const current = ++token.current;
    if (playingAll) {
      cancelPersonaSpeech();
      setPlayingAll(false);
      setSpeaking(null);
      return;
    }
    const roles = BAND_LINEUP.map((member) => member.role);
    const started = speakPersonaSequence(roles, {
      onRole: (role) => {
        if (token.current !== current) return;
        setSpeaking(role);
        setLastSpoken(role);
        setPlayingAll(true);
      },
      onEnd: () => {
        if (token.current !== current) return;
        setSpeaking(null);
        setPlayingAll(false);
      },
      onError: () => {
        if (token.current !== current) return;
        setSpeaking(null);
        setPlayingAll(false);
        setUnsupported(true);
      },
    });
    setUnsupported(!started);
    setPlayingAll(started);
  };

  const spoken = BAND_LINEUP.find((member) => member.role === lastSpoken);

  return (
    <div className="site-persona-voice" aria-label="角色声线试听">
      <div className="site-persona-voice-head">
        <span>PERSONA VOICE</span>
        <strong>五种性格，五种声线</strong>
        <small>{VOICE_DISCLOSURE} · 依据公开声线气质，不代表官方声音</small>
        {voiceNames.length > 0 && <small className="site-persona-voice-source">本机声源：{voiceNames.join(" · ")}</small>}
        <button type="button" className="site-persona-voice-all" aria-pressed={playingAll} onClick={toggleAll}>
          {playingAll ? "停止全部" : "依次试听五人"}
        </button>
      </div>
      <div className="site-persona-voice-grid">
        {BAND_LINEUP.map((member) => {
          const active = speaking === member.role;
          return (
            <button
              key={member.role}
              type="button"
              className="site-persona-voice-button"
              aria-pressed={active}
              onClick={() => toggle(member.role)}
              title={`${member.name}：${member.persona.voice.line}`}
            >
              <span>{member.name}</span>
              <small>{member.persona.voice.style}</small>
              <i>{active ? "停止" : "试听"}</i>
            </button>
          );
        })}
      </div>
      {spoken && (
        <p className="site-persona-voice-line">
          <strong>{spoken.name}</strong>
          <span>“{spoken.persona.voice.line}”</span>
        </p>
      )}
      {unsupported && <p className="site-persona-voice-status" role="status">当前浏览器不支持系统语音，请更换 Chrome / Edge 或使用已授权声线文件。</p>}
    </div>
  );
}
