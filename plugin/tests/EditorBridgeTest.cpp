// CTest for the editor bridge's bounds (#426): what must fail safely before
// any message reaches the protocol, and the outbox's overflow rule. The
// protocol (handshake, stale, malformed, oversized through the real entry)
// is driven against the built bundle by plugin/tests/host/HostSmokeTest.
// Each test is named for the failure it prevents; exit 0 = all passed.
#include "EditorBridge.h"
#include "HostGestures.h"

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

// === Host gestures (#570, HostGestures.h) ====================================

static std::string Played(const puncher::HostGestures::Calls& calls)
{
  std::string out;
  for (int i = 0; i < calls.count; i++)
  {
    const auto kind = calls.list[i].kind;
    out += kind == puncher::HostGestures::Kind::Begin ? "b" : kind == puncher::HostGestures::Kind::Perform ? "p" : "e";
    out += std::to_string(calls.list[i].id) + " ";
  }
  return out;
}

static void a_drag_records_one_host_gesture_from_press_to_release_not_one_per_value()
{
  puncher::HostGestures g;
  puncher::HostGestures::Calls calls;
  g.Pointer(true, calls);
  for (int i = 0; i < 3; i++) g.EditorEdits(1u << puncher::kParamAccent, calls);
  const std::string during = Played(calls);
  g.Pointer(false, calls);
  Check(during == "b9 p9 p9 p9 " && Played(calls) == "b9 p9 p9 p9 e9 ",
        "gestures: a drag is one begin, a perform per value and one end at the release");
  puncher::HostGestures::Calls key;
  g.EditorEdits((1u << puncher::kParamHold) | (1u << puncher::kParamPace), key);
  Check(Played(key) == "b0 p0 e0 b10 p10 e10 " && g.Open() == 0,
        "gestures: an edit with the pointer up (a key, a click) is begin, perform, end at once");
  puncher::HostGestures::Calls closed;
  g.Pointer(true, closed);
  g.EditorEdits(1u << puncher::kParamMute1, closed);
  g.Release(closed);
  Check(Played(closed) == "b4 p4 e4 " && g.Open() == 0 && !g.PointerDown(),
        "gestures: an editor closing mid-drag ends its gesture, none is left open in the host");
}

static void a_cc_knob_turn_is_one_gesture_that_ends_once_the_cc_is_quiet()
{
  puncher::HostGestures g;
  puncher::HostGestures::Calls calls;
  const uint32_t solo = 1u << puncher::kParamSolo;
  g.CcMoves(solo, 1000, calls);
  g.CcMoves(solo, 1100, calls);
  g.Tick(1350, calls);  // 250 ms after the last move: still turning
  const std::string turning = Played(calls);
  g.Tick(1400, calls);
  Check(turning == "b8 p8 p8 " && Played(calls) == "b8 p8 p8 e8 ",
        "gestures: a CC's moves are one gesture, ended 300 ms after the last");
  puncher::HostGestures::Calls both;
  g.Pointer(true, both);
  g.EditorEdits(solo, both);
  g.CcMoves(solo, 2000, both);
  g.Pointer(false, both);  // the CC still holds it
  const std::string held = Played(both);
  g.Tick(2300, both);
  Check(held == "b8 p8 p8 " && Played(both) == "b8 p8 p8 e8 ",
        "gestures: the editor and a CC moving one parameter share one gesture, ended when both let go");
}

static void the_editors_pointer_is_taken_once_and_a_new_page_lets_go_of_it()
{
  EditorBridge bridge;
  std::vector<std::string> out;
  bridge.Receive(Json{{"type", "hello"}, {"protocol", 1}}, out);
  const std::string session = Json::parse(out.at(0), nullptr, false).value("session", "");
  bool down = true;
  bridge.TakePointer(down);  // the hello's
  out.clear();
  bridge.Receive(Json{{"type", "pointer"}, {"session", session}, {"requestId", 1}, {"down", true}}, out);
  const bool taken = bridge.TakePointer(down) && down;
  Check(Json::parse(out.at(0), nullptr, false).value("type", "") == "ack" && taken && !bridge.TakePointer(down),
        "pointer: a press is taken once");
  out.clear();
  bridge.Receive(Json{{"type", "pointer"}, {"session", session}, {"requestId", 2}, {"down", 1}}, out);
  Check(Json::parse(out.at(0), nullptr, false).value("code", "") == "malformed" && !bridge.TakePointer(down),
        "pointer: down must be a boolean");
  bridge.Disconnect();
  Check(bridge.TakePointer(down) && !down, "pointer: a closed editor's pointer is up");
}

static void a_cc_learn_binds_the_next_cc_and_the_editor_is_told()
{
  EditorBridge bridge;
  puncher::CcBindings bindings;
  bridge.AttachCcBindings(&bindings);
  std::vector<std::string> out;
  bridge.Receive(Json{{"type", "hello"}, {"protocol", 1}}, out);
  const Json ready = Json::parse(out.at(0), nullptr, false);
  const std::string session = ready.value("session", "");
  Check(ready["ccBindings"]["bindings"].empty() && ready["ccBindings"]["learning"].is_null(),
        "ccBindings: ready carries none for a fresh instance");
  out.clear();
  bridge.Receive(Json{{"type", "bindCC"}, {"session", session}, {"requestId", 1}, {"param", 5}, {"learn", true}}, out);
  const Json learning = out.size() == 2 ? Json::parse(out[1], nullptr, false) : Json();
  Check(learning["ccBindings"]["learning"] == 5, "ccBindings: bindCC arms the learn and says so");
  bindings.OnCC(0, 74, 100);  // the process thread
  out.clear();
  const bool bound = bridge.ServiceCcBindings(out);
  const Json pushed = out.empty() ? Json() : Json::parse(out[0], nullptr, false);
  Check(bound && pushed["ccBindings"]["bindings"] == Json::array({Json{{"param", 5}, {"channel", 1}, {"cc", 74}}}) &&
          pushed["ccBindings"]["learning"].is_null(),
        "ccBindings: the next CC binds, channel 1 to 16 on the wire");
  out.clear();
  bridge.Receive(Json{{"type", "unbindCC"}, {"session", session}, {"requestId", 2}, {"param", 5}}, out);
  Check(bindings.List().empty() && bridge.Counters().bindingChanges == 2, "ccBindings: unbindCC removes it");
  out.clear();
  bridge.Receive(Json{{"type", "bindCC"}, {"session", session}, {"requestId", 3}, {"param", 13}, {"learn", true}}, out);
  Check(Json::parse(out.at(0), nullptr, false).value("code", "") == "malformed" && bindings.Learning() == -1,
        "ccBindings: a parameter past the table changes nothing");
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
  a_drag_records_one_host_gesture_from_press_to_release_not_one_per_value();
  a_cc_knob_turn_is_one_gesture_that_ends_once_the_cc_is_quiet();
  the_editors_pointer_is_taken_once_and_a_new_page_lets_go_of_it();
  a_cc_learn_binds_the_next_cc_and_the_editor_is_told();
  std::printf("%s: %d failure(s)\n", gFailures ? "FAILED" : "PASSED", gFailures);
  return gFailures ? 1 : 0;
}
