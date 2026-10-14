import { SiteChrome } from "../../components/site-chrome"

// English, at the root of the site
export default function EnglishLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <SiteChrome lang="en">{children}</SiteChrome>
}
