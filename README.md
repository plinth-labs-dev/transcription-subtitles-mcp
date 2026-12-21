# Transcription & Subtitles MCP: audio/video links → text, SRT and VTT

<img src="https://raw.githubusercontent.com/plinth-labs-dev/transcription-subtitles-mcp/main/assets/icon.png" alt="" width="96" height="96" align="right">

**Give your AI agent a link to an MP3, MP4, podcast feed or cloud-drive share link and get back a transcript with timestamps plus ready-to-use SRT/VTT subtitles.** Whisper large-v3-turbo, 99 languages, language auto-detected, optional translation of speech to English, long recordings (up to 10 hours) chunked and stitched for you. No GPU, no local model, no ffmpeg to install.

Works with **Claude Code, Claude Desktop, Cursor, VS Code, Codex** and any MCP client. Ships as an **MCP server** and an **Agent Skill** (`SKILL.md`).

[![npm](https://img.shields.io/npm/v/transcription-subtitles-mcp)](https://www.npmjs.com/package/transcription-subtitles-mcp)
[![Glama MCP server](https://img.shields.io/badge/Glama-MCP%20server-6D5DFC)](https://glama.ai/mcp/servers/plinth-labs-dev/transcription-subtitles-mcp)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Runs on Apify](https://img.shields.io/badge/runs%20on-Apify-97d700)](https://apify.com/plinth-labs/audio-transcription-subtitle-generator)

> **Paid per use, disclosed up front:** transcription runs on the [Audio Transcription & Subtitle Generator](https://apify.com/plinth-labs/audio-transcription-subtitle-generator) Actor on Apify, made by us (Plinth Labs). It costs **$0.004 per audio minute** ($4 per 1,000 minutes), or $0.006 per minute with speech translated to English, billed to your Apify account. Failed, silent and unsupported files are free. If you'd rather run Whisper yourself, see [How it compares](#how-it-compares).

## Quick start (60 seconds)

1. Get an Apify API token: free account → Console → Settings → API & Integrations.
2. Add the server.

**Claude Code**
```bash
claude mcp add transcription -e APIFY_TOKEN=your-token -- npx -y transcription-subtitles-mcp
```

**Claude Desktop, Cursor, VS Code, Windsurf** (`mcpServers` config)
```json
{
  "mcpServers": {
    "transcription": {
      "command": "npx",
      "args": ["-y", "transcription-subtitles-mcp"],
      "env": { "APIFY_TOKEN": "your-token" }
    }
  }
}
```

**Codex** (`~/.codex/config.toml`)
```toml
[mcp_servers.transcription]
command = "npx"
args = ["-y", "transcription-subtitles-mcp"]
env = { APIFY_TOKEN = "your-token" }
```

3. Ask your agent:
- *"Make English SRT subtitles for https://example.com/talk.mp4 and save them next to the video."*
- *"Transcribe the last 3 episodes of https://feeds.example.com/show.xml and write show notes with timestamps."*
- *"Transcribe this cloud-drive recording of our meeting and list the action items: https://example.com/shared/meeting.mp4"*
- *"This interview is in Spanish. Give me English subtitles for it: https://example.com/entrevista.mp3"* (uses `translateSpeechToEnglish`)

Tokens are read from environment variables only. Don't paste them into chat.

## Tool: `transcribe_media`

| Argument | Type | |
|---|---|---|
| `urls` | string[] | **Required.** Media links, Dropbox or cloud-drive share links, podcast RSS feeds, Apple Podcasts links |
| `format` | `text` · `srt` · `vtt` · `json` | What to return inline. `json` = text + timestamped segments. Default `text` |
| `language` | string | 2-letter code (`en`, `de`, `es`…). Leave out to auto-detect |
| `vocabulary` | string | Names and jargon to spell right: `"Kubernetes, Dr. Okafor"` |
| `translateSpeechToEnglish` | boolean | Speech in any language → English text and English SRT/VTT (Whisper large-v3). $0.006/min instead of $0.004; leave off for English audio. Rows keep the spoken language in `language`, add `textLanguage: "en"`; no word timestamps |
| `wordTimestamps` | boolean | Per-word timing in the dataset rows |
| `maxEpisodesPerFeed` | integer | Newest episodes per podcast feed. Default 3 |
| `episodesSince` | `YYYY-MM-DD` | Skip older feed episodes |
| `maxMinutesPerFile` | integer | Cut long files at this length. Default 240 |
| `maxTotalMinutes` | integer | Stop starting new files after this many minutes |
| `maxTotalChargeUsd` | number | Hard spending cap for the run |

It returns a one-line summary (*"2 of 3 files transcribed, 46 audio minutes charged; not transcribed (free): 1 UNSUPPORTED_SOURCE"*) and one row per file. Every row includes download links for `.txt`, `.srt` and `.vtt`. Very long transcripts are cut inline at 40,000 characters so they don't flood the agent's context; the full files stay at the links.

### Example output (`format: "srt"`)
```json
{
  "sourceUrl": "https://raw.githubusercontent.com/openai/whisper/main/tests/jfk.flac",
  "status": "OK",
  "language": "en",
  "durationSeconds": 11.1,
  "chargedMinutes": 1,
  "srt": "1\n00:00:00,000 --> 00:00:07,600\nAnd so, my fellow Americans, ask not what\nyour country can do for you,\n\n2\n00:00:07,600 --> 00:00:10,600\nask what you can do for your country.\n",
  "txtUrl": "https://api.apify.com/v2/key-value-stores/…/records/0001-jfkflac.txt",
  "srtUrl": "https://api.apify.com/v2/key-value-stores/…/records/0001-jfkflac.srt",
  "vttUrl": "https://api.apify.com/v2/key-value-stores/…/records/0001-jfkflac.vtt"
}
```

## Agent Skill

No MCP needed: copy [`skills/transcribe-audio-video/`](skills/transcribe-audio-video/SKILL.md) into your skills folder (Claude Code: `~/.claude/skills/` or `.claude/skills/` in a project). The agent then knows when to transcribe, what links work, how to cap the cost and how to deliver SRT files. It calls the API with `curl` if the MCP tool isn't installed.

## No install: Apify's hosted MCP server

```json
{ "mcpServers": { "apify": { "url": "https://mcp.apify.com?tools=plinth-labs/audio-transcription-subtitle-generator" } } }
```

## What it can and can't transcribe

- ✅ Direct links: mp3, m4a, m4b, aac, wav, flac, ogg, opus, wma, aiff, mp4, m4v, mov, webm, mkv, avi, mpeg, 3gp, HLS `.m3u8`
- ✅ Dropbox and cloud-drive share links set to "anyone with the link" (for example meeting recordings you uploaded)
- ✅ Podcast RSS/Atom feeds and Apple Podcasts show or episode links
- ✅ Web pages that embed an audio or video player
- ✅ Speech in any of 99 languages translated to English (`translateSpeechToEnglish`)
- ❌ Links to streaming or social-media platforms: their terms forbid downloading. These come back as free `UNSUPPORTED_SOURCE` rows.
- ❌ No speaker labels.

## How it compares

| | This MCP | Local Whisper MCP (whisper.cpp, faster-whisper) | Caption-scraping MCPs | Calling a speech API yourself |
|---|---|---|---|---|
| Setup | one token | model download, ffmpeg, GPU helps | none | write glue code |
| Input | any media link, Dropbox and cloud-drive share links, podcast feeds | local files | one video platform | file upload (often 25 MB cap) |
| Real speech recognition | ✅ Whisper large-v3-turbo | ✅ | ❌ reads existing captions | ✅ |
| SRT/VTT out | ✅ | varies | varies | build it |
| Long files | chunked and stitched, up to 10 h | your hardware | n/a | you split them |
| Cost | $0.004/min | free (your hardware) | free | from ~$0.0007/min (Groq) to $0.006/min (OpenAI) plus your time |

If you transcribe a lot and like maintaining code, calling Groq's Whisper API directly is cheaper. This server is for when you want links in and subtitles out without building the download, chunking and subtitle steps.

## Pricing

- **$0.004 per started audio minute** for each file transcribed successfully. A 45-minute episode costs $0.18; 100 one-hour recordings cost $24.
- **$0.006 per started audio minute** with `translateSpeechToEnglish` (instead of the $0.004, never both).
- **Bring your own Groq key** (`GROQ_API_KEY` env var): $0.0015 per minute, also with speech to English, and Groq bills you for the model directly.
- Apify's paid plans get an automatic discount. On Apify's free plan, each run can transcribe up to 30 audio minutes with the built-in key. Never charged: failed links, silent files (including tones or music without words), unsupported sources and files skipped by your limits.

## Privacy

Audio is downloaded and converted by the Actor on Apify, then sent to Groq's speech-to-text API for transcription. Transcripts are stored in your own Apify account. Only transcribe recordings you have the right to process.

## Development

```bash
git clone https://github.com/plinth-labs-dev/transcription-subtitles-mcp.git
cd transcription-subtitles-mcp && npm install && npm test   # tests run against a local mock of the Apify API
```

MIT licensed. Made by [Plinth Labs](https://apify.com/plinth-labs). Also by us: [Bulk PageSpeed & Core Web Vitals MCP](https://github.com/plinth-labs-dev/bulk-pagespeed-mcp). Bugs and feature requests: open an issue here or on the [Actor's Issues tab](https://apify.com/plinth-labs/audio-transcription-subtitle-generator/issues).
