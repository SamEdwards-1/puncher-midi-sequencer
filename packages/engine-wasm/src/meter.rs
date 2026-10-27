// Time signatures' bar lines (#457): a port of the meter in
// packages/core/src/entities/signatures.ts (meterOf, barAt, barStart,
// barsFrom), which is the definition. Beats are quarter notes; a bar is
// numerator * 4 / denominator of them.
//
// Invariants:
// - Allocates nothing: a patch's spans are walked from its `signatures`
//   (validated: at most model::MAX_SIGNATURES, bars strictly ascending) on
//   every lookup instead of being stored, so a patch swapped in on the
//   process thread needs no rebuild. 64 entries at most keeps that cheap,
//   and it runs once per step or dot landing, not per sample.
// - A host's meter (HostMeter, the plug-in's ProcessContext) is one
//   signature whose bar lines fall every bar length either side of the
//   host's bar start; it replaces the patch's while set (Engine::set_host_meter).
use crate::model::Signature;

/// A host's time signature (#457): bar lines every bar either side of
/// `anchor`, the beat a bar starts on (VST3 barPositionMusic).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct HostMeter {
    pub anchor: f64,
    pub numerator: f64,
    pub denominator: f64,
}

/// Where bar lines fall: a patch's signatures, a host's, or a host's
/// change from one to the next: `before`'s bar lines up to `after`'s
/// anchor, `after`'s from there (what re-timing a step that started before
/// the change measures by).
#[derive(Clone, Copy)]
pub enum Meter<'a> {
    Patch(&'a [Signature]),
    Host(HostMeter),
    HostChange { before: HostMeter, after: HostMeter },
}

#[derive(Clone, Copy)]
struct Span {
    bar: f64,
    beat: f64,
    numerator: f64,
    denominator: f64,
    length: f64,
}
impl Span {
    fn new(bar: f64, beat: f64, numerator: f64, denominator: f64) -> Self {
        Self {
            bar,
            beat,
            numerator,
            denominator,
            length: numerator * 4.0 / denominator,
        }
    }
    fn same(&self, s: &Signature) -> bool {
        self.numerator == s.numerator && self.denominator == s.denominator
    }
}

// BAR_EPSILON: a beat reached by adding paces lands within a rounding of a
// bar line, and counts as on it
const BAR_EPSILON: f64 = 1e-9;

/// One bar: its number (from 1 in a patch; relative to the anchor's, 0, in
/// a host's), first beat and length.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bar {
    pub bar: f64,
    pub start: f64,
    pub length: f64,
}

impl Meter<'_> {
    // meterOf's spans in order, until `stop` says the one given is past
    // what's looked for; the last span `stop` let through
    fn walk(&self, stop: impl Fn(&Span) -> bool) -> Span {
        let signatures = match self {
            Meter::Host(h) => return Span::new(0.0, h.anchor, h.numerator, h.denominator),
            Meter::HostChange { before, after } => {
                let old = Span::new(0.0, before.anchor, before.numerator, before.denominator);
                // `after` starts on one of `before`'s bar lines (the
                // follower puts it there); the nearest, should it not
                let bar = ((after.anchor - old.beat) / old.length).round();
                let new = Span::new(bar, after.anchor, after.numerator, after.denominator);
                return if stop(&new) { old } else { new };
            }
            Meter::Patch(signatures) => signatures,
        };
        let mut last = Span::new(1.0, 0.0, 4.0, 4.0);
        for s in signatures.iter() {
            if s.bar < 1.0 || last.same(s) {
                continue;
            }
            if s.bar == last.bar {
                last = Span::new(last.bar, last.beat, s.numerator, s.denominator);
                continue;
            }
            let next = Span::new(
                s.bar,
                last.beat + (s.bar - last.bar) * last.length,
                s.numerator,
                s.denominator,
            );
            if stop(&next) {
                break;
            }
            last = next;
        }
        last
    }
    /// The bar `beat` falls in (barAt).
    pub fn bar_at(&self, beat: f64) -> Bar {
        let s = self.walk(|next| next.beat > beat + BAR_EPSILON);
        let bars = ((beat - s.beat) / s.length + BAR_EPSILON).floor();
        Bar {
            bar: s.bar + bars,
            start: s.beat + bars * s.length,
            length: s.length,
        }
    }
    /// Where bar `bar` starts, in beats (barStart).
    pub fn bar_start(&self, bar: f64) -> f64 {
        let s = self.walk(|next| next.bar > bar);
        s.beat + (bar - s.bar) * s.length
    }
    /// How long `bars` bars last from `beat` (barsFrom): to the same point
    /// that many bars on, or that bar's bar line if it is shorter.
    pub fn bars_from(&self, beat: f64, bars: f64) -> f64 {
        let here = self.bar_at(beat);
        let offset = (beat - here.start).max(0.0);
        let target = self.bar_at(self.bar_start(here.bar + bars));
        target.start + offset.min(target.length) - beat
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sig(bar: f64, numerator: f64, denominator: f64) -> Signature {
        Signature {
            bar,
            numerator,
            denominator,
        }
    }

    #[test]
    fn a_bar_paced_step_lands_on_the_bar_line_after_a_change_to_three_four() {
        let signatures = [sig(33.0, 3.0, 4.0)];
        let meter = Meter::Patch(&signatures);
        assert_eq!(meter.bar_start(34.0), 131.0);
        assert_eq!(meter.bars_from(124.0, 1.0), 4.0);
        assert_eq!(meter.bars_from(128.0, 1.0), 3.0);
        assert_eq!(meter.bars_from(124.0, 2.0), 7.0);
        // beat 3.5 of a 4/4 bar has no match in the 3/4 bar after it
        assert_eq!(127.5 + meter.bars_from(127.5, 1.0), 131.0);
    }

    #[test]
    fn a_hosts_bar_lines_fall_either_side_of_its_bar_start() {
        let meter = Meter::Host(HostMeter {
            anchor: 10.0,
            numerator: 7.0,
            denominator: 8.0,
        });
        assert_eq!(meter.bars_from(10.0, 1.0), 3.5);
        assert_eq!(meter.bar_at(9.0).start, 6.5);
        assert_eq!(meter.bars_from(3.0, 2.0), 7.0);
    }
}
