// Batch 08 demo-data seeder: fills public/management lists with realistic
// volume so list styling can be judged with real content density.
//  - 50 [demo] news items across all four categories (idempotent: previous
//    [demo] items are removed first)
//  - expands the NEP-2026-A question bank past 50 so bank pagination and
//    category chips have data to show (targets ~52 total)
// Run: bun run scripts/seed-demo-data.ts
import { PrismaClient } from "@prisma/client"

const db = new PrismaClient()

type NewsSeed = [title: string, titleNp: string, body: string, category: string, pinned: boolean]

const NEWS: NewsSeed[] = [
  ["Welcome to the Kathmandu Valley Inter-School Quiz 2026", "काठमाडौं उपत्यका अन्तर-विद्यालय क्विज २०२६मा स्वागत", "Teams from 12 schools compete across five rounds. Scores go live after each round.", "general", true],
  ["Quiz rules briefing at 10:00", "क्विज नियम परिचय १०:०० बजे", "All participating schools must send one representative to the stage for the rules briefing.", "schedule", false],
  ["Round 1 scores released", "पहिलो चरणको नतिजा प्रकाशित", "Normal Quiz round one standings are now public on the results page.", "results", false],
  ["Fire exit briefing", "आगो निस्कासन मार्ग जानकारी", "Emergency exits are on both sides of the hall. Keep aisles clear at all times.", "urgent", true],
  ["Lunch break 12:30–13:15", "लन्च ब्रेक १२:३०–१:१५", "Packed lunches for participants at the east gate; mentors at the hospitality desk.", "schedule", false],
  ["Photography allowed from aisle 3", "फोटो खिच्न पाइने क्षेत्र", "Media may photograph from aisle 3 only. No flashes during active questions.", "general", false],
  ["Round 2 draw announced", "दोस्रो चरण तारनिर्धारण घोषणा", "The round two order of play has been posted on the notice board and here.", "schedule", false],
  ["Water stations open", "पानी स्टेसन खुला", "Water is available at the back of the hall and in the corridor.", "general", false],
  ["Tech check for school laptops", "विद्यालय ल्यापटप प्राविधिक जाँच", "Each school must complete a device check before their first round.", "schedule", true],
  ["Quick Fire starts at 14:00 sharp", "छिटो प्रश्न २:०० बजे सुरु", "Quick Fire is simultaneous on all school laptops. Be seated by 13:50.", "schedule", false],
  ["Tie-break procedure", "बराबरी अवस्था नियम", "Ties are settled by a separate host-run tie-breaker after the final round.", "general", false],
  ["Round 2 scores released", "दोस्रो चरण नतिजा", "Standings after round two are live. Corrections window closes in 30 minutes.", "results", false],
  ["Lost and found at reception", "हराएका सामान रिसेप्सनमा", "One school jacket and two calculators are at the reception desk.", "general", false],
  ["Silence during reading window", "प्रश्न पढ्ने समयमा शान्ति", "The hall must stay silent while a question is being read and answered.", "urgent", false],
  ["Judge desk relocation", "निर्णायक डेस्क सारियो", "The judge desk has moved two seats left of the projector for better sight lines.", "general", false],
  ["Round 3 category preview", "तेस्रो चरण विषय पूर्वावलोकन", "Round three uses the Science and Nepal Heritage categories.", "schedule", false],
  ["Special thanks to volunteers", "स्वयंसेवकहरूलाई धन्यवाद", "Our 14 volunteers from grade 11 made today possible. Say hi when you see them!", "general", false],
  ["Final results at 16:30", "अन्तिम नतिजा ४:३० बजे", "The closing ceremony begins at 16:30 with the trophy presentation.", "schedule", false],
  ["Practice question pack published", "अभ्यास प्रश्न सेट प्रकाशित", "Schools can try the practice pack from their laptops until 09:30.", "general", false],
  ["Do not restart devices mid-round", "चरण बीचमा डिभाइस रिस्टार्ट नगर्नुहोस्", "Restarting a school laptop mid-turn requires a host re-pairing. Avoid it.", "urgent", false],
  ["Media wall photos ready", "मिडिया वाल फोटो तयार", "Team photos from the media wall are available at reception after each round.", "general", false],
  ["Round 3 scores released", "तेस्रो चरण नतिजा", "Science round shook up the table — see the new standings.", "results", false],
  ["Nepal Heritage round scoring note", "नेपाल धरोहर चरण स्कोरिङ", "The Nepal Heritage round uses the half-award pass rule. Briefing at the desk.", "general", false],
  ["Bus departure updates", "बस तारसार्वजनिक", "Returning buses depart from gate 2 at 17:00 and 17:30.", "schedule", false],
  ["Halftime quiz for the audience", "दर्शकका लागि छोटो क्विज", "During the break, three audience questions with prize hampers!", "general", false],
  ["Certificate distribution", "प्रमाणपत्र वितरण", "All participant certificates are handed to mentors at the closing ceremony.", "schedule", false],
  ["Round 4: Quick Fire briefing", "चौथो चरण छिटो प्रश्न परिचय", "20 questions, 120 seconds, every laptop at once. Points per correct: 5.", "schedule", false],
  ["Water bottle refill policy", "पानी बोतल रिफिल नियम", "Refills only between rounds — never while a question is live.", "urgent", false],
  ["Round 4 live on projector", "चौथो चरण प्रोजेक्टरमा", "Quick Fire progress bars are live on the big screen now.", "results", false],
  ["Coach corner opens", "कोच कोर्नर खुल्यो", "Mentors can meet the quizmaster at the coach corner during breaks.", "general", false],
  ["First-aid room open", "प्राथमिक उपचार कक्ष खुला", "First aid is in room 104 next to the library corridor.", "urgent", false],
  ["Final standings published", "अन्तिम तालिका प्रकाशित", "Congratulations to all schools — the released final table is on the results page.", "results", true],
  ["Trophy photos at 17:00", "ट्रफी फोटो ५:०० बजे", "Winning team photo session at the media wall right after the ceremony.", "schedule", false],
  ["Feedback form for schools", "विद्यालयका लागि सुझाव फारम", "Mentors: scan the QR at reception to share feedback about today's event.", "general", false],
  ["Devices return desk", "डिभाइस फिर्ता डेस्क", "All school laptops must be checked back in at the return desk before leaving.", "schedule", false],
  ["Live audience count", "लाइभ दर्शक संख्या", "The hall is at 82% capacity — seating is first come, first served.", "general", false],
  ["Nepal round announcement", "नेपाल चरण घोषणा", "Round five celebrates Nepal: geography, culture and Constitution basics.", "schedule", false],
  ["Quiet zone reminder", "शान्त क्षेत्र सम्झना", "The corridor outside the hall is a quiet zone during active rounds.", "general", false],
  ["Round 5 scores released", "पाँचौं चरण नतिजा", "The Nepal round table is live — one question decided first place!", "results", false],
  [" Thank you, Kathmandu!", "धन्यवाद, काठमाडौं!", "See you next year for the 2027 edition. Safe travels to every team.", "general", false],
  ["Warm-up lobby is open", "वार्म-अप लबी खुल्यो", "Schools can join the rehearsal lobby from 08:30 with their access codes.", "schedule", false],
  ["Score correction window", "स्कोर सुधार अवधि", "Corrections for rounds 1–2 are accepted at the scoring desk until 13:00.", "general", false],
  ["Projector resolution fixed", "प्रोजेक्टर रेसोलुसन मिलाइयो", "The hall projector is now at full resolution. Thank you for your patience.", "urgent", false],
  ["Trivia: oldest school here", "तथ्य: यहाँको सबैभन्दा पुरानो विद्यालय", "One competing school was founded 94 years ago — can you guess which?", "general", false],
  ["Snack packs for judges", "निर्णायकका लागि खाजा", "Judge desks receive snack packs during the halftime break.", "general", false],
  ["Schedule slip: 10 minutes", "तालिका १० मिनेट ढिलो", "Round two starts 10 minutes late to allow full device checks.", "schedule", false],
  ["Standings after Quick Fire", "छिटो प्रश्नपछिको तालिका", "Quick Fire reshuffled the bottom half of the table dramatically.", "results", false],
  ["Lost access code?", "एक्सेस कोड हरायो?", "Mentors can request a code reset at the host desk — takes under a minute.", "general", false],
  ["Championship banner unveiled", "विजेता ब्यानर अनावरण", "The 2026 championship banner hangs at the main entrance until Sunday.", "general", false],
  ["Silent disco… just kidding", "साइलेन्ट डिस्को… हास्यौ?", "No silent disco — but the closing ceremony playlist is student-voted!", "general", false],
]

const QUESTIONS: [string, string, string][] = [
  ["Nepal Heritage", "Which UNESCO site in Kathmandu is known for its giant prayer wheel?", "Swayambhunath"],
  ["Nepal Heritage", "Nepal's national bird is the Himalayan monaal — what is its Nepali name?", "Danphe"],
  ["Nepal Heritage", "Which festival re-enacts the chariot procession of Rato Machhindranath?", "Rato Machhindranath Jatra"],
  ["Nepal Heritage", "The Kumari of Kathmandu lives near which Durbar Square?", "Basantapur / Hanuman Dhoka"],
  ["Science", "What gas makes up roughly 78% of Earth's atmosphere?", "Nitrogen"],
  ["Science", "Which planet has the shortest day in the solar system?", "Jupiter"],
  ["Science", "What is the chemical symbol for potassium?", "K"],
  ["Science", "Which blood cells carry oxygen?", "Red blood cells"],
  ["General Knowledge", "How many districts are there in Nepal?", "77"],
  ["General Knowledge", "Nepal's Constitution was promulgated in which year (BS)?", "2072"],
  ["General Knowledge", "Which is the longest highway in Nepal?", "Mahendra Highway"],
  ["General Knowledge", "The Annapurna Circuit passes through which famous pass?", "Thorong La"],
]

async function main() {
  const comp = await db.competition.findUnique({ where: { code: "NEP-2026-A" } })
  if (!comp) throw new Error("NEP-2026-A not found — run reset first")

  // ---- news (idempotent [demo] block) ----
  const old = await db.newsItem.deleteMany({ where: { title: { startsWith: "[demo]" } } })
  let n = 0
  for (let i = 0; i < NEWS.length; i++) {
    const [title, titleNp, body, category, pinned] = NEWS[i] as unknown as NewsSeed
    await db.newsItem.create({
      data: {
        competitionId: comp.id,
        title: `[demo] ${title}`,
        body: `${body} (${titleNp})`,
        category,
        pinned,
        status: "published",
      },
    })
    n++
  }
  console.log(`news: removed ${old.count} old demo items, seeded ${n}`)

  // ---- questions: top the bank past 50 ----
  const existing = await db.question.count({ where: { competitionId: comp.id } })
  const mods = await db.moduleRun.findMany({ where: { competitionId: comp.id } })
  const normalMod = mods.find((m) => m.type === "NORMAL")
  if (!normalMod) throw new Error("NORMAL module run not found")
  let added = 0
  if (existing < 52) {
    const need = 52 - existing
    for (let i = 0; i < need; i++) {
      const q = QUESTIONS[i % QUESTIONS.length] as unknown as [string, string, string]
      await db.question.create({
        data: {
          competitionId: comp.id,
          moduleId: normalMod.id,
          type: "NORMAL",
          format: "text",
          order: existing + i + 1,
          prompt: `[demo] ${q[1]}`,
          answer: q[2],
          points: 10,
          status: "published",
        },
      })
      added++
    }
  }
  const total = await db.question.count({ where: { competitionId: comp.id } })
  console.log(`questions: had ${existing}, added ${added}, total ${total}`)
}

main()
  .catch((e) => { console.error(e.message); process.exit(1) })
  .finally(() => db.$disconnect())
