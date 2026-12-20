import type { Language } from "../../../../localize/localization"
export const messages = {
  en: {
    "harmony-brightness": "Brightness",
    "harmony-gravity": "Gravity",
    "harmony-chromaticism": "Chromaticism",
    "harmony-learn": "Learn about chromaticism",
    "harmony-chromaticism-guide":
      "Chromaticism measures how much of a chord falls outside the selected scale. The same note in different octaves counts once.",
    "harmony-chromaticism-wheel":
      "Read the steps clockwise from the top, one per spoke. The inner ring is 0% and the outer ring is 100%. Each ring adds 25 percentage points.",
    "harmony-chromaticism-example":
      "In this example, {to} replaces {from} and takes one of three notes outside the scale.",
    "harmony-wheel-order": "Read one step per spoke, clockwise from the top.",
    "harmony-brightness-wheel":
      "Brightness runs from −6 fifths on the inner ring to +5 on the outer ring.",
    "harmony-fifths": "fifths",
    "harmony-points": "points",
    "harmony-percent": "percent",
    "harmony-unavailable":
      "Select a scale. Brightness and Gravity require a major scale. Empty steps have no score.",
    "harmony-color": "Estimate the chord’s color relative to the key.",
    "harmony-estimate":
      "Each distinct pitch class contributes once. Validate this estimate by listening.",
    "harmony-guide":
      "Harmony describes how chords relate to a key. Gravity estimates the pull toward {tonic} major. The farther a point is from the center, the stronger the pull.",
    "harmony-cues":
      "A resolution cue is a note that suggests a return to the home chord. Each highlighted row adds one cue point. Doubling a note adds no extra points.",
    "harmony-cue-title": "Resolution cues",
    "harmony-bass-cue": "Dominant bass",
    "harmony-leading-cue": "Leading tone",
    "harmony-fourth-cue": "Fourth degree",
    "harmony-moves":
      "Arrows show possible moves. Only the current chord affects the score.",
    "harmony-total": "Total: {score}/3",
    "harmony-next": "Actual next step {step}: {chord}",
    "harmony-jump": "Possible jump to step {step}: {chord}",
    "harmony-possible":
      "Gravity measures possible resolution; the following chord does not change the score.",
    "harmony-flat": "Flatter",
    "harmony-sharp": "Sharper",
    "harmony-mean": "Mean: {score} fifths",
    "harmony-tie":
      "The circle boundary uses −6 rather than +6 for the same pitch class.",
    "harmony-count":
      "{outside}/{total} distinct pitch classes outside the scale · {score}%",
    "harmony-outside": "Outside tones: {notes}",
    "harmony-all-in": "All pitch classes belong to the scale.",
    "harmony-borrowed":
      "Borrowed tones are identified, never automatically corrected.",
    "harmony-edit":
      "Change one stored note toward a different score. Locks can block all alternatives.",
    "harmony-major-only": "This model requires a major scale.",
    "harmony-empty": "No notes in this step.",
  },
  fr: {
    "harmony-brightness": "Brillance",
    "harmony-gravity": "Gravité",
    "harmony-chromaticism": "Chromatisme",
    "harmony-learn": "En savoir plus sur le chromatisme",
    "harmony-chromaticism-guide":
      "Le chromatisme mesure la proportion de notes de l’accord étrangères à la gamme choisie. Une note jouée à plusieurs octaves ne compte qu’une fois.",
    "harmony-chromaticism-wheel":
      "Lisez les pas dans le sens horaire à partir du haut, un par rayon. Sur le cercle intérieur, aucune note ne sort de la gamme (0 %). Sur le cercle extérieur, elles en sortent toutes (100 %).",
    "harmony-chromaticism-example":
      "Dans cet exemple, {to} remplace {from}. Une note sur trois sort de la gamme.",
    "harmony-wheel-order":
      "Lisez les pas dans le sens horaire à partir du haut, un par rayon.",
    "harmony-brightness-wheel":
      "La brillance va de −6 quintes sur le cercle intérieur à +5 sur le cercle extérieur.",
    "harmony-fifths": "quintes",
    "harmony-points": "points",
    "harmony-percent": "pour cent",
    "harmony-unavailable":
      "Sélectionnez une gamme. Brillance et Gravité nécessitent une gamme majeure. Les pas vides n’ont pas de score.",
    "harmony-color": "Estimer la couleur de l’accord dans la tonalité.",
    "harmony-estimate":
      "Chaque classe de hauteur compte une fois. Validez l’estimation à l’écoute.",
    "harmony-guide":
      "L’harmonie décrit le rapport des accords à la tonalité. La gravité estime l’attraction vers {tonic} majeur. Plus le point est loin du centre, plus l’attraction est forte.",
    "harmony-cues":
      "Un indice de résolution est une note qui suggère un retour au repos. Chaque indice en surbrillance vaut un point, même si la note est doublée à l’octave.",
    "harmony-cue-title": "Indices de résolution",
    "harmony-bass-cue": "Dominante à la basse",
    "harmony-leading-cue": "Sensible",
    "harmony-fourth-cue": "Quatrième degré",
    "harmony-moves":
      "Les flèches indiquent des mouvements possibles. Seul l’accord actuel compte.",
    "harmony-total": "Total : {score}/3",
    "harmony-next": "Pas suivant réel {step} : {chord}",
    "harmony-jump": "Saut possible au pas {step} : {chord}",
    "harmony-possible":
      "La gravité mesure une résolution possible ; l’accord suivant ne change pas le score.",
    "harmony-flat": "Bémols",
    "harmony-sharp": "Dièses",
    "harmony-mean": "Moyenne : {score} quintes",
    "harmony-tie":
      "La limite du cercle utilise −6 plutôt que +6 pour la même classe de hauteur.",
    "harmony-count":
      "{outside}/{total} classes de hauteur hors gamme · {score}%",
    "harmony-outside": "Notes hors gamme : {notes}",
    "harmony-all-in": "Toutes les classes de hauteur sont dans la gamme.",
    "harmony-borrowed":
      "Les notes empruntées sont identifiées, jamais corrigées automatiquement.",
    "harmony-edit":
      "Modifiez une note stockée pour changer le score. Les verrous peuvent bloquer toutes les options.",
    "harmony-major-only": "Ce modèle nécessite une gamme majeure.",
    "harmony-empty": "Ce pas ne contient aucune note.",
  },
  sk: {
    "harmony-brightness": "Jas",
    "harmony-gravity": "Gravitácia",
    "harmony-chromaticism": "Chromatickosť",
    "harmony-learn": "Viac o chromatickosti",
    "harmony-chromaticism-guide":
      "Chromatickosť udáva podiel tónov akordu mimo zvolenej stupnice. Rovnaký tón v rôznych oktávach sa počíta iba raz.",
    "harmony-chromaticism-wheel":
      "Začnite hore a čítajte kroky v smere hodinových ručičiek, jeden na každom lúči. Na vnútornom kruhu sú všetky tóny v stupnici (0 % mimo nej), na vonkajšom sú všetky mimo nej (100 %).",
    "harmony-chromaticism-example":
      "V príklade {to} nahradí {from}. Jeden z troch tónov je tak mimo stupnice.",
    "harmony-wheel-order":
      "Postupujte zhora v smere hodinových ručičiek, jeden krok na každom lúči.",
    "harmony-brightness-wheel":
      "Jas siaha od −6 kvínt na vnútornom kruhu po +5 na vonkajšom.",
    "harmony-fifths": "kvinty",
    "harmony-points": "body",
    "harmony-percent": "percent",
    "harmony-unavailable":
      "Vyberte stupnicu. Jas a Gravitácia vyžadujú durovú stupnicu. Prázdne kroky nemajú skóre.",
    "harmony-color": "Odhad farby akordu voči tónine.",
    "harmony-estimate":
      "Každá tónová trieda prispieva raz. Odhad overte počúvaním.",
    "harmony-guide":
      "Harmónia opisuje vzťah akordov k tónine. Gravitácia odhaduje ťah k {tonic} dur. Čím je bod ďalej od stredu, tým je ťah silnejší.",
    "harmony-cues":
      "Signál rozvedenia je tón, ktorý naznačuje, ako môže napätie ustúpiť. Každý zvýraznený signál pridá jeden bod, aj keď sa tón opakuje vo viacerých oktávach.",
    "harmony-cue-title": "Signály rozvedenia",
    "harmony-bass-cue": "Dominanta v base",
    "harmony-leading-cue": "Citlivý tón",
    "harmony-fourth-cue": "Štvrtý stupeň",
    "harmony-moves":
      "Šípky ukazujú možné pohyby. Skóre určuje iba aktuálny akord.",
    "harmony-total": "Spolu: {score}/3",
    "harmony-next": "Skutočný ďalší krok {step}: {chord}",
    "harmony-jump": "Možný skok na krok {step}: {chord}",
    "harmony-possible":
      "Gravitácia meria možnosť rozvedenia; ďalší akord skóre nemení.",
    "harmony-flat": "Béčka",
    "harmony-sharp": "Krížiky",
    "harmony-mean": "Priemer: {score} kvinty",
    "harmony-tie":
      "Hranica kruhu používa −6 namiesto +6 pre tú istú tónovú triedu.",
    "harmony-count":
      "{outside}/{total} tónových tried mimo stupnice · {score}%",
    "harmony-outside": "Tóny mimo: {notes}",
    "harmony-all-in": "Všetky tónové triedy patria do stupnice.",
    "harmony-borrowed":
      "Vypožičané tóny sa označia, nikdy automaticky neopravujú.",
    "harmony-edit":
      "Zmeňte jednu uloženú notu pre iné skóre. Zámky môžu blokovať všetky možnosti.",
    "harmony-major-only": "Tento model vyžaduje durovú stupnicu.",
    "harmony-empty": "V tomto kroku nie sú noty.",
  },
  ja: {
    "harmony-brightness": "明るさ",
    "harmony-gravity": "引力",
    "harmony-chromaticism": "半音階性",
    "harmony-learn": "半音階性について詳しく見る",
    "harmony-chromaticism-guide":
      "半音階性は、和音のうち選んだ音階に含まれない音の割合です。オクターブが違っても同じ音は一度だけ数えます。",
    "harmony-chromaticism-wheel":
      "上から時計回りに、放射線ごとに1ステップずつ読みます。内側の円では音階外の音はなく（0%）、外側の円ではすべての音が音階外です（100%）。",
    "harmony-chromaticism-example":
      "この例では{from}を{to}に替えると、3音のうち1音が音階外になります。",
    "harmony-wheel-order":
      "上から時計回りに、放射線ごとに1ステップずつ読みます。",
    "harmony-brightness-wheel":
      "明るさは内側の円で−6、外側の円で+5となり、五度を単位とします。",
    "harmony-fifths": "五度",
    "harmony-points": "点",
    "harmony-percent": "パーセント",
    "harmony-unavailable":
      "音階を選択してください。明るさと引力は長音階が必要です。空のステップは採点しません。",
    "harmony-color": "調に対する和音の色合いを推定します。",
    "harmony-estimate":
      "各音高クラスは一度だけ寄与します。耳で確かめてください。",
    "harmony-guide":
      "和声は和音と調の関係を表します。引力は{tonic}メジャーへの引きを推定します。点が中心から遠いほど引力が強くなります。",
    "harmony-cues":
      "解決の手がかりとは、和音の緊張がどうほどけるかを示す音です。強調された手がかりは各1点で、オクターブが違っても同じ音は一度だけ数えます。",
    "harmony-cue-title": "解決の手がかり",
    "harmony-bass-cue": "低音が属音",
    "harmony-leading-cue": "導音",
    "harmony-fourth-cue": "第4音",
    "harmony-moves": "矢印は進み方の例です。点数は現在の和音だけで決まります。",
    "harmony-total": "合計：{score}/3",
    "harmony-next": "実際の次のステップ{step}：{chord}",
    "harmony-jump": "ステップ{step}へのジャンプ候補：{chord}",
    "harmony-possible":
      "引力は解決の可能性を測ります。次の和音は得点を変えません。",
    "harmony-flat": "フラット側",
    "harmony-sharp": "シャープ側",
    "harmony-mean": "平均：{score}五度",
    "harmony-tie": "円の境界では同じ音高クラスに+6ではなく−6を使います。",
    "harmony-count": "音階外の音高クラス：{outside}/{total} · {score}%",
    "harmony-outside": "音階外：{notes}",
    "harmony-all-in": "すべての音高クラスが音階に含まれます。",
    "harmony-borrowed": "借用音は表示するだけで、自動修正しません。",
    "harmony-edit":
      "保存された音を1つ変えて得点を調整します。ロックで全候補が無効になる場合があります。",
    "harmony-major-only": "このモデルには長音階が必要です。",
    "harmony-empty": "このステップに音はありません。",
  },
  ko: {
    "harmony-brightness": "밝기",
    "harmony-gravity": "중력",
    "harmony-chromaticism": "반음계성",
    "harmony-learn": "반음계성 자세히 알아보기",
    "harmony-chromaticism-guide":
      "반음계성은 화음에서 선택한 음계 밖에 있는 음의 비율입니다. 같은 음은 옥타브가 달라도 한 번만 셉니다.",
    "harmony-chromaticism-wheel":
      "맨 위에서 시계 방향으로 방사선마다 한 스텝씩 읽습니다. 안쪽 원은 음계 밖의 음이 없고(0%), 바깥쪽 원은 모든 음이 음계 밖에 있습니다(100%).",
    "harmony-chromaticism-example":
      "이 예에서 {from} 대신 {to}을 쓰면 세 음 중 하나가 음계를 벗어납니다.",
    "harmony-wheel-order":
      "맨 위에서 시계 방향으로 방사선마다 한 스텝씩 읽습니다.",
    "harmony-brightness-wheel":
      "밝기는 5도 단위로 안쪽 원의 −6부터 바깥쪽 원의 +5까지입니다.",
    "harmony-fifths": "5도",
    "harmony-points": "점",
    "harmony-percent": "퍼센트",
    "harmony-unavailable":
      "음계를 선택하세요. 밝기와 중력에는 장음계가 필요합니다. 빈 스텝은 점수가 없습니다.",
    "harmony-color": "조성에 대한 화음의 색채를 추정합니다.",
    "harmony-estimate": "각 음고류는 한 번만 반영됩니다. 청음으로 확인하세요.",
    "harmony-guide":
      "화성은 화음과 조성의 관계입니다. 중력은 {tonic} 장조로 향하는 힘을 추정합니다. 점이 중심에서 멀수록 끌림이 강합니다.",
    "harmony-cues":
      "해결 단서는 화음의 긴장이 어떻게 풀릴지 암시하는 음입니다. 강조된 단서마다 1점씩 더하며 같은 음이 여러 옥타브에 있어도 한 번만 셉니다.",
    "harmony-cue-title": "해결 단서",
    "harmony-bass-cue": "베이스의 딸림음",
    "harmony-leading-cue": "이끈음",
    "harmony-fourth-cue": "제4음",
    "harmony-moves":
      "화살표는 가능한 진행을 보여 줍니다. 현재 화음만 점수에 반영됩니다.",
    "harmony-total": "합계: {score}/3",
    "harmony-next": "실제 다음 스텝 {step}: {chord}",
    "harmony-jump": "가능한 점프 대상 {step}: {chord}",
    "harmony-possible":
      "중력은 해결 가능성을 측정하며 다음 화음은 점수를 바꾸지 않습니다.",
    "harmony-flat": "플랫 쪽",
    "harmony-sharp": "샤프 쪽",
    "harmony-mean": "평균: {score} 5도",
    "harmony-tie": "원의 경계에서 같은 음고류에 +6 대신 −6을 사용합니다.",
    "harmony-count": "음계 밖 음고류 {outside}/{total} · {score}%",
    "harmony-outside": "음계 밖 음: {notes}",
    "harmony-all-in": "모든 음고류가 음계에 포함됩니다.",
    "harmony-borrowed": "차용음은 표시하며 자동으로 수정하지 않습니다.",
    "harmony-edit":
      "저장된 음 하나로 점수를 조정합니다. 잠금으로 모든 선택이 막힐 수 있습니다.",
    "harmony-major-only": "이 모델은 장음계가 필요합니다.",
    "harmony-empty": "이 스텝에는 음이 없습니다.",
  },
  "zh-Hans": {
    "harmony-brightness": "明亮度",
    "harmony-gravity": "引力",
    "harmony-chromaticism": "半音性",
    "harmony-learn": "了解半音性",
    "harmony-chromaticism-guide":
      "半音化程度表示和弦中有多大比例的音在所选音阶之外。同一个音出现在不同八度时只计算一次。",
    "harmony-chromaticism-wheel":
      "从顶部开始顺时针读图，每条辐线代表一步。内圈表示没有音在音阶之外（0%），外圈表示所有音都在音阶之外（100%）。",
    "harmony-chromaticism-example":
      "本例将 {from} 换成 {to}，三个音中就有一个在音阶之外。",
    "harmony-wheel-order": "从顶部开始顺时针读图，每条辐线代表一步。",
    "harmony-brightness-wheel": "明亮度以五度为单位，从内圈的 −6 到外圈的 +5。",
    "harmony-fifths": "五度",
    "harmony-points": "分",
    "harmony-percent": "百分比",
    "harmony-unavailable":
      "请选择音阶。明亮度和引力需要大调音阶。空步没有分数。",
    "harmony-color": "估算和弦相对于调性的色彩。",
    "harmony-estimate": "每个音高类只计一次。请通过聆听验证此估算。",
    "harmony-guide":
      "和声描述和弦与调性的关系。引力估算向{tonic}大调的倾向。点离中心越远，引力越强。",
    "harmony-cues":
      "解决线索是提示和弦的紧张感如何缓解的音。每条高亮线索计一分，同一个音出现在多个八度也只计一次。",
    "harmony-cue-title": "解决线索",
    "harmony-bass-cue": "低音为属音",
    "harmony-leading-cue": "导音",
    "harmony-fourth-cue": "第四级音",
    "harmony-moves": "箭头表示可能的走向。分数仅取决于当前和弦。",
    "harmony-total": "总分：{score}/3",
    "harmony-next": "实际下一步{step}：{chord}",
    "harmony-jump": "可能跳转至第{step}步：{chord}",
    "harmony-possible": "引力衡量解决的可能性；后续和弦不改变分数。",
    "harmony-flat": "降号侧",
    "harmony-sharp": "升号侧",
    "harmony-mean": "平均：{score}五度",
    "harmony-tie": "圆的边界对同一音高类使用−6而不是+6。",
    "harmony-count": "音阶外音高类{outside}/{total} · {score}%",
    "harmony-outside": "音阶外音：{notes}",
    "harmony-all-in": "所有音高类均属于音阶。",
    "harmony-borrowed": "借用音只作标记，绝不自动纠正。",
    "harmony-edit": "修改一个存储音符以改变分数。锁定可能阻止所有选项。",
    "harmony-major-only": "此模型需要大调音阶。",
    "harmony-empty": "此步没有音符。",
  },
  fa: {
    "harmony-brightness": "روشنایی",
    "harmony-gravity": "کشش",
    "harmony-chromaticism": "کروماتیسم",
    "harmony-learn": "دربارهٔ کروماتیسم بیشتر بدانید",
    "harmony-chromaticism-guide":
      "کروماتیسم سهم نت‌های آکورد را که خارج از گام انتخابی هستند نشان می‌دهد. هر نت در اکتاوهای مختلف فقط یک بار شمرده می‌شود.",
    "harmony-chromaticism-wheel":
      "از بالا در جهت عقربه‌های ساعت بخوانید. هر شعاع یک گام است. روی حلقهٔ درونی هیچ نتی خارج از گام نیست (۰٪) و روی حلقهٔ بیرونی همهٔ نت‌ها خارج‌اند (۱۰۰٪).",
    "harmony-chromaticism-example":
      "در این مثال {to} جای {from} را می‌گیرد و یکی از سه نت خارج از گام قرار می‌گیرد.",
    "harmony-wheel-order":
      "از بالا در جهت عقربه‌های ساعت بخوانید. هر شعاع یک گام است.",
    "harmony-brightness-wheel":
      "روشنایی بر حسب فاصلهٔ پنجم از ۶− روی حلقهٔ درونی تا ۵+ روی حلقهٔ بیرونی است.",
    "harmony-fifths": "پنجم",
    "harmony-points": "امتیاز",
    "harmony-percent": "درصد",
    "harmony-unavailable":
      "یک گام انتخاب کنید. روشنایی و کشش به ماژور نیاز دارند. گام‌های خالی امتیاز ندارند.",
    "harmony-color": "رنگ آکورد نسبت به گام را تخمین می‌زند.",
    "harmony-estimate":
      "هر ردهٔ زیرایی یک بار شمرده می‌شود. تخمین را با گوش بررسی کنید.",
    "harmony-guide":
      "هارمونی رابطهٔ آکوردها با گام را بیان می‌کند. کشش، گرایش به {tonic} ماژور را تخمین می‌زند. هرچه نقطه از مرکز دورتر باشد، کشش بیشتر است.",
    "harmony-cues":
      "نشانهٔ حل نتی است که راه احتمالی آرام گرفتن آکورد را نشان می‌دهد. هر نشانهٔ برجسته یک امتیاز دارد، حتی اگر نت در چند اکتاو تکرار شود.",
    "harmony-cue-title": "نشانه‌های حل",
    "harmony-bass-cue": "نمایان در باس",
    "harmony-leading-cue": "نت محسوس",
    "harmony-fourth-cue": "درجهٔ چهارم",
    "harmony-moves":
      "پیکان‌ها حرکت‌های ممکن را نشان می‌دهند. فقط آکورد فعلی در امتیاز اثر دارد.",
    "harmony-total": "مجموع: {score}/3",
    "harmony-next": "گام بعدی واقعی {step}: {chord}",
    "harmony-jump": "پرش احتمالی به گام {step}: {chord}",
    "harmony-possible":
      "کشش امکان حل را می‌سنجد؛ آکورد بعدی امتیاز را تغییر نمی‌دهد.",
    "harmony-flat": "بمل‌تر",
    "harmony-sharp": "دیزتر",
    "harmony-mean": "میانگین: {score} پنجم",
    "harmony-tie":
      "مرز دایره برای همان ردهٔ زیرایی از −6 به‌جای +6 استفاده می‌کند.",
    "harmony-count": "{outside}/{total} ردهٔ زیرایی بیرون گام · {score}%",
    "harmony-outside": "نت‌های بیرون: {notes}",
    "harmony-all-in": "همهٔ رده‌های زیرایی در گام هستند.",
    "harmony-borrowed":
      "نت‌های قرضی فقط مشخص می‌شوند و هرگز خودکار اصلاح نمی‌شوند.",
    "harmony-edit":
      "یک نت ذخیره‌شده را برای تغییر امتیاز عوض کنید. قفل‌ها ممکن است همهٔ گزینه‌ها را ببندند.",
    "harmony-major-only": "این مدل به ماژور نیاز دارد.",
    "harmony-empty": "این گام نت ندارد.",
  },
  th: {
    "harmony-brightness": "ความสว่าง",
    "harmony-gravity": "แรงดึงดูด",
    "harmony-chromaticism": "โครมาติก",
    "harmony-learn": "เรียนรู้เพิ่มเติมเกี่ยวกับโครมาติก",
    "harmony-chromaticism-guide":
      "โครมาติกวัดสัดส่วนของโน้ตในคอร์ดที่อยู่นอกสเกลที่เลือก โน้ตเดียวกันในหลายอ็อกเทฟจะนับเพียงครั้งเดียว",
    "harmony-chromaticism-wheel":
      "อ่านตามเข็มนาฬิกาจากด้านบน แต่ละรัศมีแทนหนึ่งสเต็ป วงในหมายถึงไม่มีโน้ตนอกสเกล (0%) ส่วนวงนอกหมายถึงทุกโน้ตอยู่นอกสเกล (100%)",
    "harmony-chromaticism-example":
      "ตัวอย่างนี้ใช้ {to} แทน {from} ทำให้หนึ่งในสามโน้ตอยู่นอกสเกล",
    "harmony-wheel-order": "อ่านตามเข็มนาฬิกาจากด้านบน แต่ละรัศมีแทนหนึ่งสเต็ป",
    "harmony-brightness-wheel": "ความสว่างวัดเป็นคู่ห้า จาก −6 ที่วงในถึง +5 ที่วงนอก",
    "harmony-fifths": "คู่ห้า",
    "harmony-points": "คะแนน",
    "harmony-percent": "เปอร์เซ็นต์",
    "harmony-unavailable":
      "เลือกบันไดเสียง ความสว่างและแรงดึงดูดต้องใช้เมเจอร์ สเต็ปว่างไม่มีคะแนน",
    "harmony-color": "ประมาณสีสันของคอร์ดเทียบกับคีย์",
    "harmony-estimate": "แต่ละกลุ่มระดับเสียงนับครั้งเดียว โปรดฟังเพื่อตรวจสอบค่าประมาณ",
    "harmony-guide":
      "ฮาร์โมนีอธิบายความสัมพันธ์ของคอร์ดกับคีย์ แรงดึงดูดประมาณแรงเข้าหา {tonic} เมเจอร์ จุดยิ่งห่างจากศูนย์กลาง แรงดึงดูดยิ่งมากขึ้น",
    "harmony-cues":
      "สัญญาณการคลี่คลายคือโน้ตที่บอกว่าความตึงของคอร์ดอาจคลายลงอย่างไร แต่ละสัญญาณที่เน้นไว้ได้หนึ่งคะแนน แม้โน้ตจะซ้ำกันหลายอ็อกเทฟ",
    "harmony-cue-title": "สัญญาณการคลี่คลาย",
    "harmony-bass-cue": "โดมิแนนต์ที่เบส",
    "harmony-leading-cue": "โน้ตนำ",
    "harmony-fourth-cue": "ขั้นที่สี่",
    "harmony-moves": "ลูกศรแสดงแนวทางที่เป็นไปได้ คะแนนมาจากคอร์ดปัจจุบันเท่านั้น",
    "harmony-total": "รวม: {score}/3",
    "harmony-next": "สเต็ปถัดไปจริง {step}: {chord}",
    "harmony-jump": "อาจข้ามไปสเต็ป {step}: {chord}",
    "harmony-possible": "แรงดึงดูดวัดโอกาสคลี่คลาย คอร์ดถัดไปไม่เปลี่ยนคะแนน",
    "harmony-flat": "ทางแฟลต",
    "harmony-sharp": "ทางชาร์ป",
    "harmony-mean": "เฉลี่ย: {score} คู่ห้า",
    "harmony-tie": "ขอบวงกลมใช้ −6 แทน +6 สำหรับกลุ่มระดับเสียงเดียวกัน",
    "harmony-count": "กลุ่มระดับเสียงนอกบันไดเสียง {outside}/{total} · {score}%",
    "harmony-outside": "เสียงนอกบันไดเสียง: {notes}",
    "harmony-all-in": "ทุกกลุ่มระดับเสียงอยู่ในบันไดเสียง",
    "harmony-borrowed": "ระบุเสียงยืมเท่านั้น ไม่แก้ไขอัตโนมัติ",
    "harmony-edit": "เปลี่ยนโน้ตหนึ่งตัวเพื่อปรับคะแนน การล็อกอาจปิดทุกตัวเลือก",
    "harmony-major-only": "แบบจำลองนี้ต้องใช้เมเจอร์",
    "harmony-empty": "สเต็ปนี้ไม่มีโน้ต",
  },
} satisfies Record<Language, Record<string, string>>
