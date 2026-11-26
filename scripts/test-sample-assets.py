import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("sample_builder", ROOT / "scripts" / "build-sample-assets.py")
builder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(builder)


class SampleAssetTests(unittest.TestCase):
    def test_meta_piano_keeps_all_88_notes_and_four_layers(self):
        manifest = {"samples": [{"file": f"INSPiano_Vel{layer:02d}_{note}_01.wav"} for note in ["A0", "Cs1", "C8"] for layer in range(1, 5)]}
        specs = builder.parse_meta_piano(manifest)
        self.assertEqual(len(specs), 12)
        self.assertEqual({s.center for s in specs}, {21, 25, 108})
        self.assertEqual([(s.velocity_low, s.velocity_high) for s in specs[:4]], [(1, 31), (32, 63), (64, 95), (96, 127)])

    def test_meta_guitar_groups_real_strings_without_dropping_layers(self):
        names = [f"INSGuitarSteel_String{string}_Vel{layer:02d}_A2_01.wav" for string in ["LowE", "A"] for layer in range(1, 4)]
        specs = builder.parse_meta_guitar({"samples": [{"file": name} for name in names]})
        self.assertEqual(len(specs), 6)
        self.assertEqual({s.group_key for s in specs}, {"45"})
        self.assertEqual({s.string for s in specs}, {"LowE", "A"})
        self.assertEqual([(s.velocity_low, s.velocity_high) for s in specs if s.string == "LowE"], [(1, 48), (49, 96), (97, 127)])

    def test_growlybass_preserves_four_layers_four_rr_and_native_range(self):
        text = """<group>\nlokey=33\nhikey=38\npitch_keycenter=37\n<region>\nsample=sustain\\db2_pp_rr1.wav\nhivel=60\n<region>\nsample=sustain\\db2_p_rr1.wav\nlovel=61\nhivel=95\n<region>\nsample=sustain\\db2_f_rr1.wav\nlovel=96\nhivel=120\n<region>\nsample=sustain\\db2_ff_rr1.wav\nlovel=121\n<region>\nsample=scrape\\scrape_1_rr1.wav\nhivel=60\n"""
        specs = builder.parse_growlybass(text)
        self.assertEqual(len(specs), 4)
        self.assertEqual({s.center for s in specs}, {37})
        self.assertEqual({(s.low, s.high) for s in specs}, {(33, 38)})
        self.assertEqual([s.output for s in specs], ["bass/37/pp_rr1.flac", "bass/37/p_rr1.flac", "bass/37/f_rr1.flac", "bass/37/ff_rr1.flac"])
        self.assertFalse(any(s.low <= 32 for s in specs))

    def test_drum_groups_keep_every_velocity_and_round_robin(self):
        text = """<group>\nhivel=9\n<region>\nsample=../Samples/kick/k_vl1_rr1.flac\n<region>\nsample=../Samples/kick/k_vl1_rr2.flac\nseq_position=2\n<group>\nlovel=10\nhivel=18\n<region>\nsample=../Samples/kick/k_vl2_rr1.flac\n"""
        specs = builder.parse_drum_map(text, "Programs/mappings/kick/k_kick.sfz", 36, "kick", "center")
        self.assertEqual(len(specs), 3)
        self.assertEqual([(s.velocity_low, s.velocity_high) for s in specs], [(1, 9), (1, 9), (10, 18)])
        self.assertEqual({s.group_key for s in specs}, {"36:center"})
        self.assertEqual([s.source_member for s in specs[:2]], ["Samples/kick/k_vl1_rr1.flac", "Samples/kick/k_vl1_rr2.flac"])

    def test_expected_inventory_is_explicit(self):
        self.assertEqual(builder.EXPECTED_COUNTS, {"piano": 352, "guitar": 375})
        self.assertEqual(set(builder.DRUM_SELECTION), {36, 38, 42, 44, 46, 41, 43, 45, 47, 51, 49})


if __name__ == "__main__":
    unittest.main()
