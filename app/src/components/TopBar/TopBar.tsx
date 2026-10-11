import DotsVerticalIcon from "mdi-react/DotsVerticalIcon"
import { FC, lazy, Suspense } from "react"
import { usePatternFileActions } from "../../actions/file"
import mark from "../../assets/puncher-mark-mono.svg?raw"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { useStores } from "../../hooks/useStores"
import { Localized, useLocalization } from "../../localize/useLocalization"
import { EditItems, EditMenu } from "../EditMenu/EditMenu"
import { FileMenu, useFileMenu } from "../FileMenu/FileMenu"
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

// loaded the first time it opens rather than with the page
const SettingsDialog = lazy(() =>
  import("../Settings/SettingsDialog").then(({ SettingsDialog }) => ({
    default: SettingsDialog,
  })),
)

const HELP_URL = "/docs/introduction"

export const TopBar: FC<{ columns: Columns }> = ({ columns }) => {
  const { settingsTab } = useStores()
  const settingsOpen = useMobxGetter(settingsTab, "open")
  const names = useMediaQuery(TRANSPORT_NAMES)

  const menus = (
    <div className="flex items-center gap-label">
      {/* the logo:
          a section step from the first menu's name, with the bar's gap and
          the button's own inset. The site's front page; leaving with
          unsaved work asks first. */}
      <Logo word />
      <FileMenu />
      <EditMenu />
      <MenuBarButton active={settingsOpen} onClick={() => settingsTab.show()}>
        <Localized name="sequencer-settings" />
      </MenuBarButton>
      <MenuBarLink href={HELP_URL}>
        <Localized name="sequencer-help" />
      </MenuBarLink>
    </div>
  )

  return (
    <header
      className={cn(
        // the transport ends at the right of the window, where the grid's
        // content does, a panel step in from its edge, and at least a
        // section step clear of the menus; a phone's has less to spare.
        // Over the sticky toolbar row below, so the menus open above it;
        // with no rule between them the bar and that row read as one
        // surface, where a phone's tabs keep theirs.
        "relative z-30 box-border flex h-12 flex-shrink-0 items-center justify-between bg-background-dark",
        columns === "phone"
          ? "gap-group border-b border-divider px-strip"
          : "gap-section px-panel",
      )}
    >
      {columns === "phone" ? (
        <>
          <PhoneMenus />
          <TransportControls compact phone />
        </>
      ) : (
        <>
          {menus}
          {/* in a narrower window there's no room for the buttons' names */}
          <TransportControls compact={!names} />
        </>
      )}
      <Suspense fallback={null}>
        {settingsOpen && <SettingsDialog onClose={settingsTab.close} />}
      </Suspense>
    </header>
  )
}

/**
 * The punch-card mark, and with `word` PUNCHER
 * set beside it in booksss as text, to scripts/build-logo.ts's WORD: caps 19
 * px (26.5 px type), bold, tracked 0.04em, 10 px from the mark, and nudged
 * down so they centre on it as the asset's outlines do. Inline rather than
 * an <img>, so its currentColor is ours.
 */
const Logo: FC<{ word?: boolean }> = ({ word }) => (
  <a
    href="/"
    aria-label="Puncher"
    className={cn(
      "flex h-7 flex-none items-center gap-[10px] text-logo no-underline",
      word && "pr-strip",
    )}
  >
    <span
      aria-hidden="true"
      className="flex size-7 flex-none [&>svg]:size-full"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: our own asset
      dangerouslySetInnerHTML={{ __html: mark }}
    />
    {word && (
      <span
        aria-hidden="true"
        className="relative top-[2.6px] font-bold text-[26.5px] leading-7 tracking-[0.04em]"
      >
        PUNCHER
      </span>
    )}
  </a>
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
            <MenuLinkItem href={HELP_URL} close={close}>
              {localized["sequencer-help"]}
            </MenuLinkItem>
          </>
        )}
      </MenuBarMenu>
      {dialogs}
    </div>
  )
}
