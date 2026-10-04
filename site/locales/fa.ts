import type { SiteStrings } from "./en"

// Persian (Farsi)
const fa: SiteStrings = {
  meta: {
    title: "PUNCHER — پشتیبانی و مستندات",
    // "%s" is the guide's title
    titleTemplate: "%s · پشتیبانی PUNCHER",
    description:
      "با PUNCHER، استپ سکوئنسر MIDI در مرورگر، آشنا شوید. راهنمای وویس‌های مستقل، پرش‌های شرطی، مدولاسیون، ضبط و صدور.",
  },
  header: {
    skipToContent: "رفتن به محتوا",
    home: "صفحهٔ اصلی پشتیبانی PUNCHER",
    fieldGuide: "راهنمای عملی",
    search: "جست‌وجو در مستندات",
    support: "پشتیبانی",
    launchApp: "اجرای برنامه",
    github: "PUNCHER در GitHub",
    darkMode: "رفتن به حالت تیره",
    lightMode: "رفتن به حالت روشن",
    openMenu: "باز کردن منوی مستندات",
    language: "زبان",
    searchPlaceholder: "جست‌وجوی استپ‌ها، وویس‌ها، MIDI…",
    closeSearch: "بستن جست‌وجو",
    matchingGuides: (count: number) => `${count} راهنمای مرتبط`,
    popularGuides: "راهنماهای پربازدید",
    noMatches: (query: string) =>
      `هیچ راهنمایی با «${query}» مطابقت ندارد. «MIDI»، «ولوسیتی» یا «صادر کردن» را امتحان کنید.`,
    moveThroughResults: "جابه‌جایی بین نتیجه‌ها",
    close: "بستن",
    menu: "منوی مستندات",
    documentation: "مستندات",
    closeMenu: "بستن منو",
    findSomething: "جست‌وجوی مطلبی خاص…",
  },
  navigation: {
    overview: "نمای کلی پشتیبانی",
    backToMusic: "بازگشت به ساختن موسیقی",
  },
  footer: {
    tagline: "یک سکوئنسر MIDI در مرورگر.",
    shortcuts: "میان‌برها",
    reportIssue: "گزارش مشکل",
  },
  guide: {
    onThisPage: "در این صفحه",
    pageContents: "محتوای صفحه",
    referenceTable: (section: string) => `جدول مرجع ${section}`,
    somethingMissing: "چیزی کم است یا روشن نیست؟",
    suggestImprovement: "پیشنهاد بهبود",
    adjacentGuides: "راهنماهای مجاور",
    previous: "قبلی",
    next: "بعدی",
    supportAndDocs: "پشتیبانی و مستندات",
    needAHand: "کمک می‌خواهید؟",
    signalPath: "از مسیر سیگنال شروع کنید.",
    troubleshooting: "عیب‌یابی",
  },
  screenshot: {
    enlarge: (caption: string) => `بزرگ‌نمایی تصویر: ${caption}`,
    close: "بستن تصویر",
  },
  home: {
    eyebrow: "PUNCHER / مستندات",
    // the headline's three lines: "A few notes." / "Four ways" / "to play."
    title: ["چند نت.", "چهار راه", "برای نواختن."],
    description:
      "با سکوئنسر خود آشنا شوید. یک پترن بسازید، به هر وویس ریتم خودش را بدهید و ببینید استپ بعدی شما را به کجا می‌برد.",
    firstSequence: "نخستین سکانس خود را بسازید",
    startHere: "از این‌جا شروع کنید",
    workspace: "فضای کار",
    steps: "01—64 استپ",
    frameTitle: "PUNCHER / استپ سکوئنسر MIDI",
    heroCaption:
      "PUNCHER با یک شبکهٔ 64 استپی، تنظیمات سکوئنسر، ویرایشگر استپ و پترن‌های چهار وویس.",
    // after the big "04" and "01"
    independentVoices: "وویس مستقل",
    sharedSequence: "سکانس مشترک",
    startEyebrow: "از نخستین نت تا پچ نهایی",
    startTitle: "نقطهٔ شروع خود را پیدا کنید.",
    lookAround: "نگاهی به محیط برنامه بیندازید",
    cards: [
      {
        title: "وصل شوید",
        text: "صدای سینت داخلی را بشنوید یا MIDI را به DAW و سخت‌افزارتان بفرستید.",
        label: "صدای خود را آماده کنید",
      },
      {
        title: "یک سکانس بسازید",
        text: "نت‌ها را روی شبکه بگذارید. سرعت را تنظیم کنید، مسیری برگزینید و یک پرش اضافه کنید.",
        label: "کار با استپ‌ها",
      },
      {
        title: "به اجرا شکل دهید",
        text: "تغییرات ولوسیتی و کنترلر را رسم کنید. بگذارید هر استپ صدا را به حرکت درآورد.",
        label: "کاوش در انولوپ‌ها",
      },
    ],
    deepEyebrow: "زیر سطح",
    deepTitle: "سکانسی از نوعی دیگر.",
    // two lines
    deepAside: [
      "استپ‌ها نت‌ها را نگه می‌دارند.",
      "آنچه بعد رخ می‌دهد با وویس‌هاست.",
    ],
    voicesAlt: "چهار ردیف رنگی پترن وویس با ریتم‌های مستقل",
    voicesEyebrow: "ریتم / انتخاب نت",
    voicesTitle: "یک آکورد. چهار نگاه.",
    voicesText:
      "هر وویس استپ فعلی را با سرعت خودش می‌خواند. یک آکورد را به خط باس، آرپژ و ملودی‌ای تبدیل کنید که به هم می‌رسند و از هم دور می‌شوند.",
    voicesLink: "آشنایی با وویس‌ها",
    modulationAlt: "یک انولوپ MIDI CC که طول نت وویس 1 را مدوله می‌کند",
    modulationEyebrow: "کنترل / حرکت",
    modulationTitle: "پشتیبانی کامل از اتوماسیون MIDI CC.",
    modulationText:
      "انولوپ‌ها را رسم و ویرایش کنید تا تنظیمات سکوئنسر را مدوله کنند. یا انولوپ‌های CC دلخواه بسازید تا همراه مسیر MIDI شما فرستاده شوند.",
    modulationLink: "کار با مدولاسیون",
    references: "مرجع‌های کاربردی",
    exportTitle: "با خودتان ببرید",
    exportText: "صدور MIDI، WAV یا MP3",
    jumpsTitle: "مسیر را تغییر دهید",
    jumpsText: "تکرارها، مسیرهای فرعی و شانس",
    shortcutsTitle: "دست‌هایتان را در حرکت نگه دارید",
    shortcutsText: "مرجع صفحه‌کلید",
    helpEyebrow: "وقتی چیزی درست به گوش نمی‌رسد",
    helpTitle: "کمکتان می‌کنیم دوباره بنوازید.",
    helpText:
      "مسیر سیگنال را بررسی کنید، تنظیمی جاافتاده را پیدا کنید یا مشکلی را گزارش دهید.",
    troubleshooting: "عیب‌یابی",
    githubIssues: "گزارش‌های مشکل در GitHub",
  },
}

export default fa
