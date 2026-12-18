import {
  MAX_NUMERATOR,
  MAX_SIGNATURE_BAR,
  MAX_SIGNATURES,
  patchMeter,
  SIGNATURE_DENOMINATORS,
  type Signature,
  sameSignature,
  signatureAtBar,
  signaturesOf,
} from "@midiseq/core"
import { FC, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatchSelector } from "../../hooks/usePatch"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { Button, IconButton, ToolbarButton } from "../ui/Button"
import { Dialog } from "../ui/Dialog"
import { DeleteOutlineIcon, PlusIcon } from "../ui/mdi"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"
import { Tooltip } from "../ui/Tooltip"

/**
 * The song's time signatures (#457): the one at bar 1 on the transport bar,
 * and every change in a dialog, a bar and a signature each. Inside a host the
 * host's signature plays instead, so the bar shows it read only (`host`; the
 * patch's list is kept for when there is none).
 */
export const SignatureControl: FC<{
  host?: Signature | null
  phone?: boolean
}> = ({ host = null, phone = false }) => {
  const localized = useLocalization()
  const [open, setOpen] = useState(false)
  const first = usePatchSelector((patch) =>
    signatureAtBar(patchMeter(patch), 1),
  )
  const changes = usePatchSelector(
    (patch) => signaturesOf(patch).filter((each) => each.bar > 1).length,
  )
  const label = localized["sequencer-time-signature"]

  if (host !== null) {
    return (
      <Tooltip content={localized["sequencer-time-signature-host"]}>
        <output
          aria-label={localized["sequencer-time-signature-host"]}
          data-testid="time-signature"
          className="font-mono text-body text-fg-secondary tabular-nums"
        >
          {`${host.numerator}/${host.denominator}`}
        </output>
      </Tooltip>
    )
  }
  return (
    <>
      <Tooltip content={label}>
        <ToolbarButton
          type="button"
          aria-label={`${label}: ${first.numerator}/${first.denominator}${
            changes > 0 ? ` +${changes}` : ""
          }`}
          data-testid="time-signature"
          className="font-mono tabular-nums"
          onClick={() => setOpen(true)}
        >
          {`${first.numerator}/${first.denominator}`}
          {changes > 0 && !phone && (
            <span className="text-tiny text-fg-secondary">{`+${changes}`}</span>
          )}
        </ToolbarButton>
      </Tooltip>
      {open && <SignatureDialog onClose={() => setOpen(false)} />}
    </>
  )
}

/** Each change of signature by bar, bar 1's first and always there. */
const SignatureDialog: FC<{ onClose: () => void }> = ({ onClose }) => {
  const localized = useLocalization()
  const format = useFormat()
  const { setSignature } = usePatchEditor()
  const meter = usePatchSelector(patchMeter)
  const rows = meter.map(({ bar, numerator, denominator }) => ({
    bar,
    signature: { numerator, denominator },
  }))
  const last = rows[rows.length - 1]
  // a change four bars past the last, to the signature that differs from it
  // (the same one would be no change at all)
  const added = () =>
    setSignature(
      Math.min(MAX_SIGNATURE_BAR, last.bar + 4),
      sameSignature(last.signature, { numerator: 3, denominator: 4 })
        ? { numerator: 4, denominator: 4 }
        : { numerator: 3, denominator: 4 },
    )
  const bars = new Set(rows.map(({ bar }) => bar))

  return (
    <Dialog
      feature="time_signature"
      title={localized["sequencer-time-signature"]}
      closeLabel={localized["sequencer-time-signature-close"]}
      onClose={onClose}
      medium
    >
      <div className="flex flex-col">
        <ol className="flex flex-col gap-2" data-testid="time-signature-list">
          {rows.map(({ bar, signature }) => (
            <li key={bar} className="flex flex-wrap items-center gap-2">
              <span className="w-[6.5rem] text-body">
                {bar === 1 ? (
                  format("sequencer-time-signature-from-bar", { bar })
                ) : (
                  <Stepper
                    label={format("sequencer-time-signature-bar-of", { bar })}
                    inlineLabel={localized["sequencer-time-signature-bar"]}
                    value={bar}
                    min={2}
                    max={MAX_SIGNATURE_BAR}
                    invalid={false}
                    onChange={(to) => {
                      // onto another change's bar would merge the two
                      if (!bars.has(to)) setSignature(to, signature, bar)
                    }}
                  />
                )}
              </span>
              <span className="w-[5rem]">
                <Stepper
                  label={format("sequencer-time-signature-beats-of", { bar })}
                  value={signature.numerator}
                  min={1}
                  max={MAX_NUMERATOR}
                  onChange={(numerator) =>
                    setSignature(bar, { ...signature, numerator })
                  }
                />
              </span>
              <span aria-hidden className="text-body">
                /
              </span>
              <Select
                compact
                aria-label={format("sequencer-time-signature-note-of", { bar })}
                value={signature.denominator}
                onChange={(event) =>
                  setSignature(bar, {
                    ...signature,
                    denominator: Number(event.target.value),
                  })
                }
              >
                {SIGNATURE_DENOMINATORS.map((denominator) => (
                  <option key={denominator} value={denominator}>
                    {denominator}
                  </option>
                ))}
              </Select>
              {bar > 1 && (
                <IconButton
                  aria-label={format("sequencer-time-signature-remove", {
                    bar,
                  })}
                  onClick={() => setSignature(bar, null)}
                >
                  <DeleteOutlineIcon size={16} />
                </IconButton>
              )}
            </li>
          ))}
        </ol>
        <Button
          type="button"
          size="sm"
          className="mt-3 self-start"
          disabled={rows.length >= MAX_SIGNATURES}
          onClick={added}
        >
          <PlusIcon size={16} />
          {localized["sequencer-time-signature-add"]}
        </Button>
      </div>
    </Dialog>
  )
}
