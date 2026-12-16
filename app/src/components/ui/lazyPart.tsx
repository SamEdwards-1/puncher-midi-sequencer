import { ComponentType, FC, useEffect, useRef, useState } from "react"
import { formatInPage } from "../../localize/messages"
import { trackFailure } from "../../services/analytics"

/**
 * A dialog or panel downloaded the first time it opens, in place of
 * React.lazy and Suspense.
 *
 * The download can fail: a release replaces every hashed file, so a page
 * opened before it asks for ones that are gone, and a connection can drop.
 * React.lazy throws that while rendering, which takes the whole editor off the
 * page, and it keeps the failure for good. Here the person is told, the part closes, and opening it again tries again.
 */

// Presets hands focus back to its button when told to; the dialogs, which
// take no argument, see to their own.
interface Closable {
  onClose: (refocus: boolean) => void
}

export const lazyPart = <P extends Closable>(
  load: () => Promise<ComponentType<P>>,
): FC<P> => {
  // kept once here, so it opens at once from then on
  let loaded: ComponentType<P> | null = null

  return function LazyPart(props) {
    const [Part, setPart] = useState<ComponentType<P> | null>(() => loaded)
    const { onClose } = props
    const close = useRef(onClose)
    useEffect(() => {
      close.current = onClose
    }, [onClose])

    useEffect(() => {
      if (Part !== null) return
      let current = true
      load().then(
        (part) => {
          loaded = part
          if (current) setPart(() => part)
        },
        (error) => {
          // closed while it was loading: nobody is waiting for it
          if (!current) return
          trackFailure("load part of the app", error)
          // Never reloads by itself: there can be a patch to save first.
          window.alert(formatInPage("sequencer-failed-load-part"))
          close.current(true)
        },
      )
      return () => {
        current = false
      }
    }, [Part])

    return Part === null ? null : <Part {...props} />
  }
}
