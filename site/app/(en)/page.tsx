import type { Metadata } from "next"
import { HomePage } from "../../components/home-page"
import { localized, SITE_LANGUAGES } from "../../lib/i18n"

export const metadata: Metadata = {
  alternates: {
    languages: Object.fromEntries(
      SITE_LANGUAGES.map((each) => [each, localized(each, "/")]),
    ),
  },
}

export default function Home() {
  return <HomePage lang="en" />
}
