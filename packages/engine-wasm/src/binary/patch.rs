use super::{
    err,
    value::{self, Value},
    Result,
};
use crate::{model::*, modulation::Index};
#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RootFields {
    pub size: Option<usize>,
    pub r#loop: Option<Loop>,
    pub max_notes_per_step: Option<usize>,
    pub sync_voices: Option<bool>,
    pub pace: Option<String>,
    pub direction: Option<String>,
    pub transpose_amt: Option<f64>,
    pub transpose_fit: Option<String>,
    pub scale: Option<Scale>,
    #[serde(skip)]
    pub has_scale: bool,
}
#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceFields {
    pub enabled: Option<bool>,
    pub pace: Option<String>,
    pub gate: Option<f64>,
    pub rule: Option<String>,
    pub transpose_amt: Option<f64>,
    pub transpose_fit: Option<String>,
    pub pattern_length: Option<usize>,
    pub pattern: Option<Vec<Dot>>,
    pub velocity: Option<f64>,
    pub channel: Option<usize>,
    pub program: Option<usize>,
}
#[derive(Default, serde::Deserialize)]
pub struct StepFields {
    pub notes: Option<Vec<f64>>,
    pub state: Option<String>,
    pub jump: Option<Jump>,
}
#[derive(Default, serde::Deserialize)]
pub struct ModOutFields {
    pub source: Option<String>,
    pub enabled: Option<bool>,
    pub cc: Option<usize>,
    pub min: Option<f64>,
    pub max: Option<f64>,
}
pub enum Change {
    ModOut(usize, ModOutFields),
    Root(Box<RootFields>),
    Voice(usize, Box<VoiceFields>),
    Step(usize, StepFields),
    Envelopes(usize, Vec<Envelope>),
}
pub fn changes(value: Value) -> Result<Vec<Change>> {
    let Value::Array(values) = value else {
        return Err(err(0, "Changes array"));
    };
    // validation::delta admitted every index as an integer in range: voice
    // 0..=3, modOut 0..=7, step 0..=63, so `as usize` is exact.
    #[allow(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "validation::delta bounds every index to an integer in 0..=63"
    )]
    values
        .into_iter()
        .map(|mut v| {
            Ok(match v.get("kind")?.string()?.as_str() {
                "root" => {
                    let fields = v.take("fields")?;
                    let has_scale = fields.optional("scale").is_some();
                    let mut fields: RootFields = value::from_value(fields)?;
                    fields.has_scale = has_scale;
                    Change::Root(Box::new(fields))
                }
                "voice" => {
                    let index = v.get("index")?.number()? as usize;
                    Change::Voice(index, Box::new(value::from_value(v.take("fields")?)?))
                }
                "modOut" => {
                    let index = v.get("index")?.number()? as usize;
                    Change::ModOut(index, value::from_value(v.take("fields")?)?)
                }
                "step" => {
                    let index = v.get("index")?.number()? as usize;
                    Change::Step(index, value::from_value(v.take("fields")?)?)
                }
                "envelopes" => {
                    let step = v.get("step")?.number()? as usize;
                    Change::Envelopes(step, value::from_value(v.take("value")?)?)
                }
                _ => return Err(err(0, "Patch change kind")),
            })
        })
        .collect()
}
macro_rules! exchange {($from:ident,$target:ident,$old:ident,$($field:ident),*)=>{$(if let Some(value)=$from.$field.take(){$old.$field=Some(std::mem::replace(&mut $target.$field,value));})*}}
/// Move only supplied fields into undo; never clone an untouched point/index.
#[allow(
    clippy::indexing_slicing,
    reason = "validation::delta bounds each index to the patch's fixed arrays (4 voices, 8 modOuts, 64 steps)"
)]
pub fn apply(index: &mut Index, change: Change) -> Change {
    match change {
        Change::Root(mut f) => {
            let p = &mut index.patch;
            let mut old = RootFields::default();
            exchange!(
                f,
                p,
                old,
                size,
                r#loop,
                max_notes_per_step,
                sync_voices,
                pace,
                direction,
                transpose_amt,
                transpose_fit
            );
            if f.has_scale {
                old.has_scale = true;
                old.scale = std::mem::replace(&mut p.scale, f.scale)
            }
            Change::Root(Box::new(old))
        }
        Change::Voice(i, mut f) => {
            let p = &mut index.patch.voices[i];
            let mut old = VoiceFields::default();
            exchange!(
                f,
                p,
                old,
                enabled,
                pace,
                gate,
                rule,
                transpose_amt,
                transpose_fit,
                pattern_length,
                pattern,
                velocity,
                channel,
                program
            );
            Change::Voice(i, Box::new(old))
        }
        Change::ModOut(i, mut f) => {
            let p = &mut index.patch.mod_outs[i];
            let mut old = ModOutFields::default();
            exchange!(f, p, old, source, enabled, cc, min, max);
            Change::ModOut(i, old)
        }
        Change::Step(i, mut f) => {
            let p = &mut index.patch.steps[i];
            let mut old = StepFields::default();
            exchange!(f, p, old, notes, state, jump);
            Change::Step(i, old)
        }
        Change::Envelopes(step, value) => {
            let old = std::mem::replace(&mut index.patch.steps[step].envelopes, value);
            index.refresh_step(step);
            Change::Envelopes(step, old)
        }
    }
}
