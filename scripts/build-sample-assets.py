#!/usr/bin/env python3
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
import hashlib
import json
import os
import posixpath
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tempfile
import time
import urllib.request
import wave
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "web" / "public" / "samples"
SOURCE_MANIFESTS = ROOT / "scripts" / "sample-sources"
EXPECTED_COUNTS = {"piano": 352, "guitar": 375}
PIANO_BOUNDS = [(1, 31), (32, 63), (64, 95), (96, 127)]
GUITAR_BOUNDS = [(1, 48), (49, 96), (97, 127)]
STRING_ORDER = {"LowE": 40, "A": 45, "D": 50, "G": 55, "B": 59, "HighE": 64}
DYNAMICS = {"pp": 0, "p": 1, "f": 2, "ff": 3}
SOURCES = {
    "piano": {
        "archive": "meta-piano-wav.zip", "sha256": "0536f29ea2342fe63571d3031e9c8edde2558f6abf7f31ebc866dee3a635bf60",
        "url": "https://github.com/facebookincubator/Meta-open-sound/releases/download/meta-piano-v1.0.0/meta-open-sound-meta-piano-wav.zip",
        "source_url": "https://github.com/facebookincubator/Meta-open-sound", "version": "meta-piano-v1.0.0", "license": "CC0-1.0",
    },
    "guitar": {
        "archive": "meta-steel-guitar-wav.zip", "sha256": "caaa8a9c07217f4a82d1dfd9f5657c286155464b66bf4dd27797811c2558a909",
        "url": "https://github.com/facebookincubator/Meta-open-sound/releases/download/meta-steel-guitar-v1.0.0/meta-open-sound-meta-steel-guitar-wav.zip",
        "source_url": "https://github.com/facebookincubator/Meta-open-sound", "version": "meta-steel-guitar-v1.0.0", "license": "CC0-1.0",
    },
    "bass": {
        "archive": "growlybass.zip", "sha256": "b92dca75494fa39d6e8d8b8addaabfe70c5aaa59b5f9a0f624be6de51a2374bc",
        "url": "https://github.com/sfzinstruments/karoryfer.growlybass/releases/download/v1.002/Karoryfer.Growlybass.v1.002.zip",
        "source_url": "https://github.com/sfzinstruments/karoryfer.growlybass", "version": "v1.002", "license": "CC0-1.0",
    },
    "drums": {
        "archive": "big-rusty-drums.zip", "sha256": "d4a9990acd19376d91ce446dae415c81428728b5adebb6a88eddbb3a6aac8744",
        "url": "https://github.com/sfzinstruments/karoryfer.big-rusty-drums/releases/download/v1.100/Big_Rusty_Drums_1100.zip",
        "source_url": "https://github.com/sfzinstruments/karoryfer.big-rusty-drums", "version": "v1.100", "license": "CC0-1.0",
    },
}
DRUM_SELECTION = {
    36: ("Programs/mappings/kick_24/k_kick.sfz", "kick", "center"),
    38: ("Programs/mappings/snare_14/sn_center_top.sfz", "snare", "center-top"),
    42: ("Programs/mappings/hihat_14/ht_tc_cl.sfz", "hi-hat", "closed"),
    44: ("Programs/mappings/hihat_14/ht_tc_oh.sfz", "hi-hat", "open"),
    46: ("Programs/mappings/hihat_14/ht_lc_cl.sfz", "hi-hat", "loose-closed"),
    41: ("Programs/mappings/tom_22/tom_22_cl.sfz", "tom", "22-center"),
    43: ("Programs/mappings/tom_18/tom_18_cl.sfz", "tom", "18-center"),
    45: ("Programs/mappings/tom_15/tom_15_cl.sfz", "tom", "15-center"),
    47: ("Programs/mappings/tom_14/tom_14_cl.sfz", "tom", "14-center"),
    51: ("Programs/mappings/ride_22/rd_cl.sfz", "ride", "bow"),
    49: ("Programs/mappings/crash_17/cr_cl.sfz", "crash", "bow"),
}

@dataclass(frozen=True)
class SampleSpec:
    instrument: str
    group_key: str
    piece: str
    technique: str
    velocity_low: int
    velocity_high: int
    low: int
    high: int
    center: int
    string: str | None
    source_member: str
    output: str
    round_robin: int = 1


def note_to_midi(note: str) -> int:
    match = re.fullmatch(r"([A-G])(s|#)?(-?\d+)", note)
    if not match:
        raise ValueError(f"invalid note {note}")
    pitch, accidental, octave = match.groups()
    semitone = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}[pitch]
    return 12 * (int(octave) + 1) + semitone + (1 if accidental else 0)


def parse_meta_piano(manifest: dict) -> list[SampleSpec]:
    specs = []
    for item in manifest["samples"]:
        match = re.fullmatch(r"INSPiano_Vel(\d{2})_([A-Gs]+\d+)_01\.wav", item["file"])
        if not match:
            raise ValueError(f"unexpected piano filename {item['file']}")
        layer, note = int(match[1]), match[2]
        midi = note_to_midi(note)
        velocity_low, velocity_high = PIANO_BOUNDS[layer - 1]
        specs.append(SampleSpec("piano", str(midi), "piano", "sustain", velocity_low, velocity_high, midi, midi, midi, None, item["file"], f"piano/{midi}/v{layer}.flac"))
    return sorted(specs, key=lambda s: (s.center, s.velocity_low))


def parse_meta_guitar(manifest: dict) -> list[SampleSpec]:
    specs = []
    for item in manifest["samples"]:
        match = re.fullmatch(r"INSGuitarSteel_String([A-Za-z]+)_Vel(\d{2})_([A-Gs]+\d+)_01\.wav", item["file"])
        if not match:
            raise ValueError(f"unexpected guitar filename {item['file']}")
        string, layer, note = match[1], int(match[2]), match[3]
        if string not in STRING_ORDER:
            raise ValueError(f"unknown guitar string {string}")
        midi = note_to_midi(note)
        velocity_low, velocity_high = GUITAR_BOUNDS[layer - 1]
        slug = string.lower()
        specs.append(SampleSpec("guitar", str(midi), "guitar", "steel-string", velocity_low, velocity_high, midi, midi, midi, string, item["file"], f"guitar/{midi}/{slug}-v{layer}.flac"))
    return sorted(specs, key=lambda s: (s.center, s.velocity_low, STRING_ORDER[s.string]))


def parse_sfz(text: str):
    groups = []
    current_group = {}
    current_region = None
    for raw in text.lstrip("\ufeff").splitlines():
        line = raw.split("//", 1)[0].strip()
        if not line:
            continue
        if line.lower().startswith("#"):
            continue
        if line.startswith("<"):
            tag = line.strip("<>").lower()
            if tag == "group":
                current_group = {}
                current_region = None
            elif tag == "region":
                current_region = dict(current_group)
                groups.append(current_region)
            continue
        key, value = line.split("=", 1)
        key, value = key.strip().lower(), value.strip()
        if current_region is None:
            current_group[key] = value
        else:
            current_region[key] = value
    return groups


def parse_growlybass(text: str) -> list[SampleSpec]:
    specs = []
    for region in parse_sfz(text):
        source = region.get("sample", "").replace("\\", "/")
        if not source.startswith("sustain/"):
            continue
        match = re.fullmatch(r"sustain/(.+)_(pp|p|f|ff)_rr(\d+)\.wav", source)
        if not match:
            raise ValueError(f"unexpected bass sample {source}")
        _, dynamic, rr = match.groups()
        sample_name = source.rsplit("/", 1)[1]
        sample_name = re.sub(r"_(?:pp|p|f|ff)_rr\d+$", "", sample_name.removesuffix(".wav"))
        center = int(region["pitch_keycenter"]) if "pitch_keycenter" in region else note_to_midi(sample_name.capitalize())
        specs.append(SampleSpec("bass", str(int(region["lokey"])), "bass", "sustain", int(region.get("lovel", 1)), int(region.get("hivel", 127)), int(region["lokey"]), int(region["hikey"]), center, None, f"Growlybass/{source}", f"bass/{center}/{dynamic}_rr{rr}.flac", int(rr)))
    return sorted(specs, key=lambda s: (s.low, DYNAMICS[Path(s.output).name.split("_")[0]], s.round_robin))


def parse_drum_map(text: str, map_path: str, key: int, piece: str, technique: str) -> list[SampleSpec]:
    specs = []
    for region in parse_sfz(text):
        source = region.get("sample")
        if not source:
            continue
        member = posixpath.normpath(str(PurePosixPath("Programs") / source))
        velocity_low, velocity_high = int(region.get("lovel", 1)), int(region.get("hivel", 127))
        match = re.search(r"_vl(\d+)_rr(\d+)\.flac$", member)
        if not match:
            raise ValueError(f"unexpected drum sample {member}")
        layer, rr = int(match[1]), int(match[2])
        specs.append(SampleSpec("drums", f"{key}:{technique}", piece, technique, velocity_low, velocity_high, key, key, key, None, member, f"drums/{key}-{technique}/v{layer:02d}-rr{rr}.flac", rr))
    return sorted(specs, key=lambda s: (s.velocity_low, s.round_robin))


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def download(url: str, path: Path, expected: str | None = None):
    if path.exists():
        actual = sha256_file(path)
        if expected is None or actual == expected:
            return
        raise RuntimeError(f"cached archive checksum mismatch: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f"download {url}", flush=True)
    urllib.request.urlretrieve(url, path)
    actual = sha256_file(path)
    if expected is not None and actual != expected:
        raise RuntimeError(f"archive checksum mismatch: {path}: {actual}")


def pcm_hash(path: Path) -> tuple[str, dict]:
    command = [shutil.which("ffmpeg") or "ffmpeg", "-v", "error", "-i", str(path), "-map", "0:a:0", "-f", "s32le", "-acodec", "pcm_s32le", "-"]
    raw = subprocess.check_output(command)
    probe = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate,channels,bits_per_raw_sample:format=duration", "-of", "json", str(path)]))
    stream = probe["streams"][0]
    return hashlib.sha256(raw).hexdigest(), {
        "sample_rate": int(stream["sample_rate"]), "channels": stream["channels"],
        "source_bit_depth": int(stream.get("bits_per_raw_sample", 32)), "duration_seconds": float(probe["format"]["duration"]),
    }


def convert_sample(spec: SampleSpec, archives: dict[str, zipfile.ZipFile], cache: Path):
    started = time.monotonic()
    archive = archives[spec.instrument]
    source = cache / "source" / spec.instrument / Path(spec.source_member).name
    source.parent.mkdir(parents=True, exist_ok=True)
    source.write_bytes(archive.read(spec.source_member))
    output = OUTPUT / spec.output
    output.parent.mkdir(parents=True, exist_ok=True)
    if spec.instrument == "drums":
        shutil.copyfile(source, output)
    else:
        subprocess.run([shutil.which("ffmpeg") or "ffmpeg", "-v", "error", "-y", "-i", str(source), "-c:a", "flac", "-compression_level", "8", "-sample_fmt", "s32", str(output)], check=True)
    source_pcm, metadata = pcm_hash(source)
    output_pcm, output_metadata = pcm_hash(output)
    if source_pcm != output_pcm:
        raise RuntimeError(f"PCM changed: {spec.output}")
    for key in ("sample_rate", "channels", "source_bit_depth"):
        if metadata[key] != output_metadata[key]:
            raise RuntimeError(f"format changed: {spec.output}: {key}")
    return spec.output, {
        "source_file": spec.source_member, "pcm_sha256": source_pcm, "flac_sha256": sha256_file(output),
        **metadata, "source_bytes": source.stat().st_size, "output_bytes": output.stat().st_size,
        "conversion_seconds": round(time.monotonic() - started, 3),
    }


def make_manifest(instrument: str, specs: list[SampleSpec], checksums: dict[str, str]):
    grouped = defaultdict(list)
    for spec in specs:
        grouped[spec.group_key].append(spec)
    groups = []
    for key, members in sorted(grouped.items(), key=lambda pair: int(pair[0].split(":")[0])):
        layers = defaultdict(list)
        for spec in members:
            layers[(spec.velocity_low, spec.velocity_high, spec.low, spec.high, spec.center, spec.string)].append(spec.output)
        groups.append({
            "key": key, "piece": members[0].piece, "technique": members[0].technique,
            "layers": [{"velocityLow": bounds[0], "velocityHigh": bounds[1], "low": bounds[2], "high": bounds[3], "center": bounds[4], **({"string": bounds[5]} if bounds[5] else {}), "variants": variants} for bounds, variants in layers.items()],
        })
    source = SOURCES[instrument]
    return {"version": 1, "instrument": instrument, "license": source["license"], "source": {"url": source["source_url"], "version": source["version"], "archiveSha256": source["sha256"]}, "checksums": checksums, "groups": groups}


def inventory(cache: Path):
    archives = {}
    for instrument, source in SOURCES.items():
        archive_path = cache / source["archive"]
        download(source["url"], archive_path, source["sha256"])
        archives[instrument] = zipfile.ZipFile(archive_path)
    piano = parse_meta_piano(json.loads((SOURCE_MANIFESTS / "meta-piano-manifest.json").read_text(encoding="utf-8")))
    guitar = parse_meta_guitar(json.loads((SOURCE_MANIFESTS / "meta-guitar-manifest.json").read_text(encoding="utf-8")))
    bass = parse_growlybass(archives["bass"].read("Growlybass/growlybass_clean.sfz").decode("utf-8"))
    drums = []
    for key, (map_path, piece, technique) in DRUM_SELECTION.items():
        drums.extend(parse_drum_map(archives["drums"].read(map_path).decode("utf-8"), map_path, key, piece, technique))
    result = {"piano": piano, "guitar": guitar, "bass": bass, "drums": drums}
    for instrument, expected in EXPECTED_COUNTS.items():
        if len(result[instrument]) != expected:
            raise RuntimeError(f"{instrument}: expected {expected}, got {len(result[instrument])}")
    if len({s.output for specs in result.values() for s in specs}) != sum(map(len, result.values())):
        raise RuntimeError("duplicate output sample name")
    for specs in result.values():
        for key in {s.group_key for s in specs}:
            members = [s for s in specs if s.group_key == key]
            for velocity in range(1, 128):
                if not any(s.velocity_low <= velocity <= s.velocity_high for s in members):
                    raise RuntimeError(f"velocity gap in {key} at {velocity}")
    return result, archives


def verify_outputs(provenance: dict):
    for instrument, entries in provenance["instruments"].items():
        manifest = json.loads((OUTPUT / f"{instrument}.json").read_text(encoding="utf-8"))
        if set(manifest["checksums"]) != set(entries):
            raise RuntimeError(f"{instrument}: provenance/manifest mismatch")
        actual_files = {path.relative_to(OUTPUT).as_posix() for path in OUTPUT.rglob("*.flac") if path.relative_to(OUTPUT).parts[0] == instrument}
        if actual_files != set(entries):
            raise RuntimeError(f"{instrument}: delivered FLAC inventory mismatch")
        for output, entry in entries.items():
            path = OUTPUT / output
            actual_flac = sha256_file(path)
            if actual_flac != entry["flac_sha256"] or manifest["checksums"][output] != actual_flac:
                raise RuntimeError(f"FLAC checksum mismatch: {output}")
            actual_pcm, metadata = pcm_hash(path)
            if actual_pcm != entry["pcm_sha256"]:
                raise RuntimeError(f"PCM checksum mismatch: {output}")
            if metadata["sample_rate"] != entry["sample_rate"] or metadata["channels"] != entry["channels"]:
                raise RuntimeError(f"format mismatch: {output}")
        print(f"verified {instrument}: {len(entries)} samples", flush=True)


def build(cache: Path, verify_only: bool):
    started = time.monotonic()
    provenance_path = OUTPUT / "provenance.json"
    if verify_only:
        verify_outputs(json.loads(provenance_path.read_text(encoding="utf-8")))
        return
    specs, archives = inventory(cache)
    all_specs = [spec for values in specs.values() for spec in values]
    print(f"convert {len(all_specs)} samples with {os.cpu_count()} CPUs available", flush=True)
    records = {}
    with ThreadPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
        futures = {pool.submit(convert_sample, spec, archives, cache): spec for spec in all_specs}
        for index, future in enumerate(as_completed(futures), 1):
            output, record = future.result()
            records[output] = record
            if index % 25 == 0 or index == len(all_specs):
                print(f"converted {index}/{len(all_specs)}", flush=True)
    for archive in archives.values():
        archive.close()
    provenance = {
        "generated_at_unix": int(time.time()),
        "conversion": "WAV to FLAC s32 preserving source rate/channels; Big Rusty source FLAC copied bit-for-bit",
        "sources": {name: {key: source[key] for key in ("archive", "sha256", "url", "source_url", "version", "license")} for name, source in SOURCES.items()},
        "excluded": {
            "piano": "No notes or velocity layers excluded; source instrument processing is not reproduced.",
            "guitar": "No sampled strings, notes, velocity layers or round-robin variants excluded; source instrument processing is not reproduced.",
            "bass": "Only the clean sustain SFZ is delivered; all other programs/articulations are excluded. No octave transposition is applied.",
            "drums": "Only the documented selected keys/articulations are delivered; all other drum articulations, cymbal microphone positions and keyswitches are excluded. SFZ CC microphone blends, EQ, limiter, mute groups and velocity curves are not reproduced.",
        },
        "instruments": {},
    }
    for instrument, values in specs.items():
        checksums = {s.output: records[s.output]["flac_sha256"] for s in values}
        manifest = make_manifest(instrument, values, checksums)
        (OUTPUT / f"{instrument}.json").write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        provenance["instruments"][instrument] = {s.output: records[s.output] for s in values}
        total = sum(records[s.output]["output_bytes"] for s in values)
        print(f"{instrument}: {len(values)} samples, {total} FLAC bytes", flush=True)
    provenance["total_output_bytes"] = sum(r["output_bytes"] for r in records.values())
    provenance["build_seconds"] = round(time.monotonic() - started, 3)
    provenance_path.write_text(json.dumps(provenance, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (OUTPUT / "LICENSE.txt").write_text("All delivered recordings are CC0-1.0.\n\nMeta Piano and Meta Steel Guitar: https://github.com/facebookincubator/Meta-open-sound\nGrowlybass: https://github.com/sfzinstruments/karoryfer.growlybass\nBig Rusty Drums: https://github.com/sfzinstruments/karoryfer.big-rusty-drums\n\nOnly original recording PCM is delivered. The original SFZ microphone controls, EQ, limiter, mute groups and keyswitches are not reproduced.\n", encoding="utf-8")
    verify_outputs(provenance)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    build(args.cache, args.verify_only)


if __name__ == "__main__":
    main()
