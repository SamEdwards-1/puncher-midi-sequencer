import { harmony } from "../harmony"
import { voiceLeading } from "../voiceLeading"
import { voicing } from "../voicing"
export const tabs = [voiceLeading, voicing, harmony].filter(
  (tab) => tab.metrics.length,
)
export const wheelTab = (id: string) => tabs.find((t) => t.id === id)
