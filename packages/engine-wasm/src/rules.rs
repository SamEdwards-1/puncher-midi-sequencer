// Musical rules shared by the engine: rounding, paces, the seeded RNG,
// conditions, grid geometry, note picking and scale fitting. Ports of the
// core's TypeScript rules; parity is checked against TS fixtures.
// Nothing here allocates (#424): pickers that once collected candidate
// vectors pick the k-th admitted item instead, with the same RNG draws.
use crate::{model::*, modulation::ScaleView};

pub fn round(x: f64) -> f64 {
    let floor = x.floor();
    let rounded = if x - floor < 0.5 { floor } else { floor + 1.0 };
    if rounded == 0.0 && x.is_sign_negative() {
        -0.0
    } else {
        rounded
    }
}

pub fn grid(x: f64) -> f64 {
    round(x * 48.0) / 48.0
}
pub const PACES: [&str; 24] = [
    "16bar", "14bar", "12bar", "10bar", "8bar", "6bar", "4bar", "2bar", "1bar", "2ndD", "2nd",
    "2ndT", "4thD", "4th", "8thD", "4thT", "8th", "16thD", "8thT", "16th", "32ndD", "16thT",
    "32nd", "32ndT",
];
pub fn pace(id: &str) -> f64 {
    const BEATS: [f64; 24] = [
        64.0,
        56.0,
        48.0,
        40.0,
        32.0,
        24.0,
        16.0,
        8.0,
        4.0,
        3.0,
        2.0,
        4.0 / 3.0,
        1.5,
        1.0,
        0.75,
        2.0 / 3.0,
        0.5,
        0.375,
        1.0 / 3.0,
        0.25,
        0.1875,
        1.0 / 6.0,
        0.125,
        1.0 / 12.0,
    ];
    #[allow(
        clippy::indexing_slicing,
        reason = "BEATS and PACES are parallel 24-entry tables; position() is below 24"
    )]
    BEATS[PACES.iter().position(|s| *s == id).expect("validated pace")]
}
/// How many bars a pace counted in bars is (#457), or None for a note
/// value: paces.ts paceBars. Its length is the meter's (meter.rs).
pub fn pace_bars(id: &str) -> Option<f64> {
    id.strip_suffix("bar")
        .and_then(|n| n.parse::<u8>().ok())
        .map(f64::from)
}
pub fn random(state: &mut u32) -> f64 {
    *state = state.wrapping_add(0x6d2b79f5);
    let mut t = *state;
    t = (t ^ (t >> 15)).wrapping_mul(t | 1);
    t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
    (t ^ (t >> 14)) as f64 / 4294967296.0
}
pub fn probability(chance: f64, rng: &mut u32) -> bool {
    chance == 100.0 || random(rng) * 100.0 < chance
}
// Every other condition (validation::CONDITIONS) is "<digit>:<digit>" or
// "<digit>x", so its first char is the digit the rule counts with.
#[allow(clippy::cast_precision_loss, reason = "n is a single decimal digit")]
pub fn condition(c: &str, pass: f64, last: Option<bool>) -> bool {
    match c {
        "always" => true,
        "last" => last == Some(true),
        "notLast" => last != Some(true),
        _ => {
            let n = c
                .chars()
                .next()
                .and_then(|digit| digit.to_digit(10))
                .expect("validated condition starts with a digit") as usize;
            if c.ends_with('x') {
                (pass % (n + 1) as f64) < n as f64
            } else {
                pass % n as f64 == (n - 1) as f64
            }
        }
    }
}
// validation::patch admits `n` as 1..=8 whenever the kind is not "always".
#[allow(clippy::cast_precision_loss, reason = "n is 1..=8")]
pub fn jump_rule(rule: &JumpRule, count: f64) -> bool {
    match (rule.kind.as_str(), rule.n) {
        ("times", Some(n)) => (count % (n + 1) as f64) < n as f64,
        ("every", Some(n)) => count % n as f64 == (n - 1) as f64,
        _ => true,
    }
}
// Grid geometry: size is 1..=64 (validation::patch), so its square root
// rounds up to at most 8 and both casts are exact.
#[allow(
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "size <= 64; ceil(sqrt(size)) <= 8"
)]
pub fn view(index: usize, size: usize, flip: bool, loop_end: usize) -> usize {
    let length = loop_end.min(size - 1) + 1;
    if !flip || index >= length {
        return index;
    }
    let width = (size as f64).sqrt().ceil() as usize;
    let rows = length.div_ceil(width);
    let tall = length - (rows - 1) * width;
    if index < tall * rows {
        index % rows * width + index / rows
    } else {
        let past = index - tall * rows;
        past % (rows - 1) * width + tall + past / (rows - 1)
    }
}
#[allow(
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "size <= 64; ceil(sqrt(size)) <= 8"
)]
pub fn position_of(step: usize, size: usize, flip: bool, loop_end: usize) -> usize {
    let length = loop_end.min(size - 1) + 1;
    if !flip || step >= length {
        return step;
    }
    let width = (size as f64).sqrt().ceil() as usize;
    let rows = length.div_ceil(width);
    let tall = length - (rows - 1) * width;
    let row = step / width;
    let col = step % width;
    if col < tall {
        col * rows + row
    } else {
        tall * rows + (col - tall) * (rows - 1) + row
    }
}
pub fn content(s: &Step) -> bool {
    !s.notes.is_empty() || s.envelopes.iter().any(|e| !e.points.is_empty()) || s.state == "rest"
}
#[allow(
    clippy::indexing_slicing,
    reason = "i < p.size <= 64 = p.steps.len() (validation::patch)"
)]
pub fn loop_end(p: &Patch) -> usize {
    match p.r#loop.mode.as_str() {
        "all" => p.size - 1,
        "custom" => p.r#loop.end.min(p.size - 1),
        _ => (0..p.size)
            .rev()
            .find(|i| content(&p.steps[*i]))
            .unwrap_or(0),
    }
}
#[allow(
    clippy::indexing_slicing,
    reason = "view() returns an index below p.size <= 64 = p.steps.len()"
)]
/// Writes the playable positions into `out` (cleared first). `out` holds at
/// most 64 (loop end < size <= 64), so reserved storage never grows.
pub fn playable_into(p: &Patch, flip: bool, out: &mut Vec<usize>) {
    let end = loop_end(p);
    out.clear();
    out.extend((0..=end).filter(|i| p.steps[view(*i, p.size, flip, end)].state != "skip"));
}
/// The `k`-th item of `items` that `keep` admits. Picks the same entry as
/// collecting the admitted items and indexing them, without the vector.
fn nth_kept<T: Copy>(items: &[T], keep: impl Fn(T) -> bool, k: usize) -> Option<T> {
    items.iter().copied().filter(|i| keep(*i)).nth(k)
}
// random(rng) is in [0, 1), so `(random * len).floor() as usize` is an index
// below len, and len <= 64 playable steps is exact in an f64.
#[allow(
    clippy::indexing_slicing,
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "steps.len() >= 2 where steps[1] and steps[len - 2] are read; random picks are below len"
)]
pub fn next_step(
    d: &str,
    current: usize,
    steps: &[usize],
    state: &mut DirectionState,
    rng: &mut u32,
) -> usize {
    let (Some(&first), Some(&last)) = (steps.first(), steps.last()) else {
        return current;
    };
    let above = || steps.iter().find(|i| **i > current).copied();
    let below = || steps.iter().rev().find(|i| **i < current).copied();
    match d {
        "fwd" => above().unwrap_or(first),
        "bwd" => below().unwrap_or(last),
        "fwdbwd" | "bwdfwd" => {
            if steps.len() == 1 {
                return first;
            }
            if state.forward {
                if let Some(n) = above() {
                    n
                } else {
                    state.forward = false;
                    steps[steps.len() - 2]
                }
            } else if let Some(n) = below() {
                n
            } else {
                state.forward = true;
                steps[1]
            }
        }
        "random" => steps[(random(rng) * steps.len() as f64).floor() as usize],
        "random+" => {
            if steps.len() == 1 {
                return first;
            }
            let others = steps.iter().filter(|i| **i != current).count();
            let k = (random(rng) * others as f64).floor() as usize;
            nth_kept(steps, |i| i != current, k).unwrap_or(current)
        }
        _ => unreachable!("validated direction"),
    }
}
#[allow(
    clippy::cast_possible_truncation,
    reason = "count is the notes on a step, at most 16 (validation::patch)"
)]
pub fn initial_cursor(rule: &str, count: usize) -> Cursor {
    let down = matches!(rule, "down" | "downup" | "downup+" | "fall" | "highest");
    Cursor {
        index: if down {
            count.saturating_sub(1) as i32
        } else {
            0
        },
        forward: !down,
        long_step: true,
        last_index: None,
        last_note: None,
        order: Order::default(),
    }
}
// `notes` holds at most maxNotesPerStep <= 16 notes, so every index here is
// a small non-negative number that moves between usize and i32 exactly;
// wrap() reduces into 0..count, random() picks below count, and the shuffle
// order is rebuilt whenever its length or c.index falls out of 0..count.
#[allow(
    clippy::indexing_slicing,
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "count <= 16 notes; every index is reduced into 0..count before use"
)]
pub fn pick(rule: &str, notes: &[f64], c: &mut Cursor, voice: usize, rng: &mut u32) -> Option<f64> {
    let count = notes.len();
    if count == 0 {
        return None;
    }
    let top = count - 1;
    let wrap = |n: i32| n.rem_euclid(count as i32) as usize;
    let index = wrap(c.index);
    let chosen = match rule {
        "nth" => voice.min(top),
        "lowest" => 0,
        "highest" => top,
        "random" => (random(rng) * count as f64).floor() as usize,
        "outsidein" => {
            c.index = wrap(index as i32 + 1) as i32;
            if index % 2 == 0 {
                index / 2
            } else {
                top - (index - 1) / 2
            }
        }
        "insideout" => {
            c.index = wrap(index as i32 + 1) as i32;
            if index % 2 == 0 {
                top / 2 - index / 2
            } else {
                top / 2 + index.div_ceil(2)
            }
        }
        "ends" => {
            let i = if c.index == 0 { 0 } else { top };
            c.index = if i == 0 { top as i32 } else { 0 };
            i
        }
        "shuffle" => {
            if c.order.len() != count || c.index < 0 || c.index >= count as i32 {
                c.order.fill_range(count);
                for i in (1..count).rev() {
                    let other = (random(rng) * (i + 1) as f64).floor() as usize;
                    c.order.swap(i, other);
                }
                if count > 1 && Some(notes[c.order[0]]) == c.last_note {
                    if let Some(i) = c.order.iter().position(|i| Some(notes[*i]) != c.last_note) {
                        if i > 0 {
                            c.order.swap(0, i);
                        }
                    }
                }
                c.index = 0;
            }
            let i = c.order[c.index as usize];
            c.index += 1;
            c.last_note = Some(notes[i]);
            i
        }
        "walk" => {
            let i = match c.last_index {
                None => (random(rng) * count as f64).floor() as usize,
                Some(i) if i >= count => (random(rng) * count as f64).floor() as usize,
                Some(0) => 1 % count,
                Some(i) if i == top => top - 1,
                Some(i) => {
                    if random(rng) < 0.5 {
                        i - 1
                    } else {
                        i + 1
                    }
                }
            };
            c.last_index = Some(i);
            i
        }
        "norepeat" => {
            // The notes other than the last one, or all of them if none.
            let last = c.last_note;
            let fresh = notes.iter().filter(|n| Some(**n) != last).count();
            let i = if fresh == 0 {
                (random(rng) * count as f64).floor() as usize
            } else {
                let k = (random(rng) * fresh as f64).floor() as usize;
                let indexes: [usize; MAX_NOTES] = std::array::from_fn(|i| i);
                nth_kept(&indexes[..count], |i| Some(notes[i]) != last, k).unwrap_or(0)
            };
            c.last_note = Some(notes[i]);
            i
        }
        "up" | "down" => {
            c.index = wrap(index as i32 + if rule == "up" { 1 } else { -1 }) as i32;
            index
        }
        "updown" | "downup" => {
            if count > 1 {
                if c.forward && index == top {
                    c.forward = false;
                } else if !c.forward && index == 0 {
                    c.forward = true;
                }
                c.index = index as i32 + if c.forward { 1 } else { -1 };
            }
            index
        }
        "updown+" | "downup+" => {
            if count > 1 {
                if c.forward {
                    if index == top {
                        c.index = top as i32;
                        c.forward = false;
                    } else {
                        c.index = index as i32 + 1;
                    }
                } else if index == 0 {
                    c.index = 0;
                    c.forward = true;
                } else {
                    c.index = index as i32 - 1;
                }
            }
            index
        }
        "rise" | "fall" => {
            let delta = if c.long_step { 2 } else { -1 } * if rule == "rise" { 1 } else { -1 };
            c.index = wrap(index as i32 + delta) as i32;
            c.long_step = !c.long_step;
            index
        }
        _ => unreachable!("validated rule"),
    };
    Some(notes[chosen])
}
#[allow(
    clippy::indexing_slicing,
    reason = "points is non-empty; low is a partition point in 1..=len and points[low] is read only when low < len"
)]
pub fn value_at(e: &Envelope, time: f64) -> Option<f64> {
    let points = &e.points;
    if points.is_empty() {
        return None;
    }
    if time < points[0].time {
        return Some(points[0].value);
    }
    let low = points.partition_point(|p| p.time <= time);
    if low == 0 {
        return Some(points[0].value);
    }
    let point = &points[low - 1];
    if e.shape.as_deref() == Some("steps") || low == points.len() || points[low].time == point.time
    {
        return Some(point.value);
    }
    let next = &points[low];
    let along = (time - point.time) / (next.time - point.time);
    Some(point.value + (next.value - point.value) * along)
}
pub fn voiced(scale: Option<ScaleView>, note: f64, transpose: f64, fit: &str) -> Option<f64> {
    let moved = (note + transpose).clamp(0.0, 127.0);
    let Some(s) = scale else {
        return Some(moved);
    };
    let inside = |n: f64| s.steps.contains(&(n - s.tonic).rem_euclid(12.0));
    if fit == "ignore" || inside(moved) {
        return Some(moved);
    }
    if fit == "exclude" {
        return None;
    }
    let direction = if fit == "up" { 1.0 } else { -1.0 };
    for d in [direction, -direction] {
        for i in 0..12 {
            let n = moved + i as f64 * d;
            if !(0.0..=127.0).contains(&n) {
                break;
            }
            if inside(n) {
                return Some(n);
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    #![allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "test code: a panic is the failure"
    )]
    use super::*;
    #[test]
    fn js_round_does_not_round_the_addition_before_the_half_comparison() {
        assert_eq!(round(0.49999999999999994), 0.0);
        assert_eq!(round(-0.5).to_bits(), (-0.0f64).to_bits());
        assert_eq!(round(-1.5), -1.0);
        assert_eq!(round(4503599627370495.0), 4503599627370495.0);
    }
    #[test]
    fn mulberry32_preserves_js_wrapping_multiplication() {
        let mut state = 1;
        let actual: Vec<_> = (0..5)
            .map(|_| (random(&mut state) * 4294967296.0) as u32)
            .collect();
        assert_eq!(
            actual,
            vec![2693262067, 11749833, 2265367787, 4213581821, 4159151403]
        );
    }
}
