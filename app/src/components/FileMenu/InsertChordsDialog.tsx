import { FC } from "react"
import { lazyPart } from "../ui/lazyPart"

const ChordProgressionDialog = lazyPart(() =>
  import("./ChordProgressionDialog").then(
    ({ ChordProgressionDialog }) => ChordProgressionDialog,
  ),
)

export const InsertChordsDialog: FC<{
  open: boolean
  onClose: () => void
}> = ({ open, onClose }) => open && <ChordProgressionDialog onClose={onClose} />
