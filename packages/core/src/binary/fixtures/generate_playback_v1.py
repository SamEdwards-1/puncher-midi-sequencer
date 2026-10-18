"""Reference encoder for the playback v1 extension vectors (playback-v1.json,
read by Rust via include_str!, so this directory must not move). Independent: Reuses only the Python reference
layout primitives; does not import TS/Rust or regenerate the frozen v1.json."""
import ast
import json
import struct
from pathlib import Path
source=Path(__file__).with_name("generate_v1.py")
tree=ast.parse(source.read_text(encoding="utf-8"))
prefix=[]
for node in tree.body:
    if isinstance(node,ast.Assign) and any(isinstance(t,ast.Name) and t.id=="vectors" for t in node.targets):break
    prefix.append(node)
namespace={}
exec(compile(ast.Module(body=prefix,type_ignores=[]),str(source),"exec"),namespace)
packet,record,variable,f64=[namespace[key] for key in ["packet","record","variable","f64"]]
identity=(1,2,3,None,0)
vectors=[]
def add(name,messages,records):
    vectors.append({"name":name,"message":{"kind":"commands","sequence":1,"revision":2,"run":3,"job":None,"engine":0,"records":messages},"hex":packet(1,records,identity).hex()})
scalars=[{"kind":"savedScalarPatch","baseRevision":1,"voice":None,"field":"transposeAmt","value":-24},{"kind":"savedScalarPatch","baseRevision":2,"voice":3,"field":"enabled","value":0}]
add("strict-saved-scalars",scalars,[record(22,f64(1)+bytes([255,2])+f64(-24)),record(22,f64(2)+bytes([3,3])+f64(0))])
dot={"on":True,"articulation":"none","accent":"none","velocityOffset":0,"ratchet":1,"probability":100,"condition":"always"}
changes=[{"kind":"modOut","index":7,"fields":{"source":"phase","min":12,"max":100,"smoothing":.25}}, {"kind":"root","fields":{"name":"delta 🎹","tempo":120,"scale":None}},
 {"kind":"voice","index":0,"fields":{"pace":"16th","pattern":[dict(dot) for _ in range(16)]}},
 {"kind":"step","index":63,"fields":{"notes":[60,64,67],"state":"normal","jump":{"rule":{"kind":"times","n":7},"probability":100,"dest":0,"normal":None}}},
 {"kind":"envelopes","step":0,"value":[{"id":-1e100,"cc":74,"channel":16,"points":[{"time":0,"value":0},{"time":0,"value":127}]}]}]
payload={"baseRevision":1,"changes":changes}
add("targeted-voice-step-envelope-metadata",[{"kind":"patchDelta",**payload}],[record(23,variable(payload))])
points=[{"time":i/1024,"value":i%128} for i in range(256)]
add("dense-selected-envelope-points",[{"kind":"envelopePoints","baseRevision":1,"step":0,"envelopeId":-1e100,"points":points}],[record(18,f64(1)+bytes([0])+f64(-1e100)+struct.pack("<I",len(points))+b"".join(f64(p["time"])+f64(p["value"]) for p in points))])
payload={"options":{"voices":[0,3],"ccs":[],"layout":"combined","passes":1},"budget":128}
add("resident-export-without-patch",[{"kind":"export",**payload}],[record(15,variable(payload))])
Path(__file__).with_name("playback-v1.json").write_text(json.dumps({"version":1,"vectors":vectors},indent=2,ensure_ascii=True)+"\n",encoding="utf-8")
print(f"Wrote {len(vectors)} independent playback vectors")
