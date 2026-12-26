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
    mainNavigation: "การนำทางหลัก",
    skipToContent: "ข้ามไปยังเนื้อหา",
    home: "หน้าแรกศูนย์ช่วยเหลือ PUNCHER",
    fieldGuide: "คู่มือ",
    search: "ค้นหาเอกสาร",
    support: "ช่วยเหลือ",
    launchApp: "เปิดแอป",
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
  },
  guide: {
    onThisPage: "ในหน้านี้",
    pageContents: "สารบัญของหน้า",
    referenceTable: (section: string) => `ตารางอ้างอิง ${section}`,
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
    title: ["สร้าง", "ซีเควนซ์ MIDI", "แรกของคุณ"],
    description:
      "ใส่คอร์ดแล้วลองฟังด้วยซินธ์ในตัว ให้เสียงหนึ่งเล่นเบสซ้ำ ขณะที่อีกเสียงไล่โน้ตในคอร์ดเดียวกัน",
    firstSequence: "สร้างซีเควนซ์แรกของคุณ",
    startHere: "เริ่มที่นี่",
    workspace: "พื้นที่ทำงาน",
    steps: "01—64 สเต็ป",
    frameTitle: "PUNCHER / สเต็ปซีเควนเซอร์ MIDI",
    heroCaption:
      "PUNCHER พร้อมกริด 16 สเต็ป การตั้งค่าซีเควนเซอร์ แผงแก้ไขสเต็ป และเลนวอยซ์สี่เลนเหนือเปียโนโรลล์ โดยวอยซ์ 1 เปิดอยู่ที่จุดหนึ่ง",
    // after the big "04" and "01"
    independentVoices: "วอยซ์อิสระ",
    sharedSequence: "ซีเควนซ์ที่ใช้ร่วมกัน",
    startEyebrow: "เริ่มใช้งาน",
    startTitle: "วิธีใช้ PUNCHER เบื้องต้น",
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
    deepEyebrow: "แพทเทิร์นและมอดูเลชัน",
    deepTitle: "แต่ละเสียงเล่นคอร์ดอย่างไร",
    // two lines
    deepAside: ["หนึ่งสเต็ปใส่ได้สูงสุดสี่โน้ต", "แต่ละเสียงเลือกเล่นทีละโน้ต"],
    voicesAlt:
      "วอยซ์ 1 ขยายเต็มความกว้างของเปียโนโรล พร้อมแสดงจุดแพทเทิร์น การตั้งค่าวอยซ์ และตัวเลือกของจุด",
    voicesEyebrow: "จังหวะ / การเลือกโน้ต",
    voicesTitle: "เล่นเบสคู่กับอาร์เปจจิโอ",
    voicesText: "ตั้งเสียงที่ 1 ให้เล่นโน้ตต่ำสุดซ้ำ แล้วให้เสียงที่ 2 ไล่โน้ตในคอร์ดจากต่ำไปสูง",
    voicesLink: "ทำความเข้าใจวอยซ์",
    modulationAlt: "เอนเวโลป MIDI CC แบบขั้นบันไดที่เปลี่ยนเกตของวอยซ์ 1 ด้วยค่าสิบหกค่า",
    modulationEyebrow: "การควบคุม / การเคลื่อนไหว",
    modulationTitle: "ปรับความยาวของโน้ต",
    modulationText: "เปิดรูปเฟืองข้าง Gate แล้ววาดเอนเวโลป ยิ่งเส้นอยู่สูง โน้ตยิ่งดังนาน",
    modulationLink: "ใช้งานโมดูเลชัน",
    references: "ข้อมูลอ้างอิงที่มีประโยชน์",
    exportTitle: "ส่งออกซีเควนซ์",
    exportText: "ส่งออก MIDI, WAV หรือ MP3",
    jumpsTitle: "เปลี่ยนเส้นทาง",
    jumpsText: "เล่นซ้ำ แวะทางอ้อม และเสี่ยงโอกาส",
    shortcutsTitle: "แป้นพิมพ์ลัด",
    shortcutsText: "ข้อมูลอ้างอิงคีย์ลัด",
    helpEyebrow: "เมื่อเสียงไม่เป็นอย่างที่ควร",
    helpTitle: "ไม่ได้ยินเสียงใช่ไหม",
    helpText: "ตรวจสอบเสียงที่เปิดใช้และเอาต์พุต MIDI",
    troubleshooting: "การแก้ปัญหา",
  },
}

export default th
