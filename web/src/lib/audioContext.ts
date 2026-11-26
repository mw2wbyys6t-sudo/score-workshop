import * as Tone from "tone";

let sharedContext: ReturnType<typeof Tone.getContext> | undefined;

export function getSampleAudioContext(): ReturnType<typeof Tone.getContext> {
  return sharedContext ??= Tone.getContext();
}
