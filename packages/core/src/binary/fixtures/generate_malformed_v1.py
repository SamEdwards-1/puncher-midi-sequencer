"""Independent writer of malformed-v1.json: golden v1 packets mutated one byte or
one field at a time, each with the BINARY_ERRORS code both decoders must answer
(#371). golden.test.ts, binaryAbi.test.ts (the compiled WASM) and the Rust
session test (`malformed_vectors_are_refused_with_the_shared_code`) read it.

Row shape: {name, code, hex}. `name` says which bug the row blocks: a decoder
that answers a different code, consumes the sequence or touches state.

Error-code mapping, agreed on both sides (wire.rs `code`, types.ts
BINARY_ERRORS): "malformed" is a protocol violation, "version" an unknown
version, "limit" only a size cap (count > 131072 records, bytes > 32 MiB,
string > 524288 code units, nesting > 64, items > 1048576). A length/count
disagreement, truncation or a key order fault is malformed, never limit.

Run: python packages/core/src/binary/fixtures/generate_malformed_v1.py
Standalone: it mutates bytes copied from v1.json's hex and builds its own
cold values, importing nothing from generate_v1.py or the codecs.
"""
import json
import struct
from pathlib import Path

HERE = Path(__file__).parent
GOLDEN = {v["name"]: bytes.fromhex(v["hex"]) for v in json.loads((HERE / "v1.json").read_text("utf-8"))["vectors"]}
KEYS = json.loads((HERE / "v1.json").read_text("utf-8"))["keys"]
KEY_ID = {key: i + 1 for i, key in enumerate(KEYS)}

HEADER = 64
MAX_RECORDS = 131072
MAX_STRING_UNITS = 524288
MAX_DEPTH = 64


def f64(value):
    return struct.pack("<d", value)


def text(value):
    units = value.encode("utf-16le", errors="surrogatepass")
    return struct.pack("<I", len(units) // 2) + units


def record(tag, payload=b""):
    result = struct.pack("<HHI", tag, 0, len(payload)) + payload
    return result + bytes((-len(result)) % 8)


def packet(kind, records, identity=(1, 2, 3, None, None)):
    body = b"".join(records)
    header = b"MSQB" + struct.pack("<HHII", 1, kind, HEADER + len(body), len(records))
    header += b"".join(f64(-1 if value is None else value) for value in identity)
    return header + bytes(8) + body


def entry(key, value):
    """One object entry: dictionary id or inline (id 0) key, then the value."""
    index = KEY_ID.get(key, 0)
    return struct.pack("<H", index) + (text(key) if index == 0 else b"") + value


def obj(entries):
    return b"\x06" + struct.pack("<I", len(entries)) + b"".join(entries)


def patch(cold):
    """A `patch` (tag 2) command carrying one cold value: every cold-value
    fault below is reached before any validation of what the value means."""
    return packet(1, [record(2, cold)])


def put(data, offset, field):
    return data[:offset] + field + data[offset + len(field):]


ORDERED = GOLDEN["ordered-controls-and-commands"]  # group 1, 13 records
EMPTY = GOLDEN["empty"]  # group 1, header only
ERROR = GOLDEN["error-malformed"]  # group 3, 1 record
NUMBER = b"\x03" + f64(1)

rows = []


def add(name, code, data):
    rows.append({"name": name, "code": code, "hex": data.hex()})


# --- header ---
add("magic-not-MSQB-is-malformed", "malformed", put(ORDERED, 0, b"MSQX"))
add("version-2-is-version-not-malformed", "version", put(ORDERED, 4, struct.pack("<H", 2)))
add("group-0-is-malformed", "malformed", put(ORDERED, 6, struct.pack("<H", 0)))
add("group-4-is-malformed", "malformed", put(ORDERED, 6, struct.pack("<H", 4)))
add("declared-length-one-over-is-malformed-not-limit", "malformed",
    put(ORDERED, 8, struct.pack("<I", len(ORDERED) + 1)))
add("declared-length-one-under-is-malformed-not-limit", "malformed",
    put(ORDERED, 8, struct.pack("<I", len(ORDERED) - 1)))
add("count-past-max-records-is-limit", "limit", put(EMPTY, 12, struct.pack("<I", MAX_RECORDS + 1)))
add("count-past-the-bytes-is-malformed-not-limit", "malformed", put(EMPTY, 12, struct.pack("<I", 1)))
add("count-one-under-leaves-trailing-record-malformed", "malformed", put(ORDERED, 12, struct.pack("<I", 12)))
add("error-packet-with-two-records-is-malformed", "malformed", put(ERROR, 12, struct.pack("<I", 2)))
add("reserved-header-word-nonzero-is-malformed", "malformed", put(ORDERED, 56, struct.pack("<I", 1)))
add("reserved-header-word-two-nonzero-is-malformed", "malformed", put(ORDERED, 60, struct.pack("<I", 1)))
# --- framing ---
add("record-flags-nonzero-is-malformed", "malformed", put(ORDERED, HEADER + 2, struct.pack("<H", 1)))
# record 2 (queue, 1-byte payload) starts at 64 + 24: its padding is bytes 97..104.
queue = HEADER + len(record(3, bytes(4) + f64(0)))
assert ORDERED[queue:queue + 2] == struct.pack("<H", 4)
add("padding-byte-nonzero-is-malformed", "malformed", put(ORDERED, queue + 9, b"\x01"))
trailing = ORDERED + bytes(8)
add("trailing-bytes-after-last-record-is-malformed", "malformed",
    put(trailing, 8, struct.pack("<I", len(trailing))))
add("unassigned-tag-24-is-malformed", "malformed", put(ORDERED, HEADER, struct.pack("<H", 24)))
add("result-tag-in-command-packet-is-malformed", "malformed", put(ORDERED, HEADER, struct.pack("<H", 40)))
# --- cold values ---
add("duplicate-object-key-is-malformed", "malformed",
    patch(obj([entry("name", NUMBER), entry("name", NUMBER)])))
add("unsorted-object-keys-is-malformed", "malformed",
    patch(obj([entry("tempo", NUMBER), entry("name", NUMBER)])))
add("proto-object-key-is-malformed", "malformed", patch(obj([entry("__proto__", NUMBER)])))
add("unknown-dictionary-key-id-is-malformed", "malformed",
    patch(obj([struct.pack("<H", len(KEYS) + 1) + NUMBER])))
nested = b"\x00"
for _ in range(MAX_DEPTH + 1):
    nested = b"\x05" + struct.pack("<I", 1) + nested
add("nesting-65-deep-is-limit", "limit", patch(nested))
add("array-count-past-remaining-bytes-is-malformed-not-limit", "malformed",
    patch(b"\x05" + struct.pack("<I", 1000) + b"\x00"))
add("object-count-past-remaining-bytes-is-malformed-not-limit", "malformed",
    patch(b"\x06" + struct.pack("<I", 1000) + b"\x00"))
add("string-past-524288-units-is-limit", "limit",
    patch(b"\x04" + struct.pack("<I", MAX_STRING_UNITS + 1) + b"\x00\x00"))
add("string-truncated-is-malformed", "malformed", patch(b"\x04" + struct.pack("<I", 4) + b"a\x00"))
add("unknown-value-tag-9-is-malformed", "malformed", patch(b"\x09"))

output = {"version": 1, "vectors": rows}
(HERE / "malformed-v1.json").write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
print(f"Wrote {len(rows)} malformed v1 vectors")
