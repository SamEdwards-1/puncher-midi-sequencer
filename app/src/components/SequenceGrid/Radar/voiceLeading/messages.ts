import type { Language } from "../../../../localize/localization"
export const messages = {
  en: {
    "voice-tension-unit": "tension units",
    "voice-jump": "Jump {step}",
    "voice-continuity": "Continuity",
    "voice-percent": "%",
    "voice-continuity-hint": "Exact pitches retained",
    "voice-continuity-description":
      "Exact MIDI pitches held ÷ larger chord size, rounded to a whole percent. Octave displacement loses the match.",
    "voice-fraction": "{held} of {count} · {percent}%",
    "voice-single": "Voice leading needs at least two steps.",
    "voice-missing": "No comparison: missing notes.",
    "voice-unequal": "No comparison: different note counts.",
    "voice-held": "Held: {notes}",
    "voice-departures": "Departures: {notes}",
    "voice-arrivals": "Arrivals: {notes}",
    "voice-tension-description":
      "Tension uses distinct pitch classes: twice the semitone pairs + twice the tritone pairs + whole-tone pairs. G7 scores 3. Neighbor movements below remain in semitones.",
    "voice-movement-description":
      "Stored MIDI pitches, including octave doubles, are sorted and paired by rank. Sum the absolute semitone changes. Both neighbors follow full grid order, wrapping at the ends.",
  },
  fr: {
    "voice-tension-unit": "unités de tension",
    "voice-jump": "Saut {step}",
    "voice-continuity": "Continuité",
    "voice-percent": "%",
    "voice-continuity-hint": "Hauteurs exactes conservées",
    "voice-continuity-description":
      "Hauteurs MIDI conservées ÷ taille du plus grand accord, arrondies en pourcentage. Un déplacement d’octave perd la correspondance.",
    "voice-fraction": "{held} sur {count} · {percent}%",
    "voice-single": "La conduite des voix nécessite au moins deux pas.",
    "voice-missing": "Comparaison impossible : notes manquantes.",
    "voice-unequal": "Comparaison impossible : nombres de notes différents.",
    "voice-held": "Tenues : {notes}",
    "voice-departures": "Départs : {notes}",
    "voice-arrivals": "Arrivées : {notes}",
    "voice-tension-description":
      "Classes de hauteur distinctes : 2 × demi-tons + 2 × tritons + tons entiers. Sol7 vaut 3. Les mouvements voisins restent en demi-tons.",
    "voice-movement-description":
      "Les hauteurs MIDI, doublures d’octave incluses, sont triées et appariées par rang. Somme des déplacements absolus en demi-tons. Les voisins suivent la grille en boucle.",
  },
  sk: {
    "voice-tension-unit": "jednotky napätia",
    "voice-jump": "Skok {step}",
    "voice-continuity": "Kontinuita",
    "voice-percent": "%",
    "voice-continuity-hint": "Zachované presné výšky",
    "voice-continuity-description":
      "Zachované MIDI výšky ÷ veľkosť väčšieho akordu, zaokrúhlené na celé percento. Posun oktávy ruší zhodu.",
    "voice-fraction": "{held} z {count} · {percent}%",
    "voice-single": "Vedenie hlasov vyžaduje aspoň dva kroky.",
    "voice-missing": "Bez porovnania: chýbajúce noty.",
    "voice-unequal": "Bez porovnania: rozdielny počet nôt.",
    "voice-held": "Držané: {notes}",
    "voice-departures": "Odchody: {notes}",
    "voice-arrivals": "Príchody: {notes}",
    "voice-tension-description":
      "Rôzne výškové triedy: 2 × poltóny + 2 × tritóny + celé tóny. G7 má 3. Susedné pohyby sú v poltónoch.",
    "voice-movement-description":
      "MIDI výšky vrátane oktávových zdvojení sa zoradia a spárujú podľa poradia. Súčet absolútnych zmien v poltónoch. Susedia sledujú celú mriežku v slučke.",
  },
  ja: {
    "voice-tension-unit": "緊張度",
    "voice-jump": "ジャンプ {step}",
    "voice-continuity": "連続性",
    "voice-percent": "%",
    "voice-continuity-hint": "保持された正確な音高",
    "voice-continuity-description":
      "保持されたMIDI音高数を大きい方の和音の音数で割り、整数の百分率に丸めます。オクターブ移動は一致しません。",
    "voice-fraction": "{count}音中{held}音 · {percent}%",
    "voice-single": "声部進行には2ステップ以上が必要です。",
    "voice-missing": "比較不可：音がありません。",
    "voice-unequal": "比較不可：音数が異なります。",
    "voice-held": "保持：{notes}",
    "voice-departures": "離れる音：{notes}",
    "voice-arrivals": "入る音：{notes}",
    "voice-tension-description":
      "異なるピッチクラスで計算：半音の組×2＋三全音の組×2＋全音の組。G7は3です。隣接する動きは半音単位です。",
    "voice-movement-description":
      "オクターブ重複を含むMIDI音高を昇順で対応させ、半音変化の絶対値を合計します。隣接ステップはグリッド全体の順序で循環します。",
  },
  ko: {
    "voice-tension-unit": "긴장도 단위",
    "voice-jump": "점프 {step}",
    "voice-continuity": "연속성",
    "voice-percent": "%",
    "voice-continuity-hint": "유지되는 정확한 음높이",
    "voice-continuity-description":
      "유지된 MIDI 음높이 수를 더 큰 코드의 음 수로 나누고 정수 백분율로 반올림합니다. 옥타브 이동은 일치하지 않습니다.",
    "voice-fraction": "{count}개 중 {held}개 · {percent}%",
    "voice-single": "성부 진행에는 두 개 이상의 스텝이 필요합니다.",
    "voice-missing": "비교 불가: 음이 없습니다.",
    "voice-unequal": "비교 불가: 음의 수가 다릅니다.",
    "voice-held": "유지: {notes}",
    "voice-departures": "떠나는 음: {notes}",
    "voice-arrivals": "들어오는 음: {notes}",
    "voice-tension-description":
      "서로 다른 음고류로 계산: 반음 쌍×2 + 증4도 쌍×2 + 온음 쌍. G7은 3입니다. 인접 움직임은 반음 단위입니다.",
    "voice-movement-description":
      "옥타브 중복을 포함한 MIDI 음높이를 정렬하고 순서대로 짝지어 반음 변화의 절댓값을 합합니다. 이웃은 전체 그리드 순서로 순환합니다.",
  },
  "zh-Hans": {
    "voice-tension-unit": "紧张度单位",
    "voice-jump": "跳转 {step}",
    "voice-continuity": "连续性",
    "voice-percent": "%",
    "voice-continuity-hint": "保留的精确音高",
    "voice-continuity-description":
      "保留的MIDI音高数量除以较大和弦的音符数，四舍五入为整数百分比。八度移动不算相同。",
    "voice-fraction": "{count}个中保留{held}个 · {percent}%",
    "voice-single": "声部进行至少需要两个步。",
    "voice-missing": "无法比较：缺少音符。",
    "voice-unequal": "无法比较：音符数量不同。",
    "voice-held": "保留：{notes}",
    "voice-departures": "离开：{notes}",
    "voice-arrivals": "进入：{notes}",
    "voice-tension-description":
      "按不同音级计算：半音对×2＋三全音对×2＋全音对。G7得分为3。相邻移动仍以半音计。",
    "voice-movement-description":
      "对包含八度重复的MIDI音高排序并按序配对，累加半音变化的绝对值。相邻步遵循完整网格顺序并循环。",
  },
  fa: {
    "voice-tension-unit": "واحد تنش",
    "voice-jump": "پرش {step}",
    "voice-continuity": "پیوستگی",
    "voice-percent": "%",
    "voice-continuity-hint": "زیرایی‌های دقیق حفظ‌شده",
    "voice-continuity-description":
      "تعداد زیرایی‌های MIDI حفظ‌شده تقسیم بر اندازهٔ آکورد بزرگ‌تر، گرد شده به درصد صحیح. جابه‌جایی اکتاو تطابق را از بین می‌برد.",
    "voice-fraction": "{held} از {count} · {percent}%",
    "voice-single": "هدایت صدا دست‌کم به دو گام نیاز دارد.",
    "voice-missing": "مقایسه ممکن نیست: نت‌ها موجود نیستند.",
    "voice-unequal": "مقایسه ممکن نیست: تعداد نت‌ها متفاوت است.",
    "voice-held": "حفظ‌شده: {notes}",
    "voice-departures": "خروج: {notes}",
    "voice-arrivals": "ورود: {notes}",
    "voice-tension-description":
      "رده‌های زیرایی متمایز: دو برابر جفت‌های نیم‌پرده + دو برابر تریتون + جفت‌های تمام‌پرده. امتیاز G7 برابر ۳ است. حرکت همسایه‌ها با نیم‌پرده سنجیده می‌شود.",
    "voice-movement-description":
      "زیرایی‌های MIDI شامل تکرار اکتاو مرتب و بر اساس رتبه جفت می‌شوند. مجموع قدرمطلق تغییرات نیم‌پرده است. همسایه‌ها ترتیب کامل شبکه را به صورت حلقه دنبال می‌کنند.",
  },
  th: {
    "voice-tension-unit": "หน่วยความตึงเครียด",
    "voice-jump": "ข้าม {step}",
    "voice-continuity": "ความต่อเนื่อง",
    "voice-percent": "%",
    "voice-continuity-hint": "ระดับเสียงตรงกันที่คงไว้",
    "voice-continuity-description":
      "จำนวนระดับเสียง MIDI ที่คงไว้หารด้วยจำนวนโน้ตของคอร์ดที่ใหญ่กว่า แล้วปัดเป็นเปอร์เซ็นต์จำนวนเต็ม การย้ายอ็อกเทฟจะไม่ตรงกัน",
    "voice-fraction": "{held} จาก {count} · {percent}%",
    "voice-single": "การดำเนินแนวเสียงต้องมีอย่างน้อยสองสเต็ป",
    "voice-missing": "เปรียบเทียบไม่ได้: ไม่มีโน้ต",
    "voice-unequal": "เปรียบเทียบไม่ได้: จำนวนโน้ตต่างกัน",
    "voice-held": "คงไว้: {notes}",
    "voice-departures": "ออก: {notes}",
    "voice-arrivals": "เข้า: {notes}",
    "voice-tension-description":
      "ใช้คลาสระดับเสียงที่ไม่ซ้ำ: คู่ครึ่งเสียง×2 + คู่ไตรโทน×2 + คู่เต็มเสียง G7 ได้ 3 การเคลื่อนที่ข้างเคียงยังใช้หน่วยครึ่งเสียง",
    "voice-movement-description":
      "เรียงระดับเสียง MIDI รวมการซ้ำอ็อกเทฟแล้วจับคู่ตามลำดับ รวมค่าสัมบูรณ์ของการเปลี่ยนครึ่งเสียง สเต็ปข้างเคียงตามลำดับกริดทั้งหมดแบบวนรอบ",
  },
} satisfies Record<Language, Record<string, string>>
