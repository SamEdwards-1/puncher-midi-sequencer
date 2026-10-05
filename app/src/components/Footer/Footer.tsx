import { FC } from "react"
import { Localized } from "../../localize/useLocalization"

// The licences of what the editor is built from, put together when it is
// built (scripts/generate-notices.mjs) and served beside it.
const NOTICES_URL = `${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`

/**
 * A link in the window's bottom-left corner, over the app, for what isn't the
 * sequencer's. Below the toasts, which use the same corner and matter more.
 */
export const Footer: FC = () => (
  <a
    href={NOTICES_URL}
    target="_blank"
    rel="noopener noreferrer"
    className="fixed bottom-1 left-2 z-30 text-small text-fg-secondary hover:text-fg hover:underline"
  >
    <Localized name="sequencer-third-party-notices" />
  </a>
)
