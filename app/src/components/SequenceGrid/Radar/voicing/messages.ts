import type { Language } from "../../../../localize/localization"
export const messages = {
  en: {
    "voicing-spread": "Spread",
    "voicing-top-line": "Top line",
    "voicing-pitch": "pitch",
    "voicing-spread-hint":
      "Drag outward to widen, inward to close. Octave moves keep the same pitch classes.",
    "voicing-top-hint":
      "Drag outward to raise the highest note. Another voice may become the melody. Pin the bass with Keep bass.",
    "voicing-spread-description":
      "Highest stored MIDI pitch minus lowest, including octave doubles. One note spans zero semitones.",
    "voicing-top-description":
      "The highest stored MIDI pitch in each step, including its octave. Octave moves preserve the chord’s pitch classes.",
    "voicing-gap":
      "No notes to measure. Empty, rest, skip and CC-only steps break the trace.",
    "voicing-selected": "Step {step} · {chord}",
    "voicing-semitones":
      "{count, plural, one {# semitone} other {# semitones}}",
    "voicing-interval":
      "{low} to {high}: {octaves, plural, one {# octave} other {# octaves}} and {semitones, plural, one {# semitone} other {# semitones}}.",
    "voicing-step-pitch": "Step {step}: {note}",
    "voicing-previous": "Previous · {step}",
    "voicing-current": "Selected · {step}",
    "voicing-next": "Next · {step}",
    "voicing-jump": "Jump to {step}: {note}. The contour stays in grid order.",
    "voicing-contour":
      "Absolute pitch, MIDI 0–127. Crosses mark missing notes; neighboring pitches can be outside this page.",
  },
  fr: {
    "voicing-spread": "Étendue",
    "voicing-top-line": "Voix supérieure",
    "voicing-pitch": "hauteur",
    "voicing-spread-hint":
      "Glissez vers l’extérieur pour élargir, vers l’intérieur pour resserrer. Les déplacements d’octave conservent les classes de hauteur.",
    "voicing-top-hint":
      "Glissez vers l’extérieur pour monter la note la plus aiguë. Une autre voix peut devenir la mélodie. Fixez la basse avec Garder la basse.",
    "voicing-spread-description":
      "Hauteur MIDI la plus aiguë moins la plus grave, doublures d’octave incluses. Une note donne zéro demi-ton.",
    "voicing-top-description":
      "La hauteur MIDI la plus aiguë de chaque pas, avec son octave. Les déplacements d’octave conservent les classes de hauteur de l’accord.",
    "voicing-gap":
      "Aucune note à mesurer. Les pas vides, silences, sauts et pas CC seuls interrompent la courbe.",
    "voicing-selected": "Pas {step} · {chord}",
    "voicing-semitones":
      "{count, plural, one {# demi-ton} other {# demi-tons}}",
    "voicing-interval":
      "De {low} à {high} : {octaves, plural, one {# octave} other {# octaves}} et {semitones, plural, one {# demi-ton} other {# demi-tons}}.",
    "voicing-step-pitch": "Pas {step} : {note}",
    "voicing-previous": "Précédent · {step}",
    "voicing-current": "Sélection · {step}",
    "voicing-next": "Suivant · {step}",
    "voicing-jump":
      "Saut vers {step} : {note}. La courbe suit l’ordre de la grille.",
    "voicing-contour":
      "Hauteur absolue, MIDI 0–127. Les croix indiquent les notes absentes ; les notes voisines peuvent être hors page.",
  },
  sk: {
    "voicing-spread": "Rozpätie",
    "voicing-top-line": "Vrchný hlas",
    "voicing-pitch": "výška",
    "voicing-spread-hint":
      "Ťahaním von rozšírite, dovnútra zúžite. Oktávové posuny zachovávajú tónové triedy.",
    "voicing-top-hint":
      "Ťahaním von zvýšite najvyšší tón. Melódiu môže prevziať iný hlas. Bas zafixujete voľbou Zachovať bas.",
    "voicing-spread-description":
      "Najvyšší uložený MIDI tón mínus najnižší vrátane oktávových zdvojení. Jeden tón má rozpätie nula poltónov.",
    "voicing-top-description":
      "Najvyšší uložený MIDI tón každého kroku vrátane oktávy. Oktávové posuny zachovávajú tónové triedy akordu.",
    "voicing-gap":
      "Žiadne tóny na meranie. Prázdne kroky, pomlčky, preskočenia a kroky iba s CC prerušia krivku.",
    "voicing-selected": "Krok {step} · {chord}",
    "voicing-semitones":
      "{count, plural, one {# poltón} few {# poltóny} other {# poltónov}}",
    "voicing-interval":
      "{low} až {high}: {octaves, plural, one {# oktáva} few {# oktávy} other {# oktáv}} a {semitones, plural, one {# poltón} few {# poltóny} other {# poltónov}}.",
    "voicing-step-pitch": "Krok {step}: {note}",
    "voicing-previous": "Predošlý · {step}",
    "voicing-current": "Vybraný · {step}",
    "voicing-next": "Ďalší · {step}",
    "voicing-jump": "Skok na {step}: {note}. Krivka zachováva poradie mriežky.",
    "voicing-contour":
      "Absolútna výška, MIDI 0–127. Krížiky označujú chýbajúce tóny; susedné tóny môžu byť mimo stránky.",
  },
  ja: {
    "voicing-spread": "音域幅",
    "voicing-top-line": "トップライン",
    "voicing-pitch": "音高",
    "voicing-spread-hint":
      "外側にドラッグすると広がり、内側で狭まります。オクターブ移動でピッチクラスを保ちます。",
    "voicing-top-hint":
      "外側にドラッグして最高音を上げます。別の声部が旋律になることもあります。「ベースを固定」で低音を固定できます。",
    "voicing-spread-description":
      "保存された最高MIDI音から最低音を引きます。オクターブ重複も含み、単音は0半音です。",
    "voicing-top-description":
      "各ステップで保存された最高MIDI音とオクターブです。オクターブ移動は和音のピッチクラスを保ちます。",
    "voicing-gap":
      "測定する音がありません。空、休符、スキップ、CCのみのステップで線が途切れます。",
    "voicing-selected": "ステップ {step} · {chord}",
    "voicing-semitones": "{count}半音",
    "voicing-interval":
      "{low}から{high}：{octaves}オクターブと{semitones}半音。",
    "voicing-step-pitch": "ステップ {step}：{note}",
    "voicing-previous": "前 · {step}",
    "voicing-current": "選択 · {step}",
    "voicing-next": "次 · {step}",
    "voicing-jump": "{step}へジャンプ：{note}。輪郭はグリッド順のままです。",
    "voicing-contour":
      "絶対音高、MIDI 0–127。×は音の欠落です。前後の音がこのページ外にある場合もあります。",
  },
  ko: {
    "voicing-spread": "음역 폭",
    "voicing-top-line": "최상성부",
    "voicing-pitch": "음높이",
    "voicing-spread-hint":
      "바깥으로 드래그하면 넓어지고 안쪽으로 드래그하면 좁아집니다. 옥타브 이동은 피치 클래스를 유지합니다.",
    "voicing-top-hint":
      "바깥으로 드래그하여 최고음을 올립니다. 다른 성부가 멜로디가 될 수 있습니다. 베이스 유지를 사용해 저음을 고정하세요.",
    "voicing-spread-description":
      "저장된 최고 MIDI 음에서 최저음을 뺍니다. 옥타브 중복을 포함하며 단음은 0반음입니다.",
    "voicing-top-description":
      "각 스텝에 저장된 최고 MIDI 음과 옥타브입니다. 옥타브 이동은 화음의 피치 클래스를 유지합니다.",
    "voicing-gap":
      "측정할 음이 없습니다. 빈 스텝, 쉼표, 건너뛰기 및 CC 전용 스텝에서는 선이 끊깁니다.",
    "voicing-selected": "스텝 {step} · {chord}",
    "voicing-semitones": "{count}반음",
    "voicing-interval":
      "{low}에서 {high}까지: {octaves}옥타브와 {semitones}반음.",
    "voicing-step-pitch": "스텝 {step}: {note}",
    "voicing-previous": "이전 · {step}",
    "voicing-current": "선택 · {step}",
    "voicing-next": "다음 · {step}",
    "voicing-jump": "{step}로 점프: {note}. 윤곽은 그리드 순서를 유지합니다.",
    "voicing-contour":
      "절대 음높이, MIDI 0–127. 십자는 누락된 음을 나타냅니다. 이웃 음은 현재 페이지 밖에 있을 수 있습니다.",
  },
  "zh-Hans": {
    "voicing-spread": "音域跨度",
    "voicing-top-line": "最高声部",
    "voicing-pitch": "音高",
    "voicing-spread-hint":
      "向外拖动可展开，向内拖动可收拢。八度移动保持音级不变。",
    "voicing-top-hint":
      "向外拖动以提高最高音。其他声部可能接替旋律。使用“保持低音”固定最低音。",
    "voicing-spread-description":
      "存储的最高 MIDI 音减去最低音，包括八度重复。单音的跨度为零个半音。",
    "voicing-top-description":
      "每一步存储的最高 MIDI 音及其八度。八度移动保持和弦音级不变。",
    "voicing-gap":
      "没有可测量的音符。空步、休止、跳过和仅含 CC 的步会中断曲线。",
    "voicing-selected": "第 {step} 步 · {chord}",
    "voicing-semitones": "{count} 个半音",
    "voicing-interval":
      "从 {low} 到 {high}：{octaves} 个八度及 {semitones} 个半音。",
    "voicing-step-pitch": "第 {step} 步：{note}",
    "voicing-previous": "上一步 · {step}",
    "voicing-current": "选中 · {step}",
    "voicing-next": "下一步 · {step}",
    "voicing-jump": "跳至第 {step} 步：{note}。曲线保持网格顺序。",
    "voicing-contour":
      "绝对音高，MIDI 0–127。叉号表示缺失音符；相邻音高可能位于本页之外。",
  },
  fa: {
    "voicing-spread": "گستره",
    "voicing-top-line": "خط بالا",
    "voicing-pitch": "زیرایی",
    "voicing-spread-hint":
      "برای باز کردن به بیرون و برای بستن به درون بکشید. جابه‌جایی اکتاو رده‌های زیرایی را حفظ می‌کند.",
    "voicing-top-hint":
      "برای بالا بردن بالاترین نت به بیرون بکشید. ممکن است صدای دیگری ملودی شود. با حفظ باس، نت پایین را ثابت کنید.",
    "voicing-spread-description":
      "بالاترین نت MIDI ذخیره‌شده منهای پایین‌ترین، شامل تکرار اکتاو. گسترهٔ یک نت صفر نیم‌پرده است.",
    "voicing-top-description":
      "بالاترین نت MIDI ذخیره‌شدهٔ هر گام با اکتاو آن. جابه‌جایی اکتاو رده‌های زیرایی آکورد را حفظ می‌کند.",
    "voicing-gap":
      "نتی برای اندازه‌گیری نیست. گام‌های خالی، سکوت، ردشده و فقط CC خط را قطع می‌کنند.",
    "voicing-selected": "گام {step} · {chord}",
    "voicing-semitones": "{count} نیم‌پرده",
    "voicing-interval":
      "از {low} تا {high}: {octaves} اکتاو و {semitones} نیم‌پرده.",
    "voicing-step-pitch": "گام {step}: {note}",
    "voicing-previous": "قبلی · {step}",
    "voicing-current": "انتخاب · {step}",
    "voicing-next": "بعدی · {step}",
    "voicing-jump": "پرش به {step}: {note}. خط، ترتیب شبکه را حفظ می‌کند.",
    "voicing-contour":
      "زیرایی مطلق، MIDI 0–127. ضربدر نشانهٔ نت‌های غایب است؛ نت‌های همسایه ممکن است بیرون این صفحه باشند.",
  },
  th: {
    "voicing-spread": "ช่วงเสียง",
    "voicing-top-line": "แนวเสียงบน",
    "voicing-pitch": "ระดับเสียง",
    "voicing-spread-hint":
      "ลากออกเพื่อขยาย ลากเข้าเพื่อหุบ การย้ายอ็อกเทฟจะคงกลุ่มระดับเสียงเดิมไว้",
    "voicing-top-hint":
      "ลากออกเพื่อยกโน้ตสูงสุด เสียงอื่นอาจกลายเป็นทำนอง ใช้คงเบสเพื่อตรึงเสียงต่ำสุด",
    "voicing-spread-description":
      "โน้ต MIDI สูงสุดที่บันทึกไว้ลบโน้ตต่ำสุด รวมโน้ตซ้ำต่างอ็อกเทฟ โน้ตเดียวมีช่วงศูนย์ครึ่งเสียง",
    "voicing-top-description":
      "โน้ต MIDI สูงสุดที่บันทึกไว้ในแต่ละสเต็ปพร้อมอ็อกเทฟ การย้ายอ็อกเทฟจะคงกลุ่มระดับเสียงของคอร์ดไว้",
    "voicing-gap": "ไม่มีโน้ตให้วัด สเต็ปว่าง หยุด ข้าม และ CC เท่านั้นจะทำให้เส้นขาด",
    "voicing-selected": "สเต็ป {step} · {chord}",
    "voicing-semitones": "{count} ครึ่งเสียง",
    "voicing-interval":
      "{low} ถึง {high}: {octaves} อ็อกเทฟกับ {semitones} ครึ่งเสียง",
    "voicing-step-pitch": "สเต็ป {step}: {note}",
    "voicing-previous": "ก่อนหน้า · {step}",
    "voicing-current": "เลือก · {step}",
    "voicing-next": "ถัดไป · {step}",
    "voicing-jump": "ข้ามไป {step}: {note} เส้นยังคงเรียงตามกริด",
    "voicing-contour":
      "ระดับเสียงสัมบูรณ์ MIDI 0–127 กากบาทแสดงโน้ตที่ขาดไป โน้ตข้างเคียงอาจอยู่นอกหน้านี้",
  },
} satisfies Record<Language, Record<string, string>>
