# IMPL-2 — rules-editor.tsx: top action bar, are-you-sure dialogs, penalty input guards

Task ID: IMPL-2. Single file touched: `src/components/rules-editor.tsx`.
No dev-server / port / package.json / prisma changes. No new dependencies. No tests.

Previous agents' records live in this same `/agent-ctx` directory (Batch 16/17/18
built the Rules tab this task refines — see `16-batch-16-final.md` for the
rulebook architecture and Q1–Q8 behaviour contract).

## What changed (with line refs after the edit)

1. **Action buttons moved to the TOP of both rulebook cards**
   - `RulesEditor` (Normal) header: lines 171–215 — left side keeps the
     `Timer` title, status `Badge` and "N values pending" chip; right side is a
     compact `flex flex-wrap items-center justify-end gap-2` group:
     `[Save draft] [Validate] [Approve] [Lock] [Discard]`.
   - `QuickRulesEditor` (Rapid) header: lines 510–535 — same layout with its own
     buttons `[Save draft] [Discard]` (Rapid never had Validate/Approve/Lock;
     approval rides the shared gate on the Normal card).
   - Old bottom footer rows (`border-t pt-4` / `border-t pt-3` button rows)
     removed from both cards. Explanatory `<p>` notes kept at the card bottoms
     (lines 307–311 and 576–580), reworded owner→admin for the single-admin
     model.
   - Styles: Save = default `Button` `size="sm"`; Validate/Lock = `variant="outline" size="sm"`;
     Approve = gold accent `border border-gold/40 bg-gold/15 text-[#8a6a1f] hover:bg-gold/25`
     (matches the existing gold badge pattern, no blue/indigo); Discard = `variant="ghost" size="sm"`.
   - Exact same handlers/disabled conditions as before, except Save/Approve now
     open a confirmation dialog first (per the task).

2. **Are-you-sure confirmation dialogs (shadcn AlertDialog)**
   - Normal card: `const [dialog, setDialog] = useState<null | "save" | "approve">(null)`
     (line 104) — one state, so only one dialog open at a time per card.
     Save dialog lines 313–333, Approve dialog lines 335–359.
   - Rapid card: `const [dialog, setDialog] = useState<null | "save">(null)`
     (line 475), save dialog lines 582–602.
   - Confirm actions call the pre-existing `save` / `transition("approved")`.
   - Exact texts (en / ne):
     - Save title: "Save these rule values?" / "यी नियम मानहरू बचत गर्ने?"
     - Save body: "The draft rulebook will be updated with the values on this card." /
       "यो कार्डमा भएका मानहरूले ड्राफ्ट नियमावली अद्यावधिक हुनेछ।"
     - Save confirm: "Yes, save" / "हो, बचत गर्नुहोस्"; cancel: "Not yet" / "अझै होइन"
     - Approve title: "Approve this rulebook?" / "यो नियम पुस्तिका स्वीकृत गर्ने?"
     - Approve body: "Approval confirms these decisions for the event. Locked
       rulebooks cannot be edited while the event runs." / "अनुमोदनले कार्यक्रमका
       लागि यी निर्णयहरू पक्का गर्छ। ताल्चा लगाइएका नियमावली कार्यक्रम चलिरहेको
       बेला सम्पादन गर्न सकिँदैन।"
     - Approve confirm: "Yes, approve" / "हो, स्वीकृत गर्नुहोस्"
   - Approve dialog action uses the same gold accent classes.

3. **Negative-marking inputs hardened**
   - Field configs gained optional `hintNp`, `min`, `step` (NUM_FIELDS line 54,
     QUICK_FIELDS line 439).
   - `incorrectPenalty` (lines 82–90) and `quickWrong` (lines 459–467) now set
     `min: 0, step: 1` and the new bilingual hint:
     - en: "Points SUBTRACTED on a wrong answer — enter how many (0 = none)"
     - ne: "गलत उत्तरमा काटिने अंक — कति भन्नुहोस् (० = कुनै होइन)"
   - Both `<Input type="number">` maps now pass `min={f.min} step={f.step}`
     (lines 255–256, 560–561) — undefined for all other fields, so their
     rendering is unchanged. Empty-means-null (`""` → `null`) semantics kept
     verbatim. NOTE: no `timeoutPenalty` field exists in this file, so only
     `incorrectPenalty` + `quickWrong` were touched.
   - Hint paragraph now renders `lang === "ne" && f.hintNp ? f.hintNp : f.hint`
     (lines 262–266, 567–571); other fields have no `hintNp` → unchanged.

4. **Label change (single-admin model)**
   - "Approve (owner)" / "स्वीकृत (स्वामी)" → "Approve" / "स्वीकृत" (line 204).
   - Owner-wording in the two footer notes and the file-top comment updated to
     admin/neutral phrasing; no other "owner"/"स्वामी" strings remain
     (grep-verified).

5. **Untouched on purpose**: rule-pack cards section, source-notes `<details>`,
   time-distribution preview, pass-scoring chips, round-configuration card,
   all polling/save/applyPack/transition logic, `t()` i18n keys.

## Verification

- `bunx eslint src/components/rules-editor.tsx` → clean (no output, exit 0).
- `bunx tsc --noEmit | rg rules-editor` → no type errors for this file.
- dev.log: no errors referencing rules-editor.tsx. (Pre-existing, unrelated
  runtime error `Image is not defined at src/components/shell.tsx:188` is
  visible in dev.log — different file, out of IMPL-2 scope, left alone.)
