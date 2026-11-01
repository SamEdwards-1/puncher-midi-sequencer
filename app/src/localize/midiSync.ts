// Sync terminology has an English fallback while guide translations catch up.
const en = {
  "sequencer-clock-counter": "Position in bars, beats and sixteenths (4/4)",
  "sequencer-clock-counter-value":
    "Bar {measure}, beat {beat}, sixteenth {sixteenth} (4/4)",
  "sequencer-sync-send-transport": "Send Start / Stop / Continue",
  "sequencer-sync-send-position": "Send song position on start and resume",
  "sequencer-sync-follow-transport": "Follow MIDI transport",
  "sequencer-sync-input": "Sync input",
  "sequencer-sync-auto": "First active enabled input",
  "sequencer-sync-shared": "Use note outputs for sync",
  "sequencer-sync-outputs": "Sync outputs",
  "sequencer-sync-offset": "Sync offset (ms)",
  "sequencer-sync-hint":
    "With tempo and transport enabled, playback follows clock phase. Start resets; Stop holds position; Continue resumes. Song position locates while stopped. After clock loss, send Start or Continue again.",
  "sequencer-sync-send-hint":
    "Clock and transport can be sent separately. Clock sending is suspended while following tempo; transport sending is suspended while following transport, preventing feedback.",
  "sequencer-sync-offset-hint":
    "Adjust external sync by −100 to +100 ms. Negative plays earlier; positive plays later. Output buffering still applies.",
  "sequencer-sync-off": "Internal clock",
  "sequencer-sync-waiting": "Waiting for MIDI clock",
  "sequencer-sync-receiving": "Receiving MIDI clock",
  "sequencer-sync-locked": "MIDI clock locked",
  "sequencer-sync-lost": "MIDI clock lost — send Start or Continue to resume",
}

const translations: Record<string, Partial<Record<keyof typeof en, string>>> = {
  fr: {
    "sequencer-sync-send-transport": "Envoyer Start / Stop / Continue",
    "sequencer-sync-follow-transport": "Suivre le transport MIDI",
    "sequencer-sync-input": "Entrée de synchronisation",
    "sequencer-sync-auto": "Première entrée activée et active",
    "sequencer-sync-shared":
      "Utiliser les sorties de notes pour la synchronisation",
    "sequencer-sync-outputs": "Sorties de synchronisation",
    "sequencer-sync-offset": "Décalage de synchronisation (ms)",
    "sequencer-sync-off": "Horloge interne",
    "sequencer-sync-waiting": "En attente de l’horloge MIDI",
    "sequencer-sync-receiving": "Réception de l’horloge MIDI",
    "sequencer-sync-locked": "Horloge MIDI synchronisée",
    "sequencer-sync-lost":
      "Horloge MIDI perdue — envoyer Start ou Continue pour reprendre",
  },
  sk: {
    "sequencer-sync-follow-transport": "Sledovať MIDI transport",
    "sequencer-sync-input": "Synchronizačný vstup",
    "sequencer-sync-outputs": "Synchronizačné výstupy",
    "sequencer-sync-offset": "Posun synchronizácie (ms)",
    "sequencer-sync-off": "Interné hodiny",
    "sequencer-sync-waiting": "Čaká sa na MIDI hodiny",
    "sequencer-sync-locked": "MIDI hodiny synchronizované",
  },
  ja: {
    "sequencer-sync-follow-transport": "MIDI トランスポートに従う",
    "sequencer-sync-input": "同期入力",
    "sequencer-sync-outputs": "同期出力",
    "sequencer-sync-offset": "同期オフセット（ms）",
    "sequencer-sync-off": "内部クロック",
    "sequencer-sync-waiting": "MIDI クロック待機中",
    "sequencer-sync-locked": "MIDI クロック同期中",
  },
  ko: {
    "sequencer-sync-follow-transport": "MIDI 트랜스포트 따르기",
    "sequencer-sync-input": "동기화 입력",
    "sequencer-sync-outputs": "동기화 출력",
    "sequencer-sync-offset": "동기화 오프셋 (ms)",
    "sequencer-sync-off": "내부 클럭",
    "sequencer-sync-waiting": "MIDI 클럭 대기 중",
    "sequencer-sync-locked": "MIDI 클럭 동기화됨",
  },
  "zh-Hans": {
    "sequencer-sync-follow-transport": "跟随 MIDI 传输控制",
    "sequencer-sync-input": "同步输入",
    "sequencer-sync-outputs": "同步输出",
    "sequencer-sync-offset": "同步偏移（毫秒）",
    "sequencer-sync-off": "内部时钟",
    "sequencer-sync-waiting": "等待 MIDI 时钟",
    "sequencer-sync-locked": "MIDI 时钟已同步",
  },
  th: {
    "sequencer-sync-follow-transport": "ตามการควบคุมการเล่น MIDI",
    "sequencer-sync-input": "อินพุตซิงค์",
    "sequencer-sync-outputs": "เอาต์พุตซิงค์",
    "sequencer-sync-offset": "ออฟเซ็ตซิงค์ (ms)",
    "sequencer-sync-off": "คล็อกภายใน",
  },
  fa: {
    "sequencer-sync-follow-transport": "پیروی از کنترل پخش MIDI",
    "sequencer-sync-input": "ورودی همگام‌سازی",
    "sequencer-sync-outputs": "خروجی‌های همگام‌سازی",
    "sequencer-sync-offset": "جابجایی همگام‌سازی (میلی‌ثانیه)",
    "sequencer-sync-off": "کلاک داخلی",
  },
}

export const midiSyncMessages = (language: string): typeof en => ({
  ...en,
  ...translations[language],
})
