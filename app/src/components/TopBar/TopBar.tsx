import DotsVerticalIcon from "mdi-react/DotsVerticalIcon"
import { FC, lazy, Suspense } from "react"
import { usePatternFileActions } from "../../actions/file"
import logo from "../../assets/puncher-logo.svg?raw"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { useStores } from "../../hooks/useStores"
import { Localized, useLocalization } from "../../localize/useLocalization"
import { EditItems, EditMenu } from "../EditMenu/EditMenu"
import { FileMenu, useFileMenu } from "../FileMenu/FileMenu"
import { NOTICES_URL } from "../Footer/Footer"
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
      {/* inline rather than an <img>, so the logo's currentColor is ours;
          a section step from the first menu's name, with the bar's gap and
          the button's own inset. The site's front page; leaving with
          unsaved work asks first. */}
      <a
        href="/"
        className="flex h-7 flex-none pr-strip text-logo [&>svg]:h-full [&>svg]:w-auto"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: our own asset
        dangerouslySetInnerHTML={{ __html: logo }}
      />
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
        // section step clear of the menus; a phone's has less to spare
        "box-border flex h-12 flex-shrink-0 items-center justify-between border-b border-divider bg-background-dark",
        columns === "phone" ? "gap-group px-strip" : "gap-section px-panel",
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
 * A phone's top bar has room for the logo's mark and one menu beside the
 * transport: File's items, Edit's, the patterns' import and export, which
 * have no header over the lanes there, Settings, Help, and the third-party
 * notices, which have no corner of their own there.
 */
const PhoneMenus: FC = () => {
  const { settingsTab } = useStores()
  const { items, dialogs } = useFileMenu()
  const { exportPatterns, importPatterns } = usePatternFileActions()
  const localized = useLocalization()
  return (
    <div className="flex min-w-0 items-center gap-label">
      {/* the punch-card mark alone: the lettering clipped off */}
      <a
        href="/"
        className="flex h-7 w-[28px] flex-none overflow-hidden text-logo [&>svg]:h-full [&>svg]:w-auto [&>svg]:max-w-none [&>svg]:flex-none"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: our own asset
        dangerouslySetInnerHTML={{ __html: logo }}
      />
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
            <MenuLinkItem href={NOTICES_URL} close={close}>
              {localized["sequencer-third-party-notices"]}
            </MenuLinkItem>
          </>
        )}
      </MenuBarMenu>
      {dialogs}
    </div>
  )
}
