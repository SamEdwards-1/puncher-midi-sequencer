"""Independent stdlib reference writer (the reference encoder) for the documented v1
layout. Its output, v1.json, is the contract the TS codec and the Rust crate are
both tested against (Rust reads it via include_str!, so this directory must not
move).

Run: python packages/core/src/binary/fixtures/generate_v1.py
No TypeScript code or generated codec output is imported. Commit v1.json; Rust
ABI tests must read the same vectors, not regenerate their own expectations.
"""
import json
import math
import struct
from pathlib import Path

KEYS = """accentAmount actions activeNote anchorBeat anchorTime articulation beat budget cc ccs channel condition conditionCounts cursor customPresets dest direction directionState dot dots enabled end envelope envelopes fit flip forward from gate hold id index jump jumpCounts kind lastIndex lastNote lastPlayed layout lengthBeats longStep lookaheadMs loop loops max maxNotesPerStep min mode modOuts modulationCCs modulations n name navigationDirection nextBeat nextSeqBeat normal note notes now offBeat on options order pace passes patch pattern patternIndex patternLength pendingFirstStep points position presets probability program queued ratchet rhythms rng rule runtime scale seed selectedVoice sent seqBeat setting shape size smoothing snapshot source start startBeat started state step steps sync syncVoices target tempo time to tonic transpose transposeAmt transposeFit value velocity velocityOffset version voice voices accent""".split()
KEY_IDS = {key: index + 1 for index, key in enumerate(KEYS)}


def f64(value):
    if math.isnan(value):
        return bytes.fromhex("000000000000f87f")
    return struct.pack("<d", value)


def text(value):
    raw = value.encode("utf-16le", errors="surrogatepass")
    return struct.pack("<I", len(raw) // 2) + raw


def variable(value):
    if value is None:
        return b"\x00"
    if value is False:
        return b"\x01"
    if value is True:
        return b"\x02"
    if isinstance(value, (int, float)):
        return b"\x03" + f64(value)
    if isinstance(value, str):
        return b"\x04" + text(value)
    if isinstance(value, bytes):
        return b"\x07" + struct.pack("<I", len(value)) + value
    if isinstance(value, list):
        return b"\x05" + struct.pack("<I", len(value)) + b"".join(variable(item) for item in value)
    keys = sorted(value, key=lambda key: key.encode("utf-16be", errors="surrogatepass"))
    result = b"\x06" + struct.pack("<I", len(keys))
    for key in keys:
        index = KEY_IDS.get(key, 0)
        result += struct.pack("<H", index)
        if index == 0:
            result += text(key)
        result += variable(value[key])
    return result


def record(tag, payload=b""):
    result = struct.pack("<HHI", tag, 0, len(payload)) + payload
    return result + bytes((-len(result)) % 8)


def packet(kind, records, identity=(1, 2, 3, None, None)):
    body = b"".join(records)
    header = b"MSQB" + struct.pack("<HHII", 1, kind, 64 + len(body), len(records))
    header += b"".join(f64(-1 if value is None else value) for value in identity)
    return header + bytes(8) + body


def serializable(value):
    if isinstance(value, float):
        if math.isnan(value):
            return {"$number": "NaN"}
        if value == math.inf:
            return {"$number": "Infinity"}
        if value == -math.inf:
            return {"$number": "-Infinity"}
        if value == 0 and math.copysign(1, value) < 0:
            return {"$number": "-0"}
    if isinstance(value, bytes):
        return {"$bytes": list(value)}
    if isinstance(value, dict):
        return {key: serializable(each) for key, each in value.items()}
    if isinstance(value, list):
        return [serializable(each) for each in value]
    return value


vectors = []


def add(name, group, messages, records, identity=(1, 2, 3, None, None), repeat=1):
    expected = dict(zip(["sequence", "revision", "run", "job", "engine"], identity))
    expected.update(kind={1: "commands", 2: "results", 3: "error"}[group], records=messages)
    raw = packet(group, records * repeat, identity)
    vector = {"name": name, "message": serializable(expected), "hex": raw.hex()}
    if repeat != 1:
        vector["repeat"] = repeat
    vectors.append(vector)


add("empty", 1, [], [], (0, 0, 0, None, None))
commands = [
    {"kind": "controls", "actions": {"hold": False, "sync": True, "flip": False, "transpose": True}, "selectedVoice": 3, "accentAmount": -0.0},
    {"kind": "queue", "step": None},
    {"kind": "start", "beat": 2**40 + 0.25, "from": 63},
    {"kind": "pause"}, {"kind": "resume"}, {"kind": "stop", "beat": -0.0},
    {"kind": "render", "beat": math.inf, "budget": 0xffffffff},
    {"kind": "window", "now": 0.125, "anchorTime": 0, "anchorBeat": 1/3, "tempo": 120, "lookaheadMs": 100, "budget": 4096},
    {"kind": "snapshot"}, {"kind": "dispose"}, {"kind": "continue", "budget": 1}, {"kind": "cancel"},
    {"kind": "envelopePoints", "baseRevision": 2**53 - 1, "step": 63, "envelopeId": -1e100, "points": [{"time": 0, "value": 0}, {"time": 0, "value": 127}, {"time": 0.125, "value": 64}]},
]
add("ordered-controls-and-commands", 1, commands, [
    record(3, bytes([7, 15, 10, 3]) + f64(-0.0)), record(4, b"\xff"),
    record(5, f64(2**40 + 0.25) + b"\x3f"), record(6), record(7), record(8, f64(-0.0)),
    record(9, f64(math.inf) + struct.pack("<I", 0xffffffff)),
    record(10, b"".join(f64(value) for value in [0.125, 0, 1/3, 120, 100]) + struct.pack("<I", 4096)),
    record(11), record(13), record(16, struct.pack("<I", 1)), record(17),
    record(18, f64(2**53 - 1) + b"\x3f" + f64(-1e100) + struct.pack("<I", 3) + b"".join(f64(value) for value in [0, 0, 0, 127, 0.125, 64])),
], (2**53 - 1, 2**53 - 1, 0, 0, 2**53 - 1))

events = [
    {"type": "noteOff", "beat": 2**40 + 0.25, "voice": 3, "note": 60.5, "channel": 16},
    {"type": "program", "beat": 2**40 + 0.25, "voice": 3, "channel": 16, "program": 127},
    {"type": "cc", "beat": -0.0, "cc": 127, "value": 0.125, "channel": 1, "output": "all", "source": "step"},
    {"type": "cc", "beat": 0, "cc": 0, "value": 127, "channel": 16, "output": 3, "source": "modulation"},
    {"type": "cc", "beat": 0, "cc": 64, "value": 1/3, "channel": 8, "output": 0, "source": "mod"},
    {"type": "step", "beat": 0, "position": 63, "step": 0, "voiceDots": [0, 15, 2, 3]},
    {"type": "dot", "beat": 0, "voice": 2, "dot": 0xffffffff},
    {"type": "noteOn", "beat": 0, "voice": 2, "note": 127, "velocity": 126.25, "channel": 1},
]
results = [{"kind": "event", "event": value} for value in events] + [
    {"kind": "rendered", "done": False, "beat": -math.inf, "spent": 4096, "toBeat": 1/3, "ms": None},
    {"kind": "rendered", "done": True, "beat": math.nan, "spent": 0, "toBeat": None, "ms": 0.125},
    {"kind": "status", "position": 63, "isStarted": True, "nextStepBeat": math.inf},
    {"kind": "ready", "backend": "wasm", "ms": 0},
    {"kind": "created", "engine": 2**53 - 1},
]
add("heterogeneous-events-and-status", 2, results, [
    record(33, f64(2**40 + 0.25) + b"\x03" + f64(60.5) + b"\x10"),
    record(34, f64(2**40 + 0.25) + bytes([3, 16, 127])),
    record(35, f64(-0.0) + b"\x7f" + f64(0.125) + bytes([1, 0, 0])),
    record(35, f64(0) + b"\x00" + f64(127) + bytes([16, 4, 1])),
    record(35, f64(0) + b"\x40" + f64(1/3) + bytes([8, 1, 2])),
    record(36, f64(0) + bytes([63, 0, 0, 15, 2, 3])),
    record(37, f64(0) + b"\x02" + struct.pack("<I", 0xffffffff)),
    record(32, f64(0) + b"\x02" + f64(127) + f64(126.25) + b"\x01"),
    record(41, b"\x00" + f64(-math.inf) + struct.pack("<I", 4096) + b"\x01" + f64(1/3) + b"\x00" + f64(0)),
    record(41, b"\x01" + f64(math.nan) + struct.pack("<I", 0) + b"\x00" + f64(0) + b"\x01" + f64(0.125)),
    record(40, bytes([63, 1]) + f64(math.inf)), record(49, b"\x01" + f64(0)), record(50, f64(2**53 - 1)),
])

# Keep the JSON description small while storing the independently encoded full
# 6144-record bytes. Both languages repeat this six-kind ordered seed 1024 times.
dense_events = [events[index] for index in [0, 1, 2, 5, 6, 7]]
add("dense-heterogeneous-events", 2,
    [{"kind": "event", "event": value} for value in dense_events], [
        record(33, f64(2**40 + 0.25) + b"\x03" + f64(60.5) + b"\x10"),
        record(34, f64(2**40 + 0.25) + bytes([3, 16, 127])),
        record(35, f64(-0.0) + b"\x7f" + f64(0.125) + bytes([1, 0, 0])),
        record(36, f64(0) + bytes([63, 0, 0, 15, 2, 3])),
        record(37, f64(0) + b"\x02" + struct.pack("<I", 0xffffffff)),
        record(32, f64(0) + b"\x02" + f64(127) + f64(126.25) + b"\x01"),
    ], repeat=1024)

snapshot = {
    "runtime": {
        "started": True, "position": 63, "pendingFirstStep": False,
        "nextSeqBeat": math.inf, "seqBeat": -math.inf, "directionState": {"forward": False},
        "jumpCounts": [0, 2**53 - 1] + [0] * 62, "queued": None,
        "voices": [{
            "nextBeat": math.inf, "patternIndex": 15,
            "cursor": {"index": -1, "forward": False, "longStep": True, "lastIndex": None, "lastNote": None, "order": [3, 0, 2, 1]},
            "conditionCounts": [0, 1] + [0] * 14, "lastPlayed": None,
            "activeNote": {"note": 60.25, "channel": 16, "offBeat": math.inf},
            "program": {"channel": 16, "program": 127},
        } for _ in range(4)],
        "envelope": {"step": 63, "startBeat": 1/3, "lengthBeats": 0.125, "nextBeat": math.inf,
                     "sent": {"-1": -0.0, "1099511627776": math.nan, "1e+100": 127}},
    }, "rng": 0xffffffff, "navigationDirection": "random+", "actions": {"hold": False, "sync": True, "flip": False, "transpose": True}, "selectedVoice": 3,
}
add("portable-snapshot", 1, [{"kind": "restore", "snapshot": snapshot}], [record(12, variable({"snapshot": snapshot}))])

patch = {
    "version": 1, "name": "#Infinity 🎹\ud800\x00", "size": 64, "loop": {"mode": "recorded", "end": 15},
    "maxNotesPerStep": 4, "syncVoices": False, "pace": "8th", "direction": "fwd", "transposeAmt": 12, "transposeFit": "up", "tempo": 120, "scale": None,
    "steps": [{"notes": [], "envelopes": [], "state": "normal", "jump": {"rule": {"kind": "always"}, "probability": 100, "dest": None, "normal": None}} for _ in range(64)],
    "voices": [{"enabled": index == 0, "pace": "8th", "gate": 0.5, "rule": "nth", "transposeAmt": 0, "transposeFit": "up", "patternLength": 16,
                "pattern": [{"on": True, "articulation": "none", "accent": "none", "velocityOffset": 0, "ratchet": 1, "probability": 100, "condition": "always"} for _ in range(16)],
                "velocity": 64, "channel": index + 1, "program": 0} for index in range(4)],
    "modOuts": [{"source": source, "enabled": False, "cc": 20 + index, "min": 0, "max": 127, "smoothing": 0}
                for index, source in enumerate(["seqX", "seqY", "phase", "actionOr", "voice1Random", "voice2Random", "voice3Random", "voice4Random"])],
    "modulations": [],
}
patch["steps"][0]["envelopes"] = [{"id": value, "cc": 1, "channel": 1, "shape": "steps", "points": [{"time": 0, "value": 0}, {"time": 0, "value": 127}]} for value in [-1, 2**40, 1e100]]
cold = [
    ("create", 1, {"patch": patch, "options": {"seed": 0xffffffff, "accentAmount": 0, "from": snapshot}}),
    ("patch", 2, {"patch": patch}),
    ("preview", 14, {"mode": "round", "from": snapshot, "budget": 4096}),
    ("preview", 14, {"mode": "step", "patch": patch, "step": 63, "accentAmount": 0, "budget": 1}),
    ("export", 15, {"patch": patch, "options": {"voices": [0, 3], "ccs": [{"cc": 127, "channel": 16}], "layout": "combined", "passes": 1, "modulationCCs": False}, "step": 63, "from": snapshot, "budget": 4096}),
]
add("patch-preview-export", 1, [{"kind": kind, **value} for kind, _, value in cold], [record(tag, variable(value)) for _, tag, value in cold])

preview = [
    {"kind": "snapshot", "snapshot": snapshot},
    {"kind": "round", "beat": 0.25, "step": None, "from": snapshot},
    {"kind": "previewNote", "note": {"voice": 3, "note": 60.25, "velocity": 127, "dot": 15, "start": 0.125, "end": 1}},
    {"kind": "previewDot", "dot": {"voice": 3, "dot": 15, "start": 0.125}},
    {"kind": "collision", "collision": {"note": 60.25, "start": 0, "end": 1, "dots": [{"voice": 0, "dot": 0}, {"voice": 3, "dot": 15}]}},
    {"kind": "previewStatus", "done": False, "voiceDots": [0, 1, 2, 3], "ms": 0.125},
    {"kind": "bytes", "bytes": bytes([0, 127, 128, 255])},
]
add("preview-results-and-export-bytes", 2, preview, [
    record(42, variable({"snapshot": snapshot})), record(43, variable({"beat": 0.25, "step": None, "from": snapshot})),
    record(44, b"\x03" + f64(60.25) + f64(127) + struct.pack("<I", 15) + f64(0.125) + f64(1)),
    record(45, b"\x03" + struct.pack("<I", 15) + f64(0.125)),
    record(46, f64(60.25) + f64(0) + f64(1) + struct.pack("<I", 2) + b"\x00" + struct.pack("<I", 0) + b"\x03" + struct.pack("<I", 15)),
    record(47, bytes([0, 0, 1, 2, 3]) + f64(0.125)), record(48, struct.pack("<I", 4) + bytes([0, 127, 128, 255])),
])
for code_index, code in enumerate(["malformed", "version", "limit", "sequence", "revision", "stale", "engine", "cancelled", "internal"]):
    add("error-" + code, 3, [{"kind": "error", "code": code, "record": None if code_index == 0 else 0xffffffff, "message": "#NaN 🎹"}],
        [record(63, bytes([code_index]) + f64(-1 if code_index == 0 else 0xffffffff) + variable("#NaN 🎹"))])

output = {"version": 1, "keys": KEYS,
          "numberEncoding": "$number objects and $bytes objects occur only in this JSON fixture, never on the binary wire",
          "idKeys": [{"number": value, "key": key} for value, key in [(-1, "-1"), (2**40, "1099511627776"), (1e100, "1e+100")]],
          "vectors": vectors}
Path(__file__).with_name("v1.json").write_text(json.dumps(output, indent=2, ensure_ascii=True) + "\n", encoding="utf-8")
print(f"Wrote {len(vectors)} independent v1 vectors")
