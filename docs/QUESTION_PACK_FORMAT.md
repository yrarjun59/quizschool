# QuizSchool Question Pack Format (v1)

A **Question Pack** is a portable, versioned, UTF-8 JSON document describing
categories and questions for one event's bank. It is shared by the Normal and
Quick Fire modules. The host/owner exports and imports packs from the host
dashboard → **Question bank → Question Packs**.

> **Confidentiality.** The export contains private answers and correct keys.
> Treat an exported pack as confidential; never distribute it to participants
> or the public display operator.

## Canonical schema

```json
{
  "schemaVersion": 1,
  "packId": "demo-pack-01",
  "title": "Rehearsal question pack",
  "categories": [
    { "id": "science", "name": { "en": "Science", "ne": "विज्ञान" } }
  ],
  "assets": [
    {
      "mediaId": "cmw...",
      "kind": "image",
      "mime": "image/png",
      "sizeBytes": 1506,
      "sha256": "…"
    }
  ],
  "questions": [
    {
      "id": "n-001",
      "module": "normal",
      "categoryId": "science",
      "format": "text",
      "prompt": { "en": "What is the chemical symbol for oxygen?", "ne": "अक्सिजनको रासायनिक सङ्केत के हो?" },
      "media": [],
      "answer": { "text": "O", "alternatives": [], "notes": "" },
      "ruleOverrides": {}
    },
    {
      "id": "q-001",
      "module": "quick",
      "categoryId": "science",
      "format": "text",
      "prompt": { "en": "Which planet is closest to the Sun?", "ne": "सूर्यको सबैभन्दा नजिकको ग्रह कुन हो?" },
      "media": [],
      "options": [
        { "id": "a", "text": { "en": "Mercury", "ne": "बुध" } },
        { "id": "b", "text": { "en": "Venus", "ne": "शुक्र" } }
      ],
      "correctOptionId": "a",
      "ruleOverrides": {}
    }
  ]
}
```

## Field reference

| Field | Rules |
|---|---|
| `schemaVersion` | Must be exactly `1`. |
| `packId`, `title` | Free-form identity; shown in the import preview. |
| `categories[].id` | Stable logical id, `^[a-z0-9-]{2,30}$`. Created on import when missing. |
| `categories[].name` | `en` required, `ne` optional (Devanagari). |
| `assets[]` | Metadata only. `mediaId` may be an existing media id **or** its sha256. **JSON alone is not a media backup** — binary files must be uploaded separately through the media uploader, then referenced. |
| `questions[].id` | Stable logical id, unique within the pack. Used to detect duplicates/conflicts against the target event. |
| `questions[].module` | `normal` or `quick`. |
| `questions[].format` | `text` \| `image` \| `audio` \| `video` \| `mixed`. Non-text formats require ≥1 media reference. |
| `questions[].prompt` | `en` or `ne` required for `text`; optional-but-recommended for media formats (a neutral instruction). Never place the answer in a prompt or caption. |
| `questions[].media[]` | Ordered attachments: `{ mediaId, caption?, ord? }`. Captions must be neutral. |
| `questions[].answer` | Normal module only. `text` required for published text questions; `alternatives` = accepted variants; `notes` = explanatory notes. |
| `questions[].options` + `correctOptionId` | Quick module only. ≥2 unique options, exactly one correct key. |
| `questions[].points` | Optional, default 10. |
| `questions[].ruleOverrides` | Reserved; must be `{}` until rule override approval exists. Imports never auto-approve rules. |

## Validation on import (preview)

The import **preview** (no writes) reports each row as:

- **new** — no existing question with this id → will be created (as a *draft*).
- **duplicate** — same id and same text/answer → skipped.
- **conflict** — same id, different content → skipped, or committed as a
  **new revision** with a fresh logical id when you choose that mode.
- **invalid** — structural problem (bad module/format/options/answer/media
  reference/duplicate id). Invalid packs cannot be committed.

Missing media (referenced but not uploaded to the event) are listed in the
preview; official publication of such questions stays blocked until the media
is uploaded.

## Commit semantics

- Commit is refused while any row is invalid.
- Conflicts are **never silently overwritten**: `skip_existing` leaves them;
  `new_revision` creates a new logical id (`…-r<ts>`) and bumps the revision.
- Imported questions always land as `draft`; publishing is an explicit host
  action.
- The import is transactional per question; the response returns a mapping of
  pack id → created row id.

## Round-trip guarantee

export → import (into a fresh event with the same media uploaded) reproduces
question text, Nepali prompts, categories, answers/alternatives, options and
correct keys with identical logical ids.

## Limits

- Max upload size per media file: 100 MB (`MAX_UPLOAD_BYTES` in
  `src/lib/server/media.ts`).
- Allowed media: PNG, JPEG, WebP; MP3, WAV, M4A; MP4, WebM. Content is
  verified by magic bytes; SVG/HTML/executables are rejected.
- ZIP packaging (`questions.json` + `assets/`) is a documented **future**
  option; today media travels separately.

## Local restore

1. Upload the pack's media files through the host dashboard media uploader.
2. Import the JSON via **Question Packs → Import (preview)**.
3. Review the preview (new/duplicate/conflict/invalid + missing assets).
4. Commit with your chosen conflict mode.
5. Publish the imported drafts you want live.
