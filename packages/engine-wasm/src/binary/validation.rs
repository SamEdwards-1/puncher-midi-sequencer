// Structural validators of cold values (patch, snapshot, delta changes,
// modulation targets): every field the engine indexes or casts is bounded
// here before `value::from_value` types it, because with `panic = "abort"`
// an out-of-range index is a WASM trap. `strict` is the saved-file domain
// (tag 1/2/22/23), lenient the runtime one (19/20/21): a resident value may
// be fractional where a stored one may not. Mirrors the TS `validate.ts`
// checks; a domain added on one side needs the other (BINARY_ABI.md).
use super::{code, err, value::Value, Result};
use crate::model::MAX_SIGNATURES;
pub fn finite(v: &Value) -> Result<f64> {
    let n = v.number()?;
    if n.is_finite() {
        Ok(n)
    } else {
        Err(err(code::MALFORMED, "Expected finite number"))
    }
}
pub fn integer(v: &Value, min: f64, max: f64) -> Result<f64> {
    let n = finite(v)?;
    if n.fract() == 0. && n >= min && n <= max {
        Ok(n)
    } else {
        Err(err(code::MALFORMED, "Integer out of range"))
    }
}
fn bounded(v: &Value, min: f64, max: f64) -> Result<()> {
    let n = finite(v)?;
    if n >= min && n <= max {
        Ok(())
    } else {
        Err(err(code::MALFORMED, "Number out of range"))
    }
}
fn boolean(v: &Value) -> Result<()> {
    if matches!(v, Value::Bool(_)) {
        Ok(())
    } else {
        Err(err(code::MALFORMED, "Expected boolean"))
    }
}
fn string(v: &Value) -> Result<()> {
    if matches!(v, Value::String(_)) {
        Ok(())
    } else {
        Err(err(code::MALFORMED, "Expected string"))
    }
}
fn choice(v: &Value, options: &str) -> Result<()> {
    let s = v.string()?;
    if options.split('|').any(|v| v == s) {
        Ok(())
    } else {
        Err(err(code::MALFORMED, format!("Unknown enum {s}")))
    }
}
fn array(v: &Value, n: usize) -> Result<&[Value]> {
    let a = v.array()?;
    if a.len() == n {
        Ok(a)
    } else {
        Err(err(code::MALFORMED, format!("Expected array length {n}")))
    }
}
fn index(v: &Value, max: f64) -> Result<()> {
    integer(v, 0., max)?;
    Ok(())
}
fn nullable(v: &Value, f: impl FnOnce(&Value) -> Result<()>) -> Result<()> {
    if matches!(v, Value::Null) {
        Ok(())
    } else {
        f(v)
    }
}
fn opt(v: &Value, key: &str, f: impl FnOnce(&Value) -> Result<()>) -> Result<()> {
    if let Some(value) = v.optional(key) {
        if !matches!(value, Value::Undefined) {
            f(value)?
        }
    }
    Ok(())
}
// Enumerations the engine switches on, as `|`-joined lists for `choice`;
// they mirror core/src/entities (paces.ts, types.ts PATTERN_CONDITIONS).
const PACES: &str = "16bar|14bar|12bar|10bar|8bar|6bar|4bar|2bar|1bar|2ndD|2nd|2ndT|4thD|4th|\
                     8thD|4thT|8th|16thD|8thT|16th|32ndD|16thT|32nd|32ndT";
const DIRECTIONS: &str = "fwd|bwd|fwdbwd|bwdfwd|random|random+";
const RULES: &str = "nth|lowest|highest|random|up|down|updown|downup|updown+|downup+|rise|fall|\
                     outsidein|insideout|ends|shuffle|walk|norepeat";
const CONDITIONS: &str = "always|last|notLast|2:2|3:3|4:4|5:5|6:6|7:7|8:8|1x|2x|3x|4x|5x|6x|7x";
const VOICE_SETTINGS: &str = "enabled|pace|gate|rule|transposeAmt|transposeFit|patternLength|\
                              channel|program|preset|euclidHits|euclidLength|euclidRotate";
const SEQUENCER_SETTINGS: &str =
    "pace|tonic|scale|transposeFit|size|direction|loop|transposeAmt|maxNotesPerStep|syncVoices";
const DOT_SETTINGS: &str = "articulation|ratchet|probability|condition";
fn dot(v: &Value, strict: bool) -> Result<()> {
    boolean(v.get("on")?)?;
    choice(v.get("articulation")?, "none|hold|tie")?;
    choice(v.get("accent")?, "none|+|-")?;
    let offset = finite(v.get("velocityOffset")?)?;
    if strict && (offset.fract() != 0. || !(-126.0..=126.).contains(&offset)) {
        return Err(err(code::MALFORMED, "Velocity offset"));
    }
    integer(v.get("ratchet")?, 1., 4.)?;
    let p = finite(v.get("probability")?)?;
    if strict && ![10., 25., 33., 50., 67., 75., 90., 100.].contains(&p) {
        return Err(err(code::MALFORMED, "Probability"));
    }
    // condition's first digit is parsed by the engine, so an unchecked string could panic.
    let s = v.get("condition")?.string()?;
    if !CONDITIONS.split('|').any(|x| x == s) {
        return Err(err(code::MALFORMED, "Pattern condition"));
    }
    Ok(())
}
fn pattern(v: &Value, strict: bool) -> Result<()> {
    for value in array(v, 16)? {
        dot(value, strict)?
    }
    Ok(())
}
fn fit(v: &Value) -> Result<()> {
    choice(v, "up|down|exclude|ignore")
}
fn voice(v: &Value, strict: bool) -> Result<()> {
    boolean(v.get("enabled")?)?;
    choice(v.get("pace")?, PACES)?;
    choice(v.get("rule")?, RULES)?;
    fit(v.get("transposeFit")?)?;
    if strict {
        bounded(v.get("gate")?, 0.1, 1.)?;
        integer(v.get("transposeAmt")?, -24., 24.)?;
        integer(v.get("velocity")?, 1., 127.)?;
    } else {
        finite(v.get("gate")?)?;
        finite(v.get("transposeAmt")?)?;
        finite(v.get("velocity")?)?;
    }
    integer(v.get("patternLength")?, 1., 16.)?;
    integer(v.get("channel")?, 1., 16.)?;
    index(v.get("program")?, 127.)?;
    pattern(v.get("pattern")?, strict)
}
/// A modulation target: `{kind, setting, voice?, dot?}` (ModulationTargetSchema).
fn target(v: &Value) -> Result<()> {
    match v.get("kind")?.string()?.as_str() {
        "voice" => {
            index(v.get("voice")?, 3.)?;
            choice(v.get("setting")?, VOICE_SETTINGS)
        }
        "sequencer" => choice(v.get("setting")?, SEQUENCER_SETTINGS),
        "action" => {
            choice(v.get("setting")?, "hold|sync|flip|transpose")?;
            // Only Sync is per voice; the other actions have no voice field.
            if v.get("setting")?.string()? == "sync" {
                index(v.get("voice")?, 3.)?;
            }
            Ok(())
        }
        "dot" => {
            index(v.get("voice")?, 3.)?;
            index(v.get("dot")?, 15.)?;
            choice(v.get("setting")?, DOT_SETTINGS)
        }
        _ => Err(err(code::MALFORMED, "Unknown target")),
    }
}
/// A patch's time signatures (#457): 1 to MAX_SIGNATURES, bars strictly
/// ascending (meter.rs walks them in order). Mirrors TS checkSignatures.
fn signatures(v: &Value) -> Result<()> {
    let all = v.array()?;
    if all.is_empty() || all.len() > MAX_SIGNATURES {
        return Err(err(code::MALFORMED, "Signatures length"));
    }
    let mut last = 0.;
    for s in all {
        let bar = integer(s.get("bar")?, 1., 9999.)?;
        if bar <= last {
            return Err(err(code::MALFORMED, "Signatures out of order"));
        }
        last = bar;
        integer(s.get("numerator")?, 1., 99.)?;
        let denominator = integer(s.get("denominator")?, 1., 32.)?;
        if ![1., 2., 4., 8., 16., 32.].contains(&denominator) {
            return Err(err(code::MALFORMED, "Unknown enum denominator"));
        }
    }
    Ok(())
}
pub fn patch(v: &Value, strict: bool) -> Result<()> {
    opt(v, "signatures", signatures)?;
    if strict {
        integer(v.get("version")?, 1., 1.)?;
        string(v.get("name")?)?;
        bounded(v.get("tempo")?, 20., 400.)?;
    }
    integer(v.get("size")?, 1., 64.)?;
    choice(v.get("loop")?.get("mode")?, "recorded|all|custom")?;
    index(v.get("loop")?.get("end")?, 63.)?;
    integer(v.get("maxNotesPerStep")?, 1., if strict { 4. } else { 16. })?;
    boolean(v.get("syncVoices")?)?;
    choice(v.get("pace")?, PACES)?;
    choice(v.get("direction")?, DIRECTIONS)?;
    if strict {
        integer(v.get("transposeAmt")?, -24., 24.)?;
    } else {
        finite(v.get("transposeAmt")?)?;
    }
    fit(v.get("transposeFit")?)?;
    nullable(v.get("scale")?, |s| {
        index(s.get("tonic")?, 11.)?;
        string(s.get("name")?)?;
        fit(s.get("fit")?)?;
        let steps = s.get("steps")?.array()?;
        let Some(first) = steps.first() else {
            return Err(err(code::MALFORMED, "Scale size"));
        };
        if steps.len() > 12 || first.number()? != 0. {
            return Err(err(code::MALFORMED, "Scale size"));
        }
        for step in steps {
            index(step, 11.)?
        }
        Ok(())
    })?;
    for step in array(v.get("steps")?, 64)? {
        let notes = step.get("notes")?.array()?;
        if notes.len() > 16 {
            return Err(err(code::MALFORMED, "Notes length"));
        }
        for note in notes {
            if strict {
                index(note, 127.)?
            } else {
                finite(note)?;
            }
        }
        choice(step.get("state")?, "normal|rest|skip")?;
        let jump = step.get("jump")?;
        let rule = jump.get("rule")?;
        choice(rule.get("kind")?, "always|times|every")?;
        let kind = rule.get("kind")?.string()?;
        if kind != "always" {
            integer(
                rule.get("n")?,
                if strict && kind == "every" { 2. } else { 1. },
                if strict && kind == "times" { 7. } else { 8. },
            )?;
        }
        let probability = finite(jump.get("probability")?)?;
        if strict && ![10., 25., 33., 50., 67., 75., 90., 100.].contains(&probability) {
            return Err(err(code::MALFORMED, "Jump probability"));
        }
        nullable(jump.get("dest")?, |v| index(v, 63.))?;
        nullable(jump.get("normal")?, |v| index(v, 63.))?;
        for envelope in step.get("envelopes")?.array()? {
            integer(envelope.get("id")?, -f64::MAX, f64::MAX)?;
            index(envelope.get("cc")?, 127.)?;
            integer(envelope.get("channel")?, 1., 16.)?;
            opt(envelope, "shape", |s| choice(s, "steps|ramps"))?;
            points(envelope.get("points")?, strict)?;
        }
    }
    for value in array(v.get("voices")?, 4)? {
        voice(value, strict)?
    }
    for out in array(v.get("modOuts")?, 8)? {
        choice(
            out.get("source")?,
            "seqX|seqY|phase|actionOr|voice1Random|voice2Random|voice3Random|voice4Random",
        )?;
        boolean(out.get("enabled")?)?;
        index(out.get("cc")?, 127.)?;
        if strict {
            index(out.get("min")?, 127.)?;
            index(out.get("max")?, 127.)?;
            bounded(out.get("smoothing")?, 0., 1.)?;
        } else {
            finite(out.get("min")?)?;
            finite(out.get("max")?)?;
        }
    }
    for modulation in v.get("modulations")?.array()? {
        target(modulation.get("target")?)?;
        index(modulation.get("cc")?, 127.)?;
        for key in ["from", "to"] {
            match modulation.get(key)? {
                Value::Null | Value::Bool(_) | Value::String(_) => {}
                Value::Number(n) if n.is_finite() => {}
                _ => return Err(err(code::MALFORMED, "Modulation value")),
            }
        }
    }
    opt(v, "rhythms", |rhythms| {
        for own in array(rhythms, 4)? {
            for entry in array(own, 64)? {
                nullable(entry, |r| {
                    integer(r.get("patternLength")?, 1., 16.)?;
                    pattern(r.get("pattern")?, strict)
                })?
            }
        }
        Ok(())
    })?;
    opt(v, "presets", |presets| {
        for entry in array(presets, 4)? {
            nullable(entry, |preset| {
                index(preset.get("cc")?, 127.)?;
                let dots = preset.get("dots")?.array()?;
                if dots.is_empty() {
                    return Err(err(code::MALFORMED, "Empty preset range"));
                }
                for dot in dots {
                    nullable(dot, |d| pattern(d, strict))?
                }
                for value in array(preset.get("loops")?, 64)? {
                    if finite(value)? <= 0. {
                        return Err(err(code::MALFORMED, "Preset loop"));
                    }
                }
                Ok(())
            })?
        }
        Ok(())
    })?;
    Ok(())
}
pub fn snapshot(v: &Value) -> Result<()> {
    integer(v.get("rng")?, 0., u32::MAX as f64)?;
    choice(v.get("navigationDirection")?, DIRECTIONS)?;
    index(v.get("selectedVoice")?, 3.)?;
    for key in ["hold", "sync", "flip", "transpose"] {
        boolean(v.get("actions")?.get(key)?)?
    }
    let r = v.get("runtime")?;
    boolean(r.get("started")?)?;
    index(r.get("position")?, 63.)?;
    boolean(r.get("pendingFirstStep")?)?;
    r.get("nextSeqBeat")?.number()?;
    r.get("seqBeat")?.number()?;
    boolean(r.get("directionState")?.get("forward")?)?;
    nullable(r.get("queued")?, |v| index(v, 63.))?;
    for value in array(r.get("jumpCounts")?, 64)? {
        integer(value, 0., f64::MAX)?;
    }
    for own in array(r.get("voices")?, 4)? {
        own.get("nextBeat")?.number()?;
        integer(own.get("patternIndex")?, 0., u32::MAX as f64)?;
        for value in array(own.get("conditionCounts")?, 16)? {
            integer(value, 0., f64::MAX)?;
        }
        nullable(own.get("lastPlayed")?, boolean)?;
        nullable(own.get("cursor")?, |c| {
            integer(c.get("index")?, i32::MIN as f64, i32::MAX as f64)?;
            boolean(c.get("forward")?)?;
            boolean(c.get("longStep")?)?;
            nullable(c.get("lastIndex")?, |v| {
                integer(v, 0., u32::MAX as f64)?;
                Ok(())
            })?;
            nullable(c.get("lastNote")?, |v| {
                v.number()?;
                Ok(())
            })?;
            let order = c.get("order")?.array()?;
            if order.len() > 16 {
                return Err(err(code::MALFORMED, "Shuffle order length"));
            }
            #[allow(
                clippy::cast_precision_loss,
                reason = "order.len() is 1..=16 inside the loop"
            )]
            for v in order {
                integer(v, 0., (order.len() - 1) as f64)?;
            }
            Ok(())
        })?;
        nullable(own.get("activeNote")?, |n| {
            n.get("note")?.number()?;
            integer(n.get("channel")?, 1., 16.)?;
            n.get("offBeat")?.number()?;
            Ok(())
        })?;
        nullable(own.get("program")?, |p| {
            integer(p.get("channel")?, 1., 16.)?;
            index(p.get("program")?, 127.)
        })?;
    }
    nullable(r.get("envelope")?, |e| {
        index(e.get("step")?, 63.)?;
        for key in ["startBeat", "lengthBeats", "nextBeat"] {
            e.get(key)?.number()?;
        }
        if let Value::Object(sent) = e.get("sent")? {
            for (key, value) in sent {
                let key =
                    String::from_utf16(key).map_err(|_| err(code::MALFORMED, "Envelope key"))?;
                let number: f64 = key
                    .parse()
                    .map_err(|_| err(code::MALFORMED, "Envelope key"))?;
                if !number.is_finite()
                    || number.fract() != 0.
                    || ryu_js::Buffer::new().format(number) != key
                {
                    return Err(err(code::MALFORMED, "Envelope key spelling"));
                }
                value.number()?;
            }
        } else {
            return Err(err(code::MALFORMED, "Sent map"));
        }
        Ok(())
    })?;
    Ok(())
}
pub fn cold(tag: u16, v: &Value) -> Result<()> {
    if v.optional("kind").is_some() {
        return Err(err(code::MALFORMED, "Unexpected discriminator"));
    }
    match tag {
        23 => delta(v),
        1 | 19 => {
            patch(v.get("patch")?, tag == 1)?;
            let options = v.get("options")?;
            opt(options, "seed", |s| {
                s.number()?;
                Ok(())
            })?;
            opt(options, "accentAmount", |s| {
                finite(s)?;
                Ok(())
            })?;
            opt(options, "from", snapshot)
        }
        2 | 20 => patch(v.get("patch")?, tag == 2),
        12 | 42 => snapshot(v.get("snapshot")?),
        43 => {
            v.get("beat")?.number()?;
            nullable(v.get("step")?, |v| index(v, 63.))?;
            snapshot(v.get("from")?)
        }
        14 => {
            choice(v.get("mode")?, "round|step|events")?;
            integer(v.get("budget")?, 0., u32::MAX as f64)?;
            opt(v, "patch", |p| patch(p, true))?;
            opt(v, "from", snapshot)?;
            opt(v, "step", |s| index(s, 63.))?;
            opt(v, "accentAmount", |s| {
                finite(s)?;
                Ok(())
            })?;
            if v.get("mode")?.string()? == "round" {
                snapshot(v.get("from")?)
            } else {
                index(v.get("step")?, 63.)
            }
        }
        15 => {
            opt(v, "patch", |p| patch(p, true))?;
            integer(v.get("budget")?, 0., u32::MAX as f64)?;
            let o = v.get("options")?;
            for voice in o.get("voices")?.array()? {
                index(voice, 3.)?
            }
            for cc in o.get("ccs")?.array()? {
                index(cc.get("cc")?, 127.)?;
                integer(cc.get("channel")?, 1., 16.)?;
            }
            choice(o.get("layout")?, "perVoice|combined")?;
            integer(o.get("passes")?, 1., f64::MAX)?;
            opt(o, "modulationCCs", boolean)?;
            opt(o, "seed", |s| {
                s.number()?;
                Ok(())
            })?;
            opt(o, "accentAmount", |s| {
                finite(s)?;
                Ok(())
            })?;
            opt(v, "from", snapshot)?;
            opt(v, "step", |s| index(s, 63.))
        }
        _ => Err(err(code::MALFORMED, "Unknown cold tag")),
    }
}

pub fn delta(v: &Value) -> Result<()> {
    super::identity(v.get("baseRevision")?.number()?)?;
    let changes = v.get("changes")?.array()?;
    if changes.is_empty() || changes.len() > 64 {
        return Err(err(code::MALFORMED, "Patch change limit"));
    }
    for c in changes {
        let kind = c.get("kind")?.string()?;
        let allowed = match kind.as_str() {
            "root" => &["kind", "fields"][..],
            "envelopes" => &["kind", "step", "value"][..],
            _ => &["kind", "index", "fields"][..],
        };
        let Value::Object(entries) = c else {
            return Err(err(code::MALFORMED, "Patch change object"));
        };
        for key in entries.keys() {
            let key =
                String::from_utf16(key).map_err(|_| err(code::MALFORMED, "Patch change key"))?;
            if !allowed.contains(&key.as_str()) {
                return Err(err(code::MALFORMED, "Unknown patch change key"));
            }
        }
        if kind == "envelopes" {
            index(c.get("step")?, 63.)?;
            for e in c.get("value")?.array()? {
                envelope(e, true)?;
            }
            continue;
        }
        if kind == "modOut" {
            index(c.get("index")?, 7.)?;
        } else if kind == "voice" {
            index(c.get("index")?, 3.)?
        } else if kind == "step" {
            index(c.get("index")?, 63.)?
        } else if kind != "root" {
            return Err(err(code::MALFORMED, "Patch change kind"));
        }
        let Value::Object(fields) = c.get("fields")? else {
            return Err(err(code::MALFORMED, "Patch fields"));
        };
        if fields.is_empty() {
            return Err(err(code::MALFORMED, "Empty patch fields"));
        }
        for (key, value) in fields {
            let key = String::from_utf16(key).map_err(|_| err(code::MALFORMED, "Patch key"))?;
            match (kind.as_str(), key.as_str()) {
                ("modOut", "source") => choice(
                    value,
                    "seqX|seqY|phase|actionOr|voice1Random|voice2Random|voice3Random|voice4Random",
                )?,
                ("modOut", "enabled") => boolean(value)?,
                ("modOut", "cc" | "min" | "max") => index(value, 127.)?,
                ("modOut", "smoothing") => bounded(value, 0., 1.)?,
                ("root", "name") => string(value)?,
                ("root", "tempo") => bounded(value, 20., 400.)?,
                ("root", "size") => {
                    integer(value, 1., 64.)?;
                }
                ("root", "maxNotesPerStep") => {
                    integer(value, 1., 4.)?;
                }
                ("root", "syncVoices") | ("voice", "enabled") => boolean(value)?,
                ("root" | "voice", "pace") => choice(value, PACES)?,
                ("root", "direction") => choice(value, DIRECTIONS)?,
                ("root" | "voice", "transposeAmt") => {
                    integer(value, -24., 24.)?;
                }
                ("root" | "voice", "transposeFit") => fit(value)?,
                ("root", "loop") => {
                    choice(value.get("mode")?, "recorded|all|custom")?;
                    index(value.get("end")?, 63.)?;
                }
                ("root", "scale") => nullable(value, scale)?,
                ("voice", "gate") => bounded(value, 0.1, 1.)?,
                ("voice", "velocity") => {
                    integer(value, 1., 127.)?;
                }
                ("voice", "channel") => {
                    integer(value, 1., 16.)?;
                }
                ("voice", "program") => index(value, 127.)?,
                ("voice", "patternLength") => {
                    integer(value, 1., 16.)?;
                }
                ("voice", "rule") => choice(value, RULES)?,
                ("voice", "pattern") => pattern(value, true)?,
                ("step", "notes") => {
                    let a = value.array()?;
                    if a.len() > 16 {
                        return Err(err(code::MALFORMED, "Notes limit"));
                    }
                    for n in a {
                        index(n, 127.)?;
                    }
                }
                ("step", "state") => choice(value, "normal|rest|skip")?,
                ("step", "jump") => jump(value, true)?,
                _ => return Err(err(code::MALFORMED, "Unknown patch field")),
            }
        }
    }
    Ok(())
}
fn scale(v: &Value) -> Result<()> {
    index(v.get("tonic")?, 11.)?;
    string(v.get("name")?)?;
    fit(v.get("fit")?)?;
    let steps = v.get("steps")?.array()?;
    let Some(first) = steps.first() else {
        return Err(err(code::MALFORMED, "Scale size"));
    };
    if steps.len() > 12 || first.number()? != 0. {
        return Err(err(code::MALFORMED, "Scale size"));
    }
    let mut previous = -1.;
    for s in steps {
        index(s, 11.)?;
        let current = s.number()?;
        if current <= previous {
            return Err(err(code::MALFORMED, "Noncanonical scale"));
        }
        previous = current;
    }
    Ok(())
}
fn jump(v: &Value, strict: bool) -> Result<()> {
    let rule = v.get("rule")?;
    let kind = rule.get("kind")?.string()?;
    choice(rule.get("kind")?, "always|times|every")?;
    if kind != "always" {
        integer(
            rule.get("n")?,
            if strict && kind == "every" { 2. } else { 1. },
            if strict && kind == "times" { 7. } else { 8. },
        )?;
    }
    let p = finite(v.get("probability")?)?;
    if strict && ![10., 25., 33., 50., 67., 75., 90., 100.].contains(&p) {
        return Err(err(code::MALFORMED, "Jump probability"));
    }
    nullable(v.get("dest")?, |v| index(v, 63.))?;
    nullable(v.get("normal")?, |v| index(v, 63.))
}
fn envelope(v: &Value, strict: bool) -> Result<()> {
    integer(v.get("id")?, -f64::MAX, f64::MAX)?;
    index(v.get("cc")?, 127.)?;
    integer(v.get("channel")?, 1., 16.)?;
    opt(v, "shape", |s| choice(s, "steps|ramps"))?;
    let mut previous = f64::NEG_INFINITY;
    for p in v.get("points")?.array()? {
        let time = finite(p.get("time")?)?;
        let value = finite(p.get("value")?)?;
        if time < previous
            || time < 0.
            || strict && (time > 64. || !(0.0..=127.).contains(&value) || value.fract() != 0.)
        {
            return Err(err(code::MALFORMED, "Envelope point"));
        }
        previous = time;
    }
    Ok(())
}

// Keep domain checks at cold validation, after the entire graph has parsed.
fn points(v: &Value, strict: bool) -> Result<()> {
    let mut previous = f64::NEG_INFINITY;
    let mut check = |time: f64, value: f64| {
        if time < previous
            || time < 0.
            || strict && (time > 64. || !(0.0..=127.).contains(&value) || value.fract() != 0.)
        {
            return Err(err(code::MALFORMED, "Invalid envelope points"));
        }
        previous = time;
        Ok(())
    };
    if let Value::Points(points) = v {
        for [time, value] in points {
            check(
                finite(&Value::Number(*time))?,
                finite(&Value::Number(*value))?,
            )?;
        }
    } else {
        for point in v.array()? {
            check(finite(point.get("time")?)?, finite(point.get("value")?)?)?;
        }
    }
    Ok(())
}
