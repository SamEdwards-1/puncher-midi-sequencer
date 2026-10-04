import {
  ArrowRight,
  ArrowUpRight,
  Cable,
  Grid2X2,
  Keyboard,
  Music2,
  SlidersHorizontal,
  Workflow,
} from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { githubUrl } from "../lib/config"
import {
  localized,
  type SiteLanguage,
  stringsFor,
  wordSpaceOf,
} from "../lib/i18n"
import { screenshots } from "../lib/screenshots"
import { Footer } from "./footer"
import { SearchTrigger } from "./header"
import { Screenshot } from "./screenshot"

// the start cards' numbers, icons and guides, beside their words
const CARDS = [
  { n: "01", icon: Cable, href: "midi" },
  { n: "02", icon: Grid2X2, href: "steps" },
  { n: "03", icon: SlidersHorizontal, href: "envelopes" },
]

/** The support site's front page, in a language. */
export function HomePage({ lang }: { lang: SiteLanguage }) {
  const t = stringsFor(lang).home
  const guide = (slug: string) => localized(lang, `/docs/${slug}`)
  return (
    <>
      <main id="main" className="home-main" lang={lang}>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <span className="status-dot" /> {t.eyebrow}
            </p>
            <h1>
              {t.title[0]}
              <br />
              <span>
                {t.title[1]}
                <br className="desktop-break" />
                {wordSpaceOf(lang)}
                {t.title[2]}
              </span>
            </h1>
            <p className="hero-description">{t.description}</p>
            <div className="hero-actions">
              <Link href={guide("getting-started")} className="primary-button">
                {t.firstSequence} <ArrowRight size={18} className="flip-rtl" />
              </Link>
              <span className="time-label">{t.startHere}</span>
            </div>
            <SearchTrigger lang={lang} />
          </div>
          <div className="hero-visual">
            <div className="visual-label">
              <span>
                <span className="status-dot" /> {t.workspace}
              </span>
              <span>{t.steps}</span>
            </div>
            <div className="app-frame">
              <div className="frame-top">
                <span className="flex gap-1.5">
                  <i />
                  <i />
                  <i />
                </span>
                <span>{t.frameTitle}</span>
                <ArrowUpRight size={13} className="flip-rtl" />
              </div>
              <Screenshot
                src="homepage.png"
                hero
                lang={lang}
                caption={t.heroCaption}
              />
            </div>
            <div className="visual-bottom">
              <span>
                <b>04</b> {t.independentVoices}
              </span>
              <span>
                <b>01</b> {t.sharedSequence}
              </span>
              <span className="signal-bars" aria-hidden="true">
                ▂ ▅ ▃ ▇ ▄ ▆ ▂ ▅
              </span>
            </div>
          </div>
        </section>

        <section className="start-section" aria-labelledby="start-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{t.startEyebrow}</p>
              <h2 id="start-title">{t.startTitle}</h2>
            </div>
            <Link href={guide("the-interface")} className="text-link">
              {t.lookAround} <ArrowRight size={16} className="flip-rtl" />
            </Link>
          </div>
          <div className="start-grid">
            {CARDS.map((card, index) => (
              <Link href={guide(card.href)} className="start-card" key={card.n}>
                <div className="card-top">
                  <card.icon size={22} strokeWidth={1.4} />
                  <span>{card.n}</span>
                </div>
                <h3>{t.cards[index].title}</h3>
                <p>{t.cards[index].text}</p>
                <span className="card-link">
                  {t.cards[index].label}
                  <ArrowRight size={16} className="flip-rtl" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="deep-section" aria-labelledby="deep-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{t.deepEyebrow}</p>
              <h2 id="deep-title">{t.deepTitle}</h2>
            </div>
            <p className="section-aside">
              {t.deepAside[0]}
              <br />
              {t.deepAside[1]}
            </p>
          </div>
          <div className="feature-grid">
            <article className="feature-card">
              <div className="feature-image pattern-crop">
                <div className="pattern-window">
                  <Image
                    src={screenshots["midiseq.png"]}
                    alt={t.voicesAlt}
                    loading="lazy"
                    sizes="1088px"
                  />
                </div>
              </div>
              <div className="feature-copy">
                <span className="eyebrow">{t.voicesEyebrow}</span>
                <h3>{t.voicesTitle}</h3>
                <p>{t.voicesText}</p>
                <Link href={guide("voices")} className="text-link">
                  {t.voicesLink} <ArrowRight size={16} className="flip-rtl" />
                </Link>
              </div>
            </article>
            <article className="feature-card">
              <div className="feature-image envelope-crop">
                <Image
                  src={screenshots["control-movement.png"]}
                  alt={t.modulationAlt}
                  loading="lazy"
                  sizes="(max-width: 767px) 80vw, 550px"
                />
              </div>
              <div className="feature-copy">
                <span className="eyebrow">{t.modulationEyebrow}</span>
                <h3>{t.modulationTitle}</h3>
                <p>{t.modulationText}</p>
                <Link href={guide("modulation")} className="text-link">
                  {t.modulationLink}{" "}
                  <ArrowRight size={16} className="flip-rtl" />
                </Link>
              </div>
            </article>
          </div>
        </section>

        <section className="reference-strip" aria-label={t.references}>
          <Link href={guide("export")}>
            <Music2 size={21} />
            <div>
              <strong>{t.exportTitle}</strong>
              <span>{t.exportText}</span>
            </div>
            <ArrowUpRight size={18} className="flip-rtl" />
          </Link>
          <Link href={guide("jumps")}>
            <Workflow size={21} />
            <div>
              <strong>{t.jumpsTitle}</strong>
              <span>{t.jumpsText}</span>
            </div>
            <ArrowUpRight size={18} className="flip-rtl" />
          </Link>
          <Link href={guide("shortcuts")}>
            <Keyboard size={21} />
            <div>
              <strong>{t.shortcutsTitle}</strong>
              <span>{t.shortcutsText}</span>
            </div>
            <ArrowUpRight size={18} className="flip-rtl" />
          </Link>
        </section>
        <section className="help-section">
          <div>
            <p className="eyebrow">{t.helpEyebrow}</p>
            <h2>{t.helpTitle}</h2>
            <p>{t.helpText}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href={guide("troubleshooting")} className="secondary-button">
              {t.troubleshooting} <ArrowRight size={16} className="flip-rtl" />
            </Link>
            <a href={`${githubUrl}/issues`} className="text-link">
              {t.githubIssues} <ArrowUpRight size={16} className="flip-rtl" />
            </a>
          </div>
        </section>
      </main>
      <Footer lang={lang} />
    </>
  )
}
