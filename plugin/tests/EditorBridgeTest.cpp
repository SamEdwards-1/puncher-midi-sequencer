// CTest for the editor bridge's bounds (#426): what must fail safely before
// any message reaches the protocol, and the outbox's overflow rule. The
// protocol (handshake, stale, malformed, oversized through the real entry)
// is driven against the built bundle by plugin/tests/host/HostSmokeTest.
// Each test is named for the failure it prevents; exit 0 = all passed.
#include "EditorBridge.h"

#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

using puncher::BridgeOutbox;
using puncher::DragFile;
using puncher::EditorBridge;
using puncher::Json;

static int gFailures = 0;

static void Check(bool ok, const char* what)
{
  std::printf("%s %s\n", ok ? "ok  " : "FAIL", what);
  if (!ok) gFailures++;
}

static void deep_nesting_is_refused_before_the_recursive_parser_sees_it()
{
  // 1 MiB of '[' would overflow nlohmann's recursive parser's stack
  const std::string deep(1 << 20, '[');
  Json out;
  const char* code = nullptr;
  Check(!EditorBridge::ParseBounded(deep, out, code) && code && std::string(code) == "limit",
        "1 MiB of nested arrays refused as limit, not parsed");
  std::string ok64 = std::string(64, '[') + std::string(64, ']');
  Check(EditorBridge::ParseBounded(ok64, out, code), "64 levels of nesting accepted");
  std::string over = std::string(65, '[') + std::string(65, ']');
  Check(!EditorBridge::ParseBounded(over, out, code), "65 levels refused");
}

static void brackets_inside_strings_do_not_count_as_nesting()
{
  const std::string text = "{\"name\":\"" + std::string(200, '[') + "\\\"[[\"}";
  Json out;
  const char* code = nullptr;
  Check(EditorBridge::ParseBounded(text, out, code), "a name full of brackets parses");
}

static void a_message_over_the_cap_is_refused_unparsed()
{
  std::string big = "\"" + std::string(puncher::kMaxMessageBytes, 'a') + "\"";
  Json out;
  const char* code = nullptr;
  Check(!EditorBridge::ParseBounded(big, out, code) && std::string(code) == "limit",
        "a message one byte over 16 MiB refused as limit");
}

static void invalid_utf8_is_malformed_not_accepted()
{
  const std::string text = "{\"type\":\"hello\",\"x\":\"\xC3\x28\"}";
  Json out;
  const char* code = nullptr;
  Check(!EditorBridge::ParseBounded(text, out, code) && std::string(code) == "malformed",
        "ill-formed UTF-8 refused as malformed");
}

static void an_overflowing_number_is_malformed_without_throwing()
{
  // nlohmann's throwing parse raises out_of_range for 1e999; through a COM
  // callback that would take the host down. ParseBounded must not throw.
  const std::string text =
    "{\"type\":\"patch\",\"requestId\":1,\"baseRevision\":0,\"engine\":\"\","
    "\"patch\":{\"tempo\":1e999,\"voices\":[{},{},{},{}],\"steps\":[{}]}}";
  Json out;
  const char* code = nullptr;
  Check(!EditorBridge::ParseBounded(text, out, code) && std::string(code) == "malformed",
        "1e999 refused as malformed, no exception");
}

static void a_non_finite_tempo_never_becomes_native_state()
{
  // a NaN can't come from JSON text, but the patch check must not rely on that
  EditorBridge bridge;
  std::vector<std::string> out;
  bridge.Receive(Json{{"type", "hello"}, {"protocol", 1}}, out);
  const Json ready = Json::parse(out.at(0), nullptr, false);
  Json patch = {{"type", "patch"}, {"requestId", 1}, {"baseRevision", 0}, {"engine", ""},
                {"session", ready["session"]},
                {"patch", {{"name", "NaN"}, {"tempo", 120}, {"voices", {Json::object(), Json::object(),
                                                       Json::object(), Json::object()}},
                           {"steps", Json::array({Json{{"x", std::nan("")}}})}}}};
  out.clear();
  bridge.Receive(patch, out);
  const Json reply = Json::parse(out.at(0), nullptr, false);
  Check(reply["type"] == "error" && reply["code"] == "malformed", "a NaN in the patch refused");
  Check(bridge.Revision() == 0 && bridge.Patch().is_null(), "native state unchanged");
}

static void a_nameless_patch_never_becomes_what_a_reopened_editor_reads()
{
  // the editor's withPatchName reads patch.name on every ready and resync
  EditorBridge bridge;
  std::vector<std::string> out;
  bridge.Receive(Json{{"type", "hello"}, {"protocol", 1}}, out);
  const Json ready = Json::parse(out.at(0), nullptr, false);
  Json patch = {{"type", "patch"}, {"requestId", 1}, {"baseRevision", 0}, {"engine", ""},
                {"session", ready["session"]},
                {"patch", {{"tempo", 120}, {"voices", {Json::object(), Json::object(),
                                                       Json::object(), Json::object()}},
                           {"steps", Json::array({Json::object()})}}}};
  out.clear();
  bridge.Receive(patch, out);
  const Json reply = Json::parse(out.at(0), nullptr, false);
  Check(reply["code"] == "malformed" && reply["message"] == "patch.name is not a string",
        "a patch with no name refused by its outline");
}

static void a_dragged_name_can_never_leave_the_drag_folder()
{
  // the name becomes a path under %LOCALAPPDATA%\Puncher\...\drag (FileDrag.cpp)
  EditorBridge bridge;
  std::vector<std::string> out;
  bridge.Receive(Json{{"type", "hello"}, {"protocol", 1}}, out);
  const Json ready = Json::parse(out.at(0), nullptr, false);
  const char* midi = "TVRoZAAAAAYAAAABAGA=";  // a 14-byte MThd header
  int id = 0;
  auto drag = [&](const std::string& name, const char* bytes) {
    out.clear();
    bridge.Receive(Json{{"type", "dragMidi"}, {"requestId", ++id}, {"session", ready["session"]},
                        {"name", name}, {"midi", bytes}}, out);
    return Json::parse(out.at(0), nullptr, false);
  };
  DragFile taken;
  for (const char* bad : {"..\\..\\evil.mid", "a/b.mid", "C:x.mid", "step.txt", ".mid", " .mid",
                          "NUL.mid", "con .mid", "Com1.mid", "lpt9.x.mid"})
    Check(drag(bad, midi)["type"] == "error" && !bridge.TakeDrag(taken), bad);
  Check(drag("Bassline step 2.mid", "not base64")["code"] == "malformed", "bad base64 refused");
  Check(drag("Bassline step 2.mid", "AAAA")["code"] == "malformed", "not a MIDI file refused");
  Check(drag("Bassline step 2.mid", midi)["type"] == "ack", "a step's file accepted");
  Check(bridge.TakeDrag(taken) && taken.name == "Bassline step 2.mid" && taken.bytes.size() == 14,
        "and handed over once");
  Check(!bridge.TakeDrag(taken), "only once");
}

static void a_stalled_editor_cannot_grow_the_outbox_without_bound()
{
  BridgeOutbox outbox(4, 1024);
  for (int i = 0; i < 4; i++) outbox.Push("{\"n\":" + std::to_string(i) + "}");
  Check(outbox.Size() == 4 && !outbox.TakeOverflow(), "fills to its cap");
  outbox.Push("{\"n\":4}");
  Check(outbox.Empty() && outbox.Dropped() == 1, "past the cap it drops everything queued");
  Check(outbox.TakeOverflow(), "and asks for one resync once drained");
  Check(!outbox.TakeOverflow(), "only one");
  BridgeOutbox bytes(100, 10);
  bytes.Push(std::string(11, 'x'));
  Check(bytes.Empty() && bytes.TakeOverflow(), "a byte cap overflows the same way");
}

static void a_voice_port_choice_is_checked_and_taken_once()
{
  EditorBridge bridge;
  std::vector<std::string> out;
  bridge.Receive(Json{{"type", "hello"}, {"protocol", 1}}, out);
  const std::string session = Json::parse(out.at(0), nullptr, false).value("session", "");
  const auto send = [&](int id, Json body) {
    body["session"] = session;
    body["requestId"] = id;
    out.clear();
    bridge.Receive(body, out);
    return out.empty() ? Json() : Json::parse(out[0], nullptr, false);
  };
  puncher::VoicePortRequest request;
  Check(send(9001, {{"type", "voicePort"}, {"voice", 1}, {"port", "Port A"}}).value("type", "") == "ack" &&
          bridge.TakeVoicePortRequest(request) && request.voice == 1 && request.port == "Port A",
        "voicePort: a voice and a name are taken");
  Check(!bridge.TakeVoicePortRequest(request), "voicePort: taken once");
  Check(send(9002, {{"type", "voicePort"}, {"voice", 1}, {"port", nullptr}}).value("type", "") == "ack" &&
          bridge.TakeVoicePortRequest(request) && request.port.empty(),
        "voicePort: null is none");
  int id = 9003;
  const auto refused = [&](int voice, Json port) {
    Json bad = Json::object();
    bad["type"] = "voicePort";
    bad["voice"] = voice;
    bad["port"] = std::move(port);
    return send(id++, std::move(bad)).value("code", "") == "malformed" && !bridge.TakeVoicePortRequest(request);
  };
  Check(refused(4, "x"), "voicePort: a voice past the last changes nothing");
  Check(refused(0, ""), "voicePort: an empty name changes nothing");
  Check(refused(0, 3), "voicePort: a port that isn't a name changes nothing");
  Check(refused(0, std::string(puncher::kMaxPortNameBytes + 1, 'x')), "voicePort: a name past the bound changes nothing");
  Check(send(9020, {{"type", "refreshVoicePorts"}}).value("type", "") == "ack" && bridge.TakeVoicePortRefresh() &&
          !bridge.TakeVoicePortRefresh(),
        "refreshVoicePorts: taken once");
  puncher::VoicePortsInfo info;
  info.available = {"Port A", "Caf\xC3\xA9"};
  info.voices[2] = "Gone";
  bridge.SetVoicePorts(info);
  const Json pushed = Json::parse(bridge.VoicePortsMessage(), nullptr, false);
  Check(pushed.value("type", "") == "voicePorts" && pushed["ports"]["available"].size() == 2 &&
          pushed["ports"]["voices"].size() == 4 && pushed["ports"]["voices"][2] == "Gone" &&
          pushed["ports"]["voices"][0].is_null(),
        "voicePorts: the push names the ports and each voice's");
}

int main()
{
  setvbuf(stdout, nullptr, _IONBF, 0);  // a crash still shows how far it got
  deep_nesting_is_refused_before_the_recursive_parser_sees_it();
  brackets_inside_strings_do_not_count_as_nesting();
  a_message_over_the_cap_is_refused_unparsed();
  invalid_utf8_is_malformed_not_accepted();
  an_overflowing_number_is_malformed_without_throwing();
  a_non_finite_tempo_never_becomes_native_state();
  a_nameless_patch_never_becomes_what_a_reopened_editor_reads();
  a_dragged_name_can_never_leave_the_drag_folder();
  a_stalled_editor_cannot_grow_the_outbox_without_bound();
  a_voice_port_choice_is_checked_and_taken_once();
  std::printf("%s: %d failure(s)\n", gFailures ? "FAILED" : "PASSED", gFailures);
  return gFailures ? 1 : 0;
}
