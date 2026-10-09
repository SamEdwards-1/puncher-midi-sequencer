import DotsVerticalIcon from "mdi-react/DotsVerticalIcon"
import { FC, lazy, Suspense } from "react"
import { usePatternFileActions } from "../../actions/file"
import logo from "../../assets/puncher-logo.svg?raw"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { useStores } from "../../hooks/useStores"
import { Localized, useLocalization } from "../../localize/useLocalization"
import { EditItems, EditMenu } from "../EditMenu/EditMenu"
import { FileMenu, useFileMenu } from "../FileMenu/FileMenu"
import { NOTICES_URL } from "../Footer/Footer"
import { Columns, THREE_COLUMN_TRACKS } from "../SequencerEditor/layout"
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

  const menus = (
    <div className="flex items-center gap-2">
      {/* inline rather than an <img>, so the logo's currentColor is ours.
          The site's front page; leaving with unsaved work asks first. */}
      <a
        href="/"
        className="flex h-7 flex-none pr-2 text-logo [&>svg]:h-full [&>svg]:w-auto"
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
        "box-border h-12 flex-shrink-0 items-center border-b border-divider bg-background-dark",
        columns === "three"
          ? // the editor's own columns, so the transport ends where the
            // grid's content does, 1rem in from its column's edge. No gap or
            // padding, which would move the columns off the editor's.
            cn("grid", THREE_COLUMN_TRACKS)
          : // the transport ends at the right of the window
            cn(
              "flex justify-between gap-2",
              columns === "phone" ? "px-3" : "px-4",
            ),
      )}
    >
      {columns === "three" ? (
        <div className="col-span-2 flex min-w-0 items-center justify-between gap-2 px-4">
          {menus}
          <TransportControls />
        </div>
      ) : columns === "phone" ? (
        <>
          <PhoneMenus />
          <TransportControls compact phone />
        </>
      ) : (
        <>
          {menus}
          {/* in one column there's no room for the buttons' names */}
          <TransportControls compact={columns === "one"} />
        </>
      )}
      <Suspense fallback={null}>
        {settingsOpen && <SettingsDialog onClose={settingsTab.close} />}
      </Suspense>
    </header>
  )
}

/**
 * A phone's top bar has room for the logo's fist and one menu beside the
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
    <div className="flex min-w-0 items-center gap-1">
      {/* the fist alone: the lettering clipped off */}
      <a
        href="/"
        className="flex h-7 w-[26px] flex-none overflow-hidden text-logo [&>svg]:h-full [&>svg]:w-auto [&>svg]:max-w-none [&>svg]:flex-none"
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
