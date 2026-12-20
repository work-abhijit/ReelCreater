<div align="center">

# 🚨 REAL OUTAGES — Automated Shorts & Reels Engine

**Turn breaking tech outages into 50-second dark-telemetry Hinglish explainer videos — researched, QC'd, rendered, and published automatically twice a day.**

[![Daily Reel](https://github.com/work-abhijit/ReelCreater/actions/workflows/reel.yml/badge.svg)](https://github.com/work-abhijit/ReelCreater/actions/workflows/reel.yml)
[![Token Health](https://github.com/work-abhijit/ReelCreater/actions/workflows/token-health.yml/badge.svg)](https://github.com/work-abhijit/ReelCreater/actions/workflows/token-health.yml)
![Output](https://img.shields.io/badge/Output-1080%C3%971920%20%7C%2030fps%20H.264-ff4d5e)
![Audio](https://img.shields.io/badge/Audio-AAC%2048kHz%20%7C%20--16.2%20dBFS-2ee6a6)
![Schedule](https://img.shields.io/badge/Schedule-~07%3A47%20%7C%2013%3A47%20%7C%2019%3A47%20IST-ffb84d)
![AI](https://img.shields.io/badge/LLM-Gemini%20%7C%20Groq%20%7C%20Claude-4285F4)

[**Latest Release Bundle**](https://github.com/work-abhijit/ReelCreater/releases/latest) · [**Run Workflow**](https://github.com/work-abhijit/ReelCreater/actions) · [**Learn with Abhi (YouTube)**](https://www.youtube.com/@Abhii0_0-c2b)

</div>

---

## 🎬 Live Sample Gallery (5 Auto-Generated Trending Shorts)

Every frame below was generated autonomously from live December 2026 news headlines, passed schema + pixel-fit + audio QC in GitHub Actions, rendered to `1080×1920` via Remotion, and uploaded to YouTube Shorts (`Learn with Abhi`):

<table>
  <tr>
    <td align="center" width="20%">
      <a href="https://youtube.com/shorts/8UyhMuZ0YEw">
        <img src="docs/samples/azure-security-scan-outage-1-hook.png" width="180" alt="Azure Security Scan Outage" />
      </a><br />
      <strong>Azure Security Scan</strong><br />
      <sub>51.9s · 7.9 MB · −16.3 dB</sub><br />
      <a href="https://youtube.com/shorts/8UyhMuZ0YEw">▶ Watch Short</a>
    </td>
    <td align="center" width="20%">
      <a href="https://youtube.com/shorts/IV4N7GVH2sA">
        <img src="docs/samples/indigo-azure-outage-1-hook.png" width="180" alt="IndiGo x Azure Outage" />
      </a><br />
      <strong>IndiGo × Azure</strong><br />
      <sub>50.2s · 8.0 MB · −16.2 dB</sub><br />
      <a href="https://youtube.com/shorts/IV4N7GVH2sA">▶ Watch Short</a>
    </td>
    <td align="center" width="20%">
      <a href="https://youtube.com/shorts/ErWSAyPMpYY">
        <img src="docs/samples/meta-global-outage-1-hook.png" width="180" alt="Meta Global Outage" />
      </a><br />
      <strong>Meta Global Outage</strong><br />
      <sub>53.6s · 8.2 MB · −16.2 dB</sub><br />
      <a href="https://youtube.com/shorts/ErWSAyPMpYY">▶ Watch Short</a>
    </td>
    <td align="center" width="20%">
      <a href="https://youtube.com/shorts/3upQZRhqABg">
        <img src="docs/samples/bank-of-baroda-outage-1-hook.png" width="180" alt="Bank of Baroda Outage" />
      </a><br />
      <strong>Bank of Baroda</strong><br />
      <sub>50.2s · 8.1 MB · −16.2 dB</sub><br />
      <a href="https://youtube.com/shorts/3upQZRhqABg">▶ Watch Short</a>
    </td>
    <td align="center" width="20%">
      <a href="https://youtube.com/shorts/Q35cQAC4hgk">
        <img src="docs/samples/apple-icloud-auth-outage-1-hook.png" width="180" alt="Apple iCloud Auth Outage" />
      </a><br />
      <strong>Apple iCloud 503</strong><br />
      <sub>52.0s · 8.1 MB · −16.2 dB</sub><br />
      <a href="https://youtube.com/shorts/Q35cQAC4hgk">▶ Watch Short</a>
    </td>
  </tr>
</table>

> Download all 5 rendered MP4s and PNG stills together from [**5-Topic Trending Reel Bundle #7**](https://github.com/work-abhijit/ReelCreater/releases/tag/bundle-5-7).

---

## ⚙️ Architecture Pipeline

```mermaid
flowchart LR
  A["Live News Feeds\nGoogle News RSS (IN+US)\n+ Hacker News API"] --> B["Topic Ranker\nGemini / Groq"]
  B --> C["Deck + Metadata\nscripts/generate-deck.mjs"]
  C --> D{"Automated QC Gate\nAjv + Semantics\n+ Anti-Placeholder\n+ Chrome Pixel-Fit"}
  D -->|Fail — retry x3| C
  D -->|Pass| E["Audio + Video Render\nEdge/Azure TTS\n+ Remotion 1080x1920"]
  E --> F{"Media QA Gate\nffprobe + volumedetect"}
  F -->|Pass| G["GitHub Release\nMP4 + Hook Stills"]
  F -->|Pass| H["YouTube Shorts\nPublic Resumable Upload"]
  F -->|Optional| I["Instagram Reels\nResumable + thumb_offset"]
  H --> J["published.json\nIdempotency Tracking"]
  I --> J
```

Every reel is driven by **one JSON deck** (`decks/<id>.json`). The live browser preview (`reel-studio.html`) and the final MP4 share the exact same modules:
`src/timing.mjs` (choreography, karaoke word timing, sound cues), `src/engine.mjs` (beat builders), `src/audio.mjs` (deterministic mixer), and `src/stage.css` (Shorts/Reels safe-zone layout).

---

## ✨ Key Features

- **🆓 Free Live Topic Discovery (`scripts/free-search.mjs`, `scripts/discover-topics.mjs`)**
  Gathers real-time outage headlines from Google News RSS (India + US, prioritizing `<72h` breaking incidents) and Hacker News Algolia API with zero paid search-grounding quota, deduplicates against both `decks/` and `published.json`, and avoids pairing a cloud outage with its own downstream victim in the same batch.
- **🤖 Multi-LLM Support with Auto-Fallback**
  Uses **Gemini (`gemini-3.5-flash-lite`)** by default, auto-falls back to **Groq (`llama-3.3-70b-versatile`)** on transient errors, and still supports **Claude (`claude-opus-5-5`)**.
- **🛡️ Multi-Stage Automated QC**
  - Unit tests (`npm test`: schema mutation + timing invariants)
  - Ajv 2020-12 schema validation + semantic rules (`45–55s`, `≤17 chars/s`)
  - Content-quality gate (rejects placeholder counters like `999999` and calendar dates disguised as metrics)
  - Headless-Chrome pixel-fit audit across all 7 beats & karaoke subtitles
  - Fast LLM fact-check & Hinglish proofread reviewer pass (catches ungrounded numbers & typos before rendering)
  - `--require-voice` gate (blocks silent renders if TTS fails)
  - Post-render `ffprobe` + `volumedetect` loudness gate (`1080×1920`, `h264/yuv420p`, `aac 48 kHz`, non-silent)
- **🎧 Studio-Quality Deterministic Sound**
  Keyless Microsoft Edge neural voiceover (`hi-IN-MadhurNeural`, Azure AI Speech optional fallback), per-beat prosody contours, ducked dynamic music bed (−8 dB under speech), UI sound cues, landing cleanly around **−16.2 dBFS RMS / −2.2 dBFS peak**.
- **🔁 Idempotent Dual-Platform Publishing**
  Tracks uploaded IDs/URLs in [published.json](published.json) to prevent duplicate posts on retries, streams uploads with exponential backoff, attaches SEO `#Shorts` titles/tags/descriptions, and includes a weekly token-health check.

---

## 🎞️ 7-Beat Reel Format

| # | Beat | Visual | Tone |
| --- | --- | --- | --- |
| 1 | `hook` | 3 services flip `running → crashed`, red counter, blur → amber punchline (`कैसे?`) | 🔴 → 🟠 |
| 2 | `stack` | 3–4 architecture tiers connected with animated flow dots | 🟠 |
| 3 | `grid` | 6×3 node matrix with UTC timestamp crashing in an organic wave | 🔴 |
| 4 | `cascade` | Layers flip `× DOWN` bottom-up showing domino blast radius | 🔴 |
| 5 | `impact` | Headline + 2–3 animated counting metrics + source footnote | 🔴 |
| 6 | `fix` | `PRIMARY` fails → `BACKUP` / automated guardrail takes over | 🟢 |
| 7 | `close` | Experience-based comment question + pulsing `SAVE KAR LO` CTA | 🟠 |

---

## 🤖 GitHub Actions Workflows

| Workflow | Trigger | Purpose |
| --- | --- | --- |
| [`.github/workflows/reel.yml`](.github/workflows/reel.yml) | **Daily ~07:47, 13:47 & 19:47 IST** (`17 2/8/14 * * *`) + manual | Hybrid schedule: morning & evening pick #1 trending outage; afternoon picks evergreen backlog from `topics.json` — QCs, renders, releases, and posts **publicly** |
| [`.github/workflows/batch-bundle.yml`](.github/workflows/batch-bundle.yml) | Manual dispatch | Discovers & renders up to **5 distinct trending Shorts**, uploads all to YouTube Shorts, and ships 1 combined Release bundle |
| [`.github/workflows/token-health.yml`](.github/workflows/token-health.yml) | **Mondays 09:30 IST** (`0 4 * * 1`) + manual | Checks YouTube OAuth & Instagram token validity before scheduled runs break |
| [`.github/workflows/yt-analytics.yml`](.github/workflows/yt-analytics.yml) | **Sundays 10:00 IST** (`30 4 * * 0`) + manual | Generates a weekly views/likes/comments ranking table for recent Shorts on `Learn with Abhi` |

---

## 🔐 Secrets & Repository Variables

Add secrets under **Settings → Secrets and variables → Actions**:

| Secret | Required | Purpose |
| --- | :---: | --- |
| `GEMINI_API_KEY` | ✅ (or Groq/Claude) | Default LLM for topic ranking, research, deck JSON, & metadata ([AI Studio](https://aistudio.google.com/apikey)) |
| `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN` | ✅ for YT | YouTube Data API v3 Shorts publishing (`Learn with Abhi`) |
| `IG_USER_ID`, `IG_ACCESS_TOKEN` | Optional | Instagram Reels publishing (skipped cleanly when absent) |
| `GROQ_API_KEY` | Optional | Free backup LLM fallback (`llama-3.3-70b-versatile`) |
| `ANTHROPIC_API_KEY` | Optional | Claude fallback provider (`claude-opus-5-5`) |
| `SARVAM_API_KEY` | Optional | Sarvam AI Bulbul TTS for warmer Indian Hinglish narration (auto-falls back to free Edge TTS when unset/failed) |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | Optional | Official Azure TTS fallback instead of keyless Edge Read Aloud |

Optional **Repository Variables**:

| Variable | Default | Purpose |
| --- | --- | --- |
| `YT_DEFAULT_PRIVACY` | `public` | Privacy for scheduled YouTube uploads (`public`, `unlisted`, `private`) |
| `YT_AUTO_COMMENT` | `true` | Auto-post engagement question comment on upload (requires `youtube.force-ssl` scope; skips cleanly on 403) |
| `YT_SYNTHETIC_MEDIA` | unset | Set `true` to flag `containsSyntheticMedia` on YouTube |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Override Gemini model |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Override Groq model |
| `TTS_VOICE` | `hi-IN-MadhurNeural` | Narrator voice (e.g. `hi-IN-SwaraNeural`) |
| `IG_AUTO_PUBLISH` | `true` | Set `false` to pause scheduled Instagram publishing |
| `IG_GRAPH_HOST` | `graph.facebook.com` | Use `graph.instagram.com` for Instagram Login apps |
| `IG_GRAPH_VERSION` | `v23.0` | Override Meta Graph API version |

---

## 💻 Local Quick Start

```bash
npm ci
npm test                                                # schema mutation + timing invariants
npm run validate                                        # validate all decks/*.json
npm run studio                                          # build interactive reel-studio.html
npm run audit                                           # headless-Chrome pixel-fit QA
npm run voice -- decks/tls-cert-expiry.json             # synthesize neural voiceover
node scripts/render-reel.mjs --deck decks/tls-cert-expiry.json --stills out/stills
node scripts/verify-video.mjs --video out/tls-cert-expiry.mp4 --require-audio
npm run preview                                         # open Remotion Studio
```

Dry-run publishing metadata without uploading:
```bash
node scripts/publish-youtube.mjs --deck decks/tls-cert-expiry.json --dry-run
node scripts/publish-instagram.mjs --deck decks/tls-cert-expiry.json --dry-run
```

---

## 📐 Output Spec

| Property | Value |
| --- | --- |
| **Resolution / FPS** | `1080×1920` (9:16, rendered 2× from `540×960` canvas) @ `30 fps` |
| **Video Codec** | `H.264`, `yuv420p`, `BT.709` tv-range, `CRF 18` |
| **Audio Codec** | `AAC 192 kbps`, `48 kHz` stereo, target `−16 ± 1.5 dBFS RMS`, peak `≤ −1 dBFS` |
| **Safe Zones** | HUD `top: 48px`, content `top: 244px`, subtitles `top: 704px` / `right: 64px` (clears YT Shorts & IG Reels UI) |
| **Duration** | `45–55s` planned (up to `58s` voiced) |

---

## 📄 Notes

- **Fonts:** CI installs `Inter`, `JetBrains Mono`, and `Noto` (Devanagari) so layout audit and video render measure identical glyphs.
- **Remotion license:** Free for individuals and small teams; companies above Remotion's threshold require a commercial license (see [remotion.dev/license](https://www.remotion.dev/license)).
- **Target roadmap:** See [GOAL.md](GOAL.md) for the reference reel breakdown and open milestones.
