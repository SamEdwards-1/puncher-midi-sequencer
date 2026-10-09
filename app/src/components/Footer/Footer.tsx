import { FC } from "react"
import { Localized } from "../../localize/useLocalization"

// The licences of what the editor is built from, put together when it is
// built (scripts/generate-notices.mjs) and served beside it.
export const NOTICES_URL = `${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`

/**
 * A link in the window's bottom-left corner, over the app, for what isn't the
 * sequencer's. Below the toasts, which use the same corner and matter more.
 */
export const Footer: FC = () => (
  <a
    href={NOTICES_URL}
    target="_blank"
    rel="noopener noreferrer"
    // styled as the app's other inline links, as the SoundFont credit's, with
    // the design system's focus ring (design-system/components.css)
    className="fixed bottom-1 left-2 z-30 rounded-sm text-small text-fg-secondary underline hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-[var(--midiseq-focus,var(--midiseq-theme))]"
  >
    <Localized name="sequencer-third-party-notices" />
  </a>
)
