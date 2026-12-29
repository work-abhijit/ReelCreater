# Automated Podcast Shorts Pipeline (GitHub Actions)

Runs end-to-end on GitHub Actions (`ubuntu-24.04` runners) three times daily (`09:00`, `14:00`, and `20:00 IST` → `30 3,8,14 * * *` UTC) with zero dependency on any local VM or paid media/TTS APIs.

## Architecture Diagram

```mermaid
flowchart TD
    Cron["GitHub Actions Schedule<br/>09:00 / 14:00 / 20:00 IST<br/>(.github/workflows/podcast-shorts.yml)"] --> Hydrate
    Hydrate["Hydrate State from DATA_REPO<br/>_data/decks + published.json + analytics"] --> Mine
    Mine["scripts/mine-podcast.mjs<br/>Poll RSS Feeds + Score 20s-36s Hooks + Dedup"] --> Probe
    Probe["Audio Boundary Aligner<br/>16kHz Range Probe + faster-whisper tiny.en"] --> Clip
    Clip["scripts/clip-podcast.mjs + podcast_track_edit.py<br/>Range Slice + YuNet Tracking + base.en ASR"] --> Deck
    Deck["Validated v5 Deck<br/>decks/<id>.json + mastered WAV"] --> Render
    Render["scripts/render-batch.mjs<br/>Remotion 1080x1920 + StoryThumbnail + LUFS QA"] --> Stage
    Stage["Private Release Staging<br/>ReelCreater-data Release + _data/decks push"] --> Gate{"YT_LIVE_PUBLISH == 'true'?"}
    Gate -- "No (Default Dry-Run)" --> DryRun["publish-youtube.mjs --dry-run<br/>Validate metadata without uploading"]
    Gate -- "Yes (Manual / Enabled)" --> LiveYT["publish-youtube.mjs<br/>Upload Short + Thumb + Comment -> published.json"]
```

## Key Guardrails
- **Dry-Run Staging Default:** Scheduled runs keep `publish-youtube.mjs` in `--dry-run` mode while staging rendered `.mp4`, `-thumb.jpg`, and `.meta.json` artifacts as GitHub Releases in `DATA_REPO` until `YT_LIVE_PUBLISH` is set to `'true'` with refreshed OAuth credentials.
- **No Uncropped News Slide Clipping:** `podcast_track_edit.py` uses multi-sample face-detection hysteresis and renders zero-face screen shares as full-width 16:9 cards over a darkened studio blur backdrop.
- **Deduplication Across Both Repos:** `dedup.mjs` reads `v5` podcast titles, hook headlines, source URLs, and word transcripts from `_data/decks/` plus `published.json` so episodes and topics do not repeat.
