import { FC } from "react"
import { useHistory } from "../../hooks/useHistory"
import { Localized, useLocalization } from "../../localize/useLocalization"
import { MenuBarMenu, MenuItem } from "../ui/Menu"
import { onMac } from "../ui/platform"

// The keys already bound in useKeyboardShortcuts, spelt the platform's way.
const UNDO_KEYS = onMac ? "⌘Z" : "Ctrl+Z"
const REDO_KEYS = onMac ? "⇧⌘Z" : "Ctrl+Shift+Z"

export const EditMenu: FC = () => {
  const localized = useLocalization()

  return (
    <MenuBarMenu label={localized["sequencer-edit"]}>
      {(close) => <EditItems close={close} />}
    </MenuBarMenu>
  )
}

/**
 * Undo and redo: the Edit menu's, or on a phone, in its one menu, where
 * there are no keys to show.
 */
export const EditItems: FC<{ close: () => void; keys?: boolean }> = ({
  close,
  keys = true,
}) => {
  const { canUndo, canRedo, undo, redo } = useHistory()
  return (
    <>
      <MenuItem
        close={close}
        onSelect={undo}
        disabled={!canUndo}
        shortcut={keys ? UNDO_KEYS : undefined}
      >
        <Localized name="sequencer-undo" />
      </MenuItem>
      <MenuItem
        close={close}
        onSelect={redo}
        disabled={!canRedo}
        shortcut={keys ? REDO_KEYS : undefined}
      >
        <Localized name="sequencer-redo" />
      </MenuItem>
    </>
  )
}
