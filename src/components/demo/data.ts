// ============================================================================
// QuizSchool full-system demo — mock data + declarative scene timeline.
// 100% client-side: this module (and everything that imports it) must NEVER
// issue a network call, touch the API, sessions or the database.
// ============================================================================

import type { Lang } from "@/lib/types"

export type Bi = { en: string; ne: string }

// ---------------------------------------------------------------- event

export const EVENT = {
  code: "BIC-2026",
  name: "Barna Inter-School Championship 2026",
  nameNp: "बार्ना अन्तर-विद्यालय च्याम्पियनसिप २०२६",
}

// ---------------------------------------------------------------- schools

export interface DemoSchool {
  code: string
  name: string
  nameNp: string
  accessCode: string
  color: { main: string; soft: string }
}

/** Six accessible-on-dark accent colors, cycled per card (mirrors /access-codes). */
const CODE_COLORS = [
  { main: "#7db99a", soft: "rgba(125, 185, 154, 0.12)" }, // leaf
  { main: "#d9a94e", soft: "rgba(217, 169, 78, 0.12)" }, // gold
  { main: "#d9827c", soft: "rgba(217, 130, 124, 0.12)" }, // terracotta
  { main: "#a8b98c", soft: "rgba(168, 185, 140, 0.12)" }, // sage
  { main: "#e8dfc8", soft: "rgba(232, 223, 200, 0.12)" }, // cream
  { main: "#cf9ba4", soft: "rgba(207, 155, 164, 0.12)" }, // dusty rose
]

export const SCHOOLS: DemoSchool[] = [
  { code: "GYAN", name: "Gyanodaya Secondary School", nameNp: "ज्ञानोदय माध्यमिक विद्यालय", accessCode: "QZP74126", color: CODE_COLORS[0] },
  { code: "EVER", name: "Everest English Boarding School", nameNp: "एभरेस्ट इन्लिश बोर्डिङ स्कुल", accessCode: "MKT85307", color: CODE_COLORS[1] },
  { code: "ANNA", name: "Annapurna Higher Secondary", nameNp: "अन्नपूर्ण हायर सेकेन्डरी", accessCode: "RSW31849", color: CODE_COLORS[2] },
  { code: "LUMB", name: "Lumbini Model Academy", nameNp: "लुम्बिनी मोडेल एकेडेमी", accessCode: "HGD96215", color: CODE_COLORS[3] },
  { code: "DHAU", name: "Dhaulagiri Public School", nameNp: "धौलागिरि पब्लिक स्कुल", accessCode: "TPL57038", color: CODE_COLORS[4] },
  { code: "SAGA", name: "Sagarmatha English School", nameNp: "सगरमाथा इन्लिश स्कुल", accessCode: "NVQ72640", color: CODE_COLORS[5] },
  { code: "KANC", name: "Kanchenjunga Boarding School", nameNp: "कञ्चनजङ्घा बोर्डिङ स्कुल", accessCode: "WXF18352", color: CODE_COLORS[0] },
  { code: "PHEW", name: "Phewa Lakeside School", nameNp: "फेवा लेकसाइड स्कुल", accessCode: "CJL60974", color: CODE_COLORS[1] },
]

/** The desk the participant pane belongs to for the whole simulation. */
export const MY_SCHOOL = SCHOOLS[0]

// ---------------------------------------------------------------- questions

export interface DemoOption {
  id: string
  text: string
  textNp: string
  correct?: boolean
}

export interface DemoQuestion {
  id: string
  prompt: string
  promptNp: string
  category: string
  points: number
  answer: string
  answerNp: string
  explanation: string
  options: DemoOption[] // rapid-fire MCQs, stored pre-shuffled per question
}

/** Normal Quiz Q1 — answered correctly by Gyanodaya. */
export const Q_GORGE: DemoQuestion = {
  id: "q1",
  prompt: "Which is the deepest gorge in Nepal — and in the world?",
  promptNp: "नेपालको — र संसारको — सबैभन्दा गहिरो खोंच कुन हो?",
  category: "Geography",
  points: 10,
  answer: "Kali Gandaki Gorge",
  answerNp: "कालीगण्डकी खोंच",
  explanation: "The Kali Gandaki slices between Dhaulagiri and Annapurna, over 6,000 m deep.",
  options: [],
}

/** Normal Quiz Q2 — Everest wrong, passed to Annapurna, timeout, revealed. */
export const Q_RARA: DemoQuestion = {
  id: "q2",
  prompt: "Rara, the largest lake of Nepal, lies in which district?",
  promptNp: "नेपालको सबैभन्दा ठूलो ताल रारा कुन जिल्लामा पर्छ?",
  category: "Geography",
  points: 10,
  answer: "Mugu",
  answerNp: "मुगु",
  explanation: "Rara sits at 2,990 m inside Rara National Park, Mugu district, Karnali Province.",
  options: [],
}

/** Rapid Fire set — 3 of the 10 shown up close, options pre-shuffled. */
export const RF_ZONES: DemoQuestion = {
  id: "rf1",
  prompt: "How many zones did Nepal have before provinces were introduced?",
  promptNp: "प्रदेश प्रणाली अघि नेपालमा कति अञ्चल थिए?",
  category: "History",
  points: 12,
  answer: "14",
  answerNp: "१४",
  explanation: "The 14-zone, 75-district structure served from 1972 until 2015.",
  options: [
    { id: "a", text: "5", textNp: "५" },
    { id: "b", text: "14", textNp: "१४", correct: true },
    { id: "c", text: "75", textNp: "७५" },
    { id: "d", text: "7", textNp: "७" },
  ],
}

export const RF_FLOWER: DemoQuestion = {
  id: "rf2",
  prompt: "Which flower is the national flower of Nepal?",
  promptNp: "नेपालको राष्ट्रिय फूल कुन हो?",
  category: "General",
  points: 12,
  answer: "Rhododendron",
  answerNp: "लालीगुराँस",
  explanation: "Lali Gurans (rhododendron) blooms across the mid-hills every spring.",
  options: [
    { id: "a", text: "Lotus", textNp: "लोटस" },
    { id: "b", text: "Rhododendron", textNp: "लालीगुराँस", correct: true },
    { id: "c", text: "Sunflower", textNp: "सूर्यमुखी" },
    { id: "d", text: "Marigold", textNp: "सयपत्री" },
  ],
}

export const RF_DEVGHAT: DemoQuestion = {
  id: "rf3",
  prompt: "At Devghat, the Kali Gandaki joins which river?",
  promptNp: "देवघाटमा कालीगण्डकी कुन नदीमा मिसिन्छ?",
  category: "Rivers",
  points: 12,
  answer: "Trishuli",
  answerNp: "त्रिशूली",
  explanation: "The Trishuli meets the Kali Gandaki at Devghat, near Chitwan.",
  options: [
    { id: "a", text: "Seti", textNp: "सेती" },
    { id: "b", text: "Marsyangdi", textNp: "मर्स्याङ्दी" },
    { id: "c", text: "Trishuli", textNp: "त्रिशूली", correct: true },
    { id: "d", text: "Bagmati", textNp: "बागमती" },
  ],
}

// ---------------------------------------------------------------- standings

/** Scoreboard right after Q1 (only Gyanodaya has scored). */
export const SCORE_AFTER_Q1: Record<string, number> = {
  GYAN: 10, EVER: 0, ANNA: 0, LUMB: 0, DHAU: 0, SAGA: 0, KANC: 0, PHEW: 0,
}

export interface Standing { code: string; name: string; total: number }

/** Final released standings (Normal 10 + Rapid Fire 24 for the winner). */
export const FINAL_STANDINGS: Standing[] = [
  { code: "GYAN", name: "Gyanodaya Secondary School", total: 34 },
  { code: "ANNA", name: "Annapurna Higher Secondary", total: 24 },
  { code: "EVER", name: "Everest English Boarding School", total: 21 },
  { code: "SAGA", name: "Sagarmatha English School", total: 16 },
  { code: "LUMB", name: "Lumbini Model Academy", total: 13 },
  { code: "DHAU", name: "Dhaulagiri Public School", total: 9 },
  { code: "KANC", name: "Kanchenjunga Boarding School", total: 5 },
  { code: "PHEW", name: "Phewa Lakeside School", total: 4 },
]

/** Gyanodaya's own Rapid Fire tally (2 correct, 1 passed). */
export const MY_TALLY = { correct: 2, wrong: 0, passed: 1, left: 0, rapidPoints: 24, eventScore: 34 }

// ---------------------------------------------------------------- scenes

export interface DemoScene {
  /** 1-based scene number, shown in the scrubber and captions. */
  n: number
  id: string
  label: Bi
  durationMs: number
  captions: { public: Bi; participant: Bi; host: Bi }
}

const RAW_SCENES: Omit<DemoScene, "n">[] = [
  {
    id: "welcome",
    label: { en: "Welcome & join", ne: "स्वागत र सामेल" },
    durationMs: 8000,
    captions: {
      public: { en: "the welcome board fills up as schools join.", ne: "विद्यालयहरू सामेल हुँदै जाँदा स्वागत बोर्ड भरिन्छ।" },
      participant: { en: "Gyanodaya types its access code and joins the event.", ne: "ज्ञानोदयले पहुँच कोड टाइप गरी कार्यक्रममा सामेल हुन्छ।" },
      host: { en: "the launch checklist ticks green: banks, rules, approvals, codes.", ne: "सुरु सूची हरियो भइरहेको छ: बैंक, नियम, स्वीकृति, कोड।" },
    },
  },
  {
    id: "codes",
    label: { en: "Access codes billboard", ne: "पहुँच कोड बिलबोर्ड" },
    durationMs: 7000,
    captions: {
      public: { en: "the codes billboard — cards flip to Joined as they are redeemed.", ne: "कोड बिलबोर्ड — बुझिएका कार्ड ‘सामेल’ मा फर्किन्छन्।" },
      participant: { en: "sitting in the lobby, waiting for the host.", ne: "लबीमा बसेर सञ्चालकको प्रतीक्षा।" },
      host: { en: "eight single-use codes issued; redemptions stream in.", ne: "आठ एक-पटक प्रयोग हुने कोड जारी; बुझाउने क्रम चलिरहेको।" },
    },
  },
  {
    id: "ready",
    label: { en: "All ready", ne: "सबै तयार" },
    durationMs: 6000,
    captions: {
      public: { en: "school chips flip to Ready one by one.", ne: "विद्यालय चिपहरू एक-एक गरी ‘तयार’ मा फर्किन्छन्।" },
      participant: { en: "Gyanodaya presses “We are ready”.", ne: "ज्ञानोदयले ‘हामी तयार छौं’ थिच्छ।" },
      host: { en: "8/8 schools ready — the launch gate unlocks.", ne: "८/८ विद्यालय तयार — सुरु गेट खुल्छ।" },
    },
  },
  {
    id: "launch",
    label: { en: "Launch", ne: "सुरु" },
    durationMs: 8000,
    captions: {
      public: { en: "a synchronized gold pulse — the event goes live.", ne: "सबैतिर सुनौलो झल्का — कार्यक्रम प्रत्यक्ष भयो।" },
      participant: { en: "the desk wakes up: questions will appear here.", ne: "डेस्क जाग्छ: प्रश्नहरू यहीँ देखिन्छन्।" },
      host: { en: "Launch pressed; the host picks the Normal Quiz.", ne: "Launch थिचियो; सञ्चालकले सामान्य क्विज छान्यो।" },
    },
  },
  {
    id: "q1-live",
    label: { en: "Q1 live", ne: "प्रश्न १" },
    durationMs: 8000,
    captions: {
      public: { en: "Question 1 takes the stage with its countdown ring.", ne: "प्रश्न १ उल्टो गणनाको घेरासहित मञ्चमा आउँछ।" },
      participant: { en: "YOUR TURN — answer verbally; the host is listening.", ne: "तपाईंको पालो — आवाजमा उत्तर दिनुहोस्; सञ्चालकले सुनिरहेका छन्।" },
      host: { en: "the cockpit shows the question and the private answer.", ne: "ककपिटमा प्रश्न र निजी उत्तर देखिन्छ।" },
    },
  },
  {
    id: "q1-correct",
    label: { en: "Q1 correct", ne: "प्रश्न १ सही" },
    durationMs: 6000,
    captions: {
      public: { en: "Correct — GYAN takes 10 points.", ne: "सही — GYAN ले १० अङ्क लियो।" },
      participant: { en: "a leaf-green receipt: +10 points.", ne: "हरियो रसिद: +१० अङ्क।" },
      host: { en: "one tap on Correct and every scoreboard updates.", ne: "‘सही’ थिच्नेबित्तिकै सबै स्कोरबोर्ड अपडेट हुन्छन्।" },
    },
  },
  {
    id: "q2-wrong",
    label: { en: "Q2 wrong", ne: "प्रश्न २ गलत" },
    durationMs: 7000,
    captions: {
      public: { en: "Everest answers wrong — red flash, pass pending.", ne: "एभरेस्टको उत्तर गलत — रातो झल्का, पास बाँकी।" },
      participant: { en: "watching another school's question from the desk.", ne: "अर्को विद्यालयको प्रश्न डेस्कबाट हेरिँदै।" },
      host: { en: "Wrong pressed — who receives the pass?", ne: "‘गलत’ थिचियो — पास कसलाई जान्छ?" },
    },
  },
  {
    id: "q2-pass",
    label: { en: "Pass to Annapurna", ne: "अन्नपूर्णलाई पास" },
    durationMs: 7000,
    captions: {
      public: { en: "the question passes to Annapurna at half points.", ne: "प्रश्न अर्ध-अङ्कमा अन्नपूर्णतर्फ जान्छ।" },
      participant: { en: "ANNA is answering now — Pass #1.", ne: "अब ANNA उत्तर दिँदै — पास #१।" },
      host: { en: "the pass is routed to ANNA; the clock keeps running.", ne: "पास ANNA लाई; घडी चलिरहन्छ।" },
    },
  },
  {
    id: "q2-timeout",
    label: { en: "Timeout", ne: "समय सकियो" },
    durationMs: 6000,
    captions: {
      public: { en: "time over — the ring hits zero.", ne: "समय सकियो — घेरा शून्यमा पुग्यो।" },
      participant: { en: "the question closes without a correct answer.", ne: "सही उत्तर बिना प्रश्न बन्द भयो।" },
      host: { en: "timeout auto-passes; Reveal is one tap away.", ne: "समय सकिएपछि स्वतः पास; प्रकाशन एक थिचाइमा।" },
    },
  },
  {
    id: "q2-reveal",
    label: { en: "Reveal", ne: "प्रकाशन" },
    durationMs: 7000,
    captions: {
      public: { en: "answer revealed — Mugu, in gold.", ne: "उत्तर प्रकाशित — मुगु, सुनौलोमा।" },
      participant: { en: "everyone reads the revealed answer together.", ne: "सबैले प्रकाशित उत्तर सँगै पढ्छन्।" },
      host: { en: "Reveal pressed — the public display takes over.", ne: "प्रकाशन थिचियो — सार्वजनिक स्क्रिनले देखाउँछ।" },
    },
  },
  {
    id: "rapid-start",
    label: { en: "Rapid Fire start", ne: "छिटो प्रश्न सुरु" },
    durationMs: 6000,
    captions: {
      public: { en: "Rapid Fire begins — one shared clock, the set bar runs.", ne: "छिटो प्रश्न सुरु — एउटै साझा घडी, सेट-पट्टी चल्छ।" },
      participant: { en: "the desk switches to select-and-confirm.", ne: "डेस्क छनोट-र-पुष्टि मोडमा सर्छ।" },
      host: { en: "Rapid Fire running — the answered count climbs.", ne: "छिटो प्रश्न चलिरहेको — उत्तर सङ्ख्या बढिरहेको।" },
    },
  },
  {
    id: "rapid-q1",
    label: { en: "RF question 1", ne: "छिटो प्रश्न १" },
    durationMs: 7000,
    captions: {
      public: { en: "the shared set bar keeps climbing — no answers leak.", ne: "साझा सेट-पट्टी बढिरहन्छ — उत्तर चुहाउँदैन।" },
      participant: { en: "select, confirm — 14 zones, recorded.", ne: "छनोट, पुष्टि — १४ अञ्चल, अभिलिखित।" },
      host: { en: "3/8 answered; each school in its own order.", ne: "३/८ ले उत्तर दिए; हरेक आफ्नै क्रममा।" },
    },
  },
  {
    id: "rapid-q2",
    label: { en: "RF question 2", ne: "छिटो प्रश्न २" },
    durationMs: 7000,
    captions: {
      public: { en: "the round rushes on; the hall stays quiet.", ne: "चरण तीव्र गतिमा; हल शान्त नै रहन्छ।" },
      participant: { en: "not sure — pass this one.", ne: "पक्का छैन — यो पास।" },
      host: { en: "5/8 answered with time still on the clock.", ne: "५/८ ले उत्तर दिए, समय बाँकी नै छ।" },
    },
  },
  {
    id: "rapid-q3",
    label: { en: "RF question 3", ne: "छिटो प्रश्न ३" },
    durationMs: 7000,
    captions: {
      public: { en: "six of eight schools are through.", ne: "आठ मध्ये छ विद्यालय सके।" },
      participant: { en: "Trishuli — confirmed just in time.", ne: "त्रिशूली — समयमै पुष्टि।" },
      host: { en: "6/8 answered; GYAN has finished its set.", ne: "६/८ उत्तर; GYAN ले आफ्नो सेट सक्यो।" },
    },
  },
  {
    id: "finish",
    label: { en: "Finish & tally", ne: "अन्तिम र लेखा" },
    durationMs: 6000,
    captions: {
      public: { en: "event finished — results are being tallied.", ne: "कार्यक्रम समाप्त — नतिजा गणना हुँदै।" },
      participant: { en: "personal tally: correct, wrong, passed, left.", ne: "व्यक्तिगत लेखा: सही, गलत, पास, छाडिएको।" },
      host: { en: "End pressed — finalize next, then release.", ne: "‘समाप्त’ थिचियो — अब अन्तिम रूप, त्यसपछि प्रकाशन।" },
    },
  },
  {
    id: "results",
    label: { en: "Results", ne: "नतिजा" },
    durationMs: 10000,
    captions: {
      public: { en: "the podium rises — champions crowned.", ne: "पोडियम उठ्छ — विजेता घोषित।" },
      participant: { en: "Gyanodaya takes the crown with 34.", ne: "ज्ञानोदय ३४ अङ्कले विजेता।" },
      host: { en: "Reveal results — released to every screen.", ne: "नतिजा प्रकाशन — सबै स्क्रिनमा।" },
    },
  },
  {
    id: "endcard",
    label: { en: "End card", ne: "अन्त्य कार्ड" },
    durationMs: 6000,
    captions: {
      public: { en: "QuizSchool — Built by Barna. One hall. Every school. One control centre.", ne: "क्विजस्कुल — बार्नाको निर्माण। एउटै हल। हरेक विद्यालय। एउटै नियन्त्रण केन्द्र।" },
      participant: { en: "the demo loops back to the welcome board.", ne: "डेमो स्वागत बोर्डमा फर्किन्छ।" },
      host: { en: "the whole event ran from one control centre.", ne: "पूरै कार्यक्रम एउटै नियन्त्रण केन्द्रबाट चल्यो।" },
    },
  },
]

/** The timeline, with 1-based scene numbers attached. */
export const SCENES: DemoScene[] = RAW_SCENES.map((s, i) => ({ ...s, n: i + 1 }))

export const TOTAL_MS = SCENES.reduce((acc, s) => acc + s.durationMs, 0)

/** Cumulative start offset (ms) of each scene — bisect target for the clock. */
export const SCENE_STARTS: number[] = SCENES.reduce<number[]>((acc, s, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1] + SCENES[i - 1].durationMs)
  return acc
}, [])

/** Locate a scene by absolute elapsed time (bisect on the cumulative starts). */
export function locate(elapsed: number): { sceneIndex: number; sceneMs: number } {
  const t = ((elapsed % TOTAL_MS) + TOTAL_MS) % TOTAL_MS
  let lo = 0
  let hi = SCENES.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (SCENE_STARTS[mid] <= t) lo = mid
    else hi = mid - 1
  }
  return { sceneIndex: lo, sceneMs: t - SCENE_STARTS[lo] }
}

// ---------------------------------------------------------------- small math helpers

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Map scene progress p into the sub-window [a, b] → 0..1 (clamped). */
export const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a))

/** Count of n items revealed by progress p (all visible from p = n/(n+2)). */
export const steps = (p: number, n: number) => Math.min(n, Math.floor(p * (n + 2)))

/** Deterministic pseudo-random in [0,1) — same output every run (scrub-safe). */
export function seeded(i: number, salt = 1): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** m:ss clock text from seconds. */
export function fmtClock(totalSec: number): string {
  const s = Math.max(0, totalSec)
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
}

// ---------------------------------------------------------------- shared pane props

export interface PaneProps {
  sceneId: string
  sceneN: number
  /** 0..1 progress within the current scene (pinned to 1 under reduced motion). */
  p: number
  /** Whole-simulation elapsed ms — drives the event clock. */
  elapsed: number
  lang: Lang
}
