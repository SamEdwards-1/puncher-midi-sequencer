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
    mainNavigation: "پیمایش اصلی",
    skipToContent: "رفتن به محتوا",
    home: "صفحهٔ اصلی پشتیبانی PUNCHER",
    fieldGuide: "راهنمای عملی",
    search: "جست‌وجو در مستندات",
    support: "پشتیبانی",
    launchApp: "اجرای برنامه",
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
  },
  guide: {
    onThisPage: "در این صفحه",
    pageContents: "محتوای صفحه",
    referenceTable: (section: string) => `جدول مرجع ${section}`,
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
    title: ["اولین سکانس", "MIDI را", "بسازید"],
    description:
      "یک آکورد وارد کنید و با سینت داخلی بشنوید. می‌توانید با یک صدا نت باس را تکرار کنید و هم‌زمان با صدای دیگری آرپژ بنوازید.",
    firstSequence: "نخستین سکانس خود را بسازید",
    startHere: "از این‌جا شروع کنید",
    workspace: "فضای کار",
    steps: "01—64 استپ",
    frameTitle: "PUNCHER / استپ سکوئنسر MIDI",
    heroCaption:
      "PUNCHER با یک شبکهٔ 16 استپی، تنظیمات سکوئنسر، ویرایشگر استپ و چهار لاین وویس روی پیانو رول، در حالی که وویس 1 روی یک نقطه باز است.",
    // after the big "04" and "01"
    independentVoices: "وویس مستقل",
    sharedSequence: "سکانس مشترک",
    startEyebrow: "شروع کار",
    startTitle: "آشنایی با PUNCHER",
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
    deepEyebrow: "الگوها و مدولاسیون",
    deepTitle: "صداها چطور آکورد را می‌نوازند؟",
    // two lines
    deepAside: ["هر استپ تا چهار نت دارد.", "هر صدا هر بار یکی را می‌نوازد."],
    voicesAlt:
      "وویس 1 در تمام عرض پیانو رول باز شده و نقطه‌های پترن، تنظیمات وویس و گزینه‌های نقطه دیده می‌شوند",
    voicesEyebrow: "ریتم / انتخاب نت",
    voicesTitle: "باس و آرپژ هم‌زمان",
    voicesText:
      "صدای اول را طوری تنظیم کنید که بم‌ترین نت را تکرار کند. با صدای دوم نت‌های آکورد را از بم به زیر بنوازید.",
    voicesLink: "آشنایی با وویس‌ها",
    modulationAlt:
      "یک انولوپ پله‌ای MIDI CC که گیت وویس 1 را با شانزده مقدار تغییر می‌دهد",
    modulationEyebrow: "کنترل / حرکت",
    modulationTitle: "تغییر کشش نت‌ها",
    modulationText:
      "چرخ‌دندهٔ کنار Gate را باز کنید و یک پوش بکشید. هرچه خط بالاتر باشد، نت بیشتر کشیده می‌شود.",
    modulationLink: "کار با مدولاسیون",
    references: "مرجع‌های کاربردی",
    exportTitle: "خروجی سکانس",
    exportText: "صدور MIDI، WAV یا MP3",
    jumpsTitle: "مسیر را تغییر دهید",
    jumpsText: "تکرارها، مسیرهای فرعی و شانس",
    shortcutsTitle: "میانبرهای صفحه‌کلید",
    shortcutsText: "مرجع صفحه‌کلید",
    helpEyebrow: "وقتی چیزی درست به گوش نمی‌رسد",
    helpTitle: "صدا نمی‌شنوید؟",
    helpText: "صداهای فعال و خروجی‌های MIDI را بررسی کنید.",
    troubleshooting: "عیب‌یابی",
  },
}

export default fa
