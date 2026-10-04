import type { SiteStrings } from "./en"

// Thai
const th: SiteStrings = {
  meta: {
    title: "PUNCHER — ความช่วยเหลือและเอกสาร",
    // "%s" is the guide's title
    titleTemplate: "%s · ศูนย์ช่วยเหลือ PUNCHER",
    description:
      "เรียนรู้ PUNCHER สเต็ปซีเควนเซอร์ MIDI บนเบราว์เซอร์ พร้อมคู่มือเรื่องวอยซ์อิสระ การกระโดดแบบมีเงื่อนไข โมดูเลชัน การอัด และการส่งออก",
  },
  header: {
    skipToContent: "ข้ามไปยังเนื้อหา",
    home: "หน้าแรกศูนย์ช่วยเหลือ PUNCHER",
    fieldGuide: "คู่มือ",
    search: "ค้นหาเอกสาร",
    support: "ช่วยเหลือ",
    launchApp: "เปิดแอป",
    github: "PUNCHER บน GitHub",
    darkMode: "เปลี่ยนเป็นโหมดมืด",
    lightMode: "เปลี่ยนเป็นโหมดสว่าง",
    openMenu: "เปิดเมนูเอกสาร",
    language: "ภาษา",
    searchPlaceholder: "ค้นหาสเต็ป วอยซ์ MIDI…",
    closeSearch: "ปิดการค้นหา",
    matchingGuides: (count: number) => `คู่มือที่ตรงกัน ${count} รายการ`,
    popularGuides: "คู่มือยอดนิยม",
    noMatches: (query: string) =>
      `ไม่พบคู่มือที่ตรงกับ “${query}” ลองค้นหา “MIDI”, “เวโลซิตี้” หรือ “ส่งออก”`,
    moveThroughResults: "เลื่อนดูผลลัพธ์",
    close: "ปิด",
    menu: "เมนูเอกสาร",
    documentation: "เอกสาร",
    closeMenu: "ปิดเมนู",
    findSomething: "ค้นหาเรื่องที่ต้องการ…",
  },
  navigation: {
    overview: "ภาพรวมศูนย์ช่วยเหลือ",
    backToMusic: "กลับไปทำเพลง",
  },
  footer: {
    tagline: "ซีเควนเซอร์ MIDI บนเบราว์เซอร์",
    shortcuts: "คีย์ลัด",
    reportIssue: "รายงานปัญหา",
  },
  guide: {
    onThisPage: "ในหน้านี้",
    pageContents: "สารบัญของหน้า",
    referenceTable: (section: string) => `ตารางอ้างอิง ${section}`,
    somethingMissing: "มีอะไรขาดหายหรือยังไม่ชัดเจนหรือไม่",
    suggestImprovement: "เสนอแนะการปรับปรุง",
    adjacentGuides: "คู่มือก่อนหน้าและถัดไป",
    previous: "ก่อนหน้า",
    next: "ถัดไป",
    supportAndDocs: "ความช่วยเหลือและเอกสาร",
    needAHand: "ต้องการความช่วยเหลือ",
    signalPath: "เริ่มตรวจจากเส้นทางสัญญาณ",
    troubleshooting: "การแก้ปัญหา",
  },
  screenshot: {
    enlarge: (caption: string) => `ขยายภาพหน้าจอ: ${caption}`,
    close: "ปิดภาพหน้าจอ",
  },
  home: {
    eyebrow: "PUNCHER / เอกสาร",
    // the headline's three lines: "A few notes." / "Four ways" / "to play."
    title: ["โน้ตไม่กี่ตัว", "เล่นได้", "สี่แบบ"],
    description:
      "ทำความรู้จักซีเควนเซอร์ของคุณ สร้างแพทเทิร์น ให้แต่ละวอยซ์มีจังหวะของตัวเอง แล้วดูว่าสเต็ปถัดไปจะพาคุณไปที่ไหน",
    firstSequence: "สร้างซีเควนซ์แรกของคุณ",
    startHere: "เริ่มที่นี่",
    workspace: "พื้นที่ทำงาน",
    steps: "01—64 สเต็ป",
    frameTitle: "PUNCHER / สเต็ปซีเควนเซอร์ MIDI",
    heroCaption:
      "PUNCHER พร้อมกริด 64 สเต็ป การตั้งค่าซีเควนเซอร์ แผงแก้ไขสเต็ป และแพทเทิร์นของวอยซ์ทั้งสี่",
    // after the big "04" and "01"
    independentVoices: "วอยซ์อิสระ",
    sharedSequence: "ซีเควนซ์ที่ใช้ร่วมกัน",
    startEyebrow: "จากโน้ตแรกจนถึงแพตช์ที่เสร็จสมบูรณ์",
    startTitle: "หาจุดเริ่มต้นของคุณ",
    lookAround: "ลองสำรวจหน้าจอ",
    cards: [
      {
        title: "เชื่อมต่อ",
        text: "ฟังซินธ์ในตัว หรือส่ง MIDI ไปยัง DAW และฮาร์ดแวร์ของคุณ",
        label: "ตั้งค่าเสียง",
      },
      {
        title: "สร้างซีเควนซ์",
        text: "วางโน้ตบนกริด ตั้งอัตรา เลือกเส้นทาง แล้วเพิ่มการกระโดด",
        label: "ทำงานกับสเต็ป",
      },
      {
        title: "ปรุงแต่งการเล่น",
        text: "วาดการเปลี่ยนแปลงของเวโลซิตี้และคอนโทรลเลอร์ ให้แต่ละสเต็ปขับเคลื่อนเสียง",
        label: "สำรวจเอนเวโลป",
      },
    ],
    deepEyebrow: "เบื้องลึก",
    deepTitle: "ซีเควนซ์อีกแบบหนึ่ง",
    // two lines
    deepAside: ["สเต็ปเก็บโน้ตไว้", "ส่วนจะเล่นอย่างไรต่อ วอยซ์เป็นผู้กำหนด"],
    voicesAlt: "แถวแพทเทิร์นของวอยซ์สี่สีที่มีจังหวะเป็นอิสระต่อกัน",
    voicesEyebrow: "จังหวะ / การเลือกโน้ต",
    voicesTitle: "คอร์ดเดียว สี่มุมมอง",
    voicesText:
      "วอยซ์แต่ละตัวอ่านสเต็ปปัจจุบันด้วยอัตราของตัวเอง เปลี่ยนคอร์ดเดียวให้เป็นเบสไลน์ อาร์เปจโจ และทำนอง ที่มาบรรจบกันแล้วแยกห่างออกไป",
    voicesLink: "ทำความเข้าใจวอยซ์",
    modulationAlt: "เอนเวโลป MIDI CC ที่โมดูเลตความยาวโน้ตของวอยซ์ 1",
    modulationEyebrow: "การควบคุม / การเคลื่อนไหว",
    modulationTitle: "รองรับออโตเมชัน MIDI CC เต็มรูปแบบ",
    modulationText:
      "วาดและแก้ไขเอนเวโลปเพื่อโมดูเลตการตั้งค่าของซีเควนเซอร์ หรือสร้างเอนเวโลป CC ใดก็ได้เพื่อส่งไปตามเส้นทาง MIDI ของคุณ",
    modulationLink: "ใช้งานโมดูเลชัน",
    references: "ข้อมูลอ้างอิงที่มีประโยชน์",
    exportTitle: "นำงานติดตัวไป",
    exportText: "ส่งออก MIDI, WAV หรือ MP3",
    jumpsTitle: "เปลี่ยนเส้นทาง",
    jumpsText: "เล่นซ้ำ แวะทางอ้อม และเสี่ยงโอกาส",
    shortcutsTitle: "มือไม่ต้องหยุด",
    shortcutsText: "ข้อมูลอ้างอิงคีย์ลัด",
    helpEyebrow: "เมื่อเสียงไม่เป็นอย่างที่ควร",
    helpTitle: "มาทำให้คุณกลับไปเล่นได้",
    helpText: "ตรวจเส้นทางสัญญาณ หาการตั้งค่าที่ขาดไป หรือรายงานปัญหา",
    troubleshooting: "การแก้ปัญหา",
    githubIssues: "Issues บน GitHub",
  },
}

export default th
