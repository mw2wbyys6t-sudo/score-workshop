import { useEffect, useRef, useState } from "react";
import { BAND_MEMBERS, bandMemberNotes, type BandRole } from "../lib/band";
import type { Instrument } from "../lib/instrument";
import type { StageFocus } from "../lib/ensembleLayout";
import type { TransportStatus } from "../lib/ensembleTransport";
import type { TrackKind } from "../lib/musicIr";
import type { StageAnimationEvent } from "../lib/stageAnimation";
import { planConcertVideoSync, type SecondsRange } from "../lib/concertVideoSync";

interface Props {
  focus: StageFocus;
  audioInstrument: Instrument;
  activeNotes: number[];
  ensembleNotes?: Partial<Record<Instrument, number[]>>;
  playing: boolean;
  /** 绝对 transport 秒，已按 tempoMap 换算；不是 video 自身时间。 */
  positionSeconds?: number;
  /** transport 循环的绝对秒区间；null 表示不循环。 */
  loopSeconds?: SecondsRange | null;
  rate?: number;
  playbackStatus?: TransportStatus;
  /** seek/play/loop 边界递增；用于即使位移很小也精确同步 currentTime。 */
  syncRevision?: number;
  consumeAnimationEvents?: () => StageAnimationEvent[];
  registerAnimationConsumer?: () => () => void;
  idle?: boolean;
  onSelectInstrument?: (instrument: Instrument) => void;
}

const SPOT_X: Record<BandRole, string> = {
  guitarist: "13%",
  keyboardist: "32%",
  vocalist: "51%",
  drummer: "70%",
  bassist: "87%",
};

const EVENT_BOOST: Record<TrackKind, BandRole> = {
  guitar: "guitarist",
  piano: "keyboardist",
  bass: "bassist",
  drums: "drummer",
};

export default function ConcertStage({ focus, audioInstrument, activeNotes, ensembleNotes, playing, positionSeconds = 0, loopSeconds = null, rate = 1, playbackStatus = playing ? "playing" : "stopped", syncRevision = 0, consumeAnimationEvents, registerAnimationConsumer, idle = true, onSelectInstrument }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [videoSource, setVideoSource] = useState("/site/band-show-loop.webm");
  const syncRevisionRef = useRef(Number.NaN);
  const videoReadyRef = useRef(videoReady);
  const loopKeyRef = useRef("");
  const boostRef = useRef<Record<BandRole, number>>({ vocalist: 0, guitarist: 0, keyboardist: 0, bassist: 0, drummer: 0 });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const loopKey = loopSeconds ? `${loopSeconds.start}:${loopSeconds.end}` : "";
    const forceSeek = syncRevision !== syncRevisionRef.current
      || videoReady !== videoReadyRef.current
      || loopKey !== loopKeyRef.current;
    const plan = planConcertVideoSync({
      positionSeconds,
      loopSeconds,
      rate,
      playbackStatus,
      currentTime: video.currentTime,
      duration: video.duration,
      forceSeek,
    });
    syncRevisionRef.current = syncRevision;
    videoReadyRef.current = videoReady;
    loopKeyRef.current = loopKey;
    video.playbackRate = plan.playbackRate;
    video.loop = plan.loop;
    if (plan.currentTime !== null && Number.isFinite(video.duration)) video.currentTime = plan.currentTime;
    if (plan.action === "play") {
      if (video.paused) void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [positionSeconds, loopSeconds, rate, playbackStatus, syncRevision, videoReady, videoSource]);

  useEffect(() => {
    if (!registerAnimationConsumer || !consumeAnimationEvents || !idle) return;
    return registerAnimationConsumer();
  }, [idle, consumeAnimationEvents, registerAnimationConsumer]);

  useEffect(() => {
    if (!idle || !consumeAnimationEvents) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 40) return;
      const elapsed = Math.min(0.2, Math.max(0, (now - last) / 1000));
      last = now;
      const events = consumeAnimationEvents();
      for (const event of events) {
        const role = EVENT_BOOST[event.kind];
        if (role) boostRef.current[role] = 1;
      }
      const root = stageRef.current;
      if (!root) return;
      for (const member of BAND_MEMBERS) {
        const value = boostRef.current[member.role];
        boostRef.current[member.role] = Math.max(0, value - elapsed * 2.4);
        root.style.setProperty(`--${member.role}-hit`, value.toFixed(3));
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [idle, consumeAnimationEvents]);

  const notesByRole = Object.fromEntries(BAND_MEMBERS.map((member) => [member.role, bandMemberNotes(member.role, { instrument: audioInstrument, activeNotes, ensembleNotes })])) as Record<BandRole, readonly number[]>;
  const isActive = (role: BandRole) => notesByRole[role].length > 0;

  return (
    <div ref={stageRef} className="anime-stage concert-stage" data-playback-status={playbackStatus} aria-label="2.5D 动漫乐队舞台">
      <div className="concert-camera">
        <img className="concert-poster" src="/site/band-show-poster.png" alt="创乐工坊五人乐队 Live 舞台：Gemini 吉他、DeepSeek 键盘、Claude 主唱、GPT 鼓手、Grok 贝斯" />
        <video
          ref={videoRef}
          className="concert-video"
          data-ready={videoReady}
          src={videoSource}
          poster="/site/band-show-poster.png"
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          onCanPlay={() => setVideoReady(true)}
          onError={() => {
            if (videoSource.endsWith(".webm")) {
              syncRevisionRef.current = Number.NaN;
              setVideoReady(false);
              setVideoSource("/site/band-show-loop.mp4");
            }
          }}
        />
        {BAND_MEMBERS.map((member) => (
          <span
            key={member.role}
            className="concert-spot"
            data-role={member.role}
            data-active={isActive(member.role)}
            style={{ "--spot-x": SPOT_X[member.role], "--hit": `var(--${member.role}-hit, 0)` } as React.CSSProperties}
          />
        ))}
        <span className="concert-beam beam-a" />
        <span className="concert-beam beam-b" />
        <span className="concert-beam beam-c" />
        <span className="concert-glow" />
        <span className="concert-eq" aria-hidden="true">
          {Array.from({ length: 26 }, (_, index) => <i key={index} style={{ "--bar": index } as React.CSSProperties} />)}
        </span>
        <span className="concert-dust" aria-hidden="true">
          {Array.from({ length: 22 }, (_, index) => <i key={index} style={{ "--dust": index } as React.CSSProperties} />)}
        </span>
      </div>
      <span className="concert-vignette" />
      <span className="concert-live"><b>LIVE</b> SCORE WORKSHOP</span>
      {onSelectInstrument && BAND_MEMBERS.filter((member) => member.instrument).map((member) => (
        <button
          key={member.role}
          type="button"
          className={`concert-hotspot hotspot-${member.role}`}
          aria-label={`聚焦${member.label}：${member.name}`}
          aria-pressed={focus === member.instrument}
          onClick={() => onSelectInstrument(member.instrument!)}
        />
      ))}
    </div>
  );
}
