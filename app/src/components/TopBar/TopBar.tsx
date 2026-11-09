import { FC, lazy, Suspense, useState } from "react"
import { usePatternFileActions } from "../../actions/file"
import mark from "../../assets/puncher-mark-colour.svg?raw"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { useStores } from "../../hooks/useStores"
import { docsPath } from "../../localize/localization"
import {
  Localized,
  useCurrentLanguage,
  useLocalization,
} from "../../localize/useLocalization"
import { EditItems, EditMenu } from "../EditMenu/EditMenu"
import { FileMenu, useFileMenu } from "../FileMenu/FileMenu"
import { InsertChordsDialog } from "../FileMenu/InsertChordsDialog"
import { Columns, TRANSPORT_NAMES } from "../SequencerEditor/layout"
import { TransportControls } from "../TransportPanel/TransportControls"
import { cn } from "../ui/cn"
import {
  MenuBarButton,
  MenuBarLink,
  MenuBarMenu,
  MenuDivider,
  MenuItem,
  MenuLinkItem,
} from "../ui/Menu"
import { DotsVerticalIcon } from "../ui/mdi"

// loaded the first time it opens rather than with the page
const SettingsDialog = lazy(() =>
  import("../Settings/SettingsDialog").then(({ SettingsDialog }) => ({
    default: SettingsDialog,
  })),
)

export const TopBar: FC<{ columns: Columns }> = ({ columns }) => {
  const { settingsTab } = useStores()
  const settingsOpen = useMobxGetter(settingsTab, "open")
  const names = useMediaQuery(TRANSPORT_NAMES)
  const helpUrl = docsPath(useCurrentLanguage(), "/docs/introduction")

  const [chordsOpen, setChordsOpen] = useState(false)
  const chordLabel = useLocalization()["sequencer-chord-import-title"]
  const chordButton = (
    <button
      type="button"
      aria-label={chordLabel}
      title={chordLabel}
      aria-haspopup="dialog"
      className="inline-flex h-8 w-10 shrink-0 items-center justify-center rounded-full border border-divider bg-background-secondary text-fg hover:bg-highlight"
      onClick={() => setChordsOpen(true)}
    >
      <svg
        aria-hidden="true"
        width="23"
        height="22"
        viewBox="0 0 24 24"
        fill="currentColor"
      >
        <path
          d="M2 6h9M2 10h9M2 14h9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path d="M15 4.2a1 1 0 0 1 .8-1l6-1.2a.7.7 0 0 1 .8.7V7a.8.8 0 0 1-.6.8l-5 1v9c0 2.4-1.6 4.2-4.1 4.2-2.1 0-3.6-1.3-3.6-3.1 0-2.1 1.8-3.8 4.2-3.8.5 0 1 .1 1.5.3z" />
      </svg>
    </button>
  )
  const menus = (
    <div className="flex items-center gap-label">
      {/* the logo's mark:
          a section step from the first menu's name, with the bar's gap and
          the button's own inset. The site's front page; leaving with
          unsaved work asks first. */}
      <Logo spaced />
      <FileMenu />
      <EditMenu />
      <MenuBarButton
        active={settingsOpen}
        popup="dialog"
        onClick={() => settingsTab.show()}
      >
        <Localized name="sequencer-settings" />
      </MenuBarButton>
      <MenuBarLink href={helpUrl}>
        <Localized name="sequencer-help" />
      </MenuBarLink>
      {chordButton}
    </div>
  )

  return (
    <header
      className={cn(
        // the transport ends at the right of the window, where the grid's
        // content does, a panel step in from its edge, and at least a
        // section step clear of the menus; a phone's has less to spare.
        // With no rule between them the bar and the toolbar row read
        // as one surface, where a phone's tabs keep theirs.
        "relative z-30 box-border flex h-12 flex-shrink-0 items-center justify-between bg-background-dark",
        columns === "phone"
          ? "gap-label border-b border-divider px-strip"
          : "gap-section px-panel",
      )}
    >
      {columns === "phone" ? (
        <>
          <div className="flex items-center gap-label">
            <PhoneMenus />
            {chordButton}
          </div>
          <TransportControls compact phone />
        </>
      ) : (
        <>
          {menus}
          {/* in a narrower window there's no room for the buttons' names */}
          <TransportControls compact={!names} />
        </>
      )}
      <InsertChordsDialog
        open={chordsOpen}
        onClose={() => setChordsOpen(false)}
      />
      <Suspense fallback={null}>
        {settingsOpen && <SettingsDialog onClose={settingsTab.close} />}
      </Suspense>
    </header>
  )
}

/**
 * The punch-card mark, a row in each voice's colour, named Puncher for a
 * screen reader. Inline rather than an <img>, so the theme's voice colours
 * reach it.
 */
const Logo: FC<{ spaced?: boolean }> = ({ spaced }) => (
  <a
    href={docsPath(useCurrentLanguage(), "/")}
    aria-label="Puncher"
    className={cn(
      "motion-brand flex size-7 flex-none text-logo no-underline [&>svg]:size-full",
      spaced && "me-strip",
    )}
    // biome-ignore lint/security/noDangerouslySetInnerHtml: our own asset
    dangerouslySetInnerHTML={{ __html: mark }}
  />
)

/**
 * A phone's top bar has room for the logo's mark and one menu beside the
 * transport: File's items, Edit's, the patterns' import and export, which
 * have no header over the lanes there, Settings (with About Puncher's
 * third-party notices) and Help.
 */
const PhoneMenus: FC = () => {
  const { settingsTab } = useStores()
  const { items, dialogs } = useFileMenu()
  const { exportPatterns, importPatterns } = usePatternFileActions()
  const localized = useLocalization()
  const helpUrl = docsPath(useCurrentLanguage(), "/docs/introduction")
  return (
    <div className="flex min-w-0 items-center gap-label">
      <Logo />
      <MenuBarMenu
        label={localized["sequencer-menu"]}
        icon={<DotsVerticalIcon size={18} aria-hidden="true" />}
      >
        {(close) => (
          <>
            {items(close)}
            <MenuDivider />
            <EditItems close={close} keys={false} />
            <MenuDivider />
            <MenuItem close={close} onSelect={importPatterns}>
              {localized["sequencer-patterns-import"]}
            </MenuItem>
            <MenuItem close={close} onSelect={exportPatterns}>
              {localized["sequencer-patterns-export"]}
            </MenuItem>
            <MenuDivider />
            <MenuItem close={close} onSelect={() => settingsTab.show()}>
              {localized["sequencer-settings"]}
            </MenuItem>
            <MenuLinkItem href={helpUrl} close={close}>
              {localized["sequencer-help"]}
            </MenuLinkItem>
          </>
        )}
      </MenuBarMenu>
      {dialogs}
    </div>
  )
}
