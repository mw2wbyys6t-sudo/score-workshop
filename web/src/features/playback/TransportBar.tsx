import type { PlaybackController } from "./usePlaybackController";

interface Props {
  controller: PlaybackController;
}

const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

export default function TransportBar({ controller }: Props) {
  const { state } = controller;
  const ended = state.status === "ended";
  const label = state.status === "playing" ? "暂停" : state.status === "paused" ? "继续" : ended ? "重播" : "播放";
  const value = Math.min(state.tick, controller.durationTick);
  const hasDuration = controller.durationTick > 0;
  const rates = RATES.includes(state.rate) ? RATES : [...RATES, state.rate].sort((a, b) => a - b);
  const handlePlay = () => {
    if (state.status === "playing") controller.pause();
    else if (state.status === "paused") controller.resume();
    else void controller.play(ended ? 0 : state.tick);
  };
  return (
    <div className="transport-bar" role="region" aria-label="共享播放器">
      <button className="btn btn-primary transport-play" type="button" onClick={handlePlay} disabled={!controller.canPlay} title="播放/暂停 (Space)">▶ {label}</button>
      <button className="btn transport-stop" type="button" onClick={controller.stop} disabled={!controller.canPlay} title="停止">■ 停止</button>
      <label className="chip transport-seek-label" htmlFor="transport-seek">位置
        <input id="transport-seek" name="transport-seek" type="range" min={0} max={controller.durationTick} step={1} value={value} disabled={!hasDuration} aria-label="播放位置 tick" onChange={(event) => controller.seek(Number(event.target.value))} className="transport-range" />
      </label>
      <span className="chip transport-tick" aria-live="off">{value} / {controller.durationTick} tick</span>
      <label className="chip transport-speed" htmlFor="transport-rate">速度
        <select id="transport-rate" name="transport-rate" className="input" value={state.rate} onChange={(event) => controller.setRate(Number(event.target.value))}>
          {rates.map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
        </select>
      </label>
      {state.error && <div className="inline-error" role="alert">{state.error}</div>}
    </div>
  );
}
