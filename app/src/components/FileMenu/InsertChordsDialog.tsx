import { FC, lazy, Suspense } from "react"

const ChordProgressionDialog = lazy(() =>
  import("./ChordProgressionDialog").then(({ ChordProgressionDialog }) => ({
    default: ChordProgressionDialog,
  })),
)

export const InsertChordsDialog: FC<{
  open: boolean
  onClose: () => void
}> = ({ open, onClose }) => (
  <Suspense fallback={null}>
    {open && <ChordProgressionDialog onClose={onClose} />}
  </Suspense>
)
