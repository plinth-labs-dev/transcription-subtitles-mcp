---
name: transcribe-audio-video
description: Transcribe audio or video files, podcast RSS feeds, Apple Podcasts, Dropbox or cloud-drive share links into text with timestamps and SRT/VTT subtitles (Whisper large-v3-turbo, 99 languages), or translate speech in another language to English. Use when asked to transcribe a recording, make subtitles or captions for a video, get a podcast transcript, turn an MP3/MP4 link into text, or get English text or subtitles for foreign-language audio.
---

# Transcribe audio and video to text and SRT/VTT subtitles

Runs the [Audio Transcription & Subtitle Generator](https://apify.com/plinth-labs/audio-transcription-subtitle-generator) Actor on Apify. One row per file.

## Needs
- `APIFY_TOKEN` in the environment (Apify Console → Settings → API & Integrations). Runs are billed to that account: **$0.004 per started audio minute** (about $0.18 for a 45-minute episode). Failed, silent and unsupported files are free.
- Optional `GROQ_API_KEY`: with your own Groq key the price drops to $0.0015/min and Groq bills you for the model directly. Pass it as `groqApiKey` in the input.
- Never print either value or write it to a file.

## What it accepts
- Direct media links: mp3, m4a, wav, flac, ogg, opus, mp4, mov, webm, mkv and more; HLS (.m3u8).
- Dropbox and cloud-drive share links set to "anyone with the link".
- Podcast RSS/Atom feeds and Apple Podcasts show or episode links (newest 3 episodes by default; `maxEpisodesPerFeed` up to 500).
- Web pages that embed an audio/video file.
- **Not** links to streaming or social-media platforms: their terms forbid downloading. Tell the user instead of trying; those rows come back as `UNSUPPORTED_SOURCE`.

## Steps
1. Collect the links. Ask for the spoken language only if the clip is short or noisy (`language`, 2-letter code); otherwise it's detected.
2. If the user mentions names, brands or jargon, pass them in `vocabulary` (comma separated) so they're spelled right.
   If the audio is in another language and the user wants English, set `translateSpeechToEnglish: true` ($0.006 per minute instead of $0.004; leave it off for English audio).
3. For long batches or feeds, set a cap: `maxTotalMinutes` or the `maxTotalChargeUsd` query parameter. Tell the user the rough cost first: minutes × $0.004.
4. Run it. If the `transcribe_media` MCP tool from this repo is available, call it (`format`: `text`, `srt`, `vtt` or `json`). Otherwise use the API:

```bash
curl -s -X POST "https://api.apify.com/v2/acts/plinth-labs~audio-transcription-subtitle-generator/run-sync-get-dataset-items?maxTotalChargeUsd=1" \
  -H "Authorization: Bearer $APIFY_TOKEN" -H "Content-Type: application/json" \
  -d '{"urls":["https://example.com/episode.mp3"],"includeSegments":false}'
```

   `run-sync-get-dataset-items` waits up to 5 minutes, enough for about 1–2 hours of audio. For more, start the run with `/runs`, poll `/v2/actor-runs/{id}?waitForFinish=60`, then read `/v2/datasets/{defaultDatasetId}/items`.
5. Deliver. For subtitles, save the `srt` or `vtt` field to a file next to the video (or give the `srtUrl`/`vttUrl` link). For transcripts, give the `text`, or the `txtUrl` link when it's long. Then do what the user wanted with it (summary, show notes, quotes with timestamps from `segments`).

## Reading the rows
- `status`: `OK` (charged `chargedMinutes`), or free: `NO_SPEECH`, `ERROR`, `UNSUPPORTED_SOURCE`, `INVALID_URL`, `SKIPPED_LIMIT`, `NO_EPISODES`. The `error` field says why.
- `truncated: true` means the file was longer than `maxMinutesPerFile` (default 240).
- No speaker labels. The transcript is in the spoken language, unless `translateSpeechToEnglish` was set: then `task` is `translate`, `textLanguage` is `en` and `language` is the spoken language.
- Only transcribe recordings the user has the right to process.
