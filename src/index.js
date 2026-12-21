#!/usr/bin/env node
// MCP server: transcribe audio/video links and podcast feeds to text and SRT/VTT subtitles
// through the "Audio Transcription & Subtitle Generator" Actor on Apify.
// Secrets come only from environment variables: APIFY_TOKEN (required to run), GROQ_API_KEY (optional).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { runTranscription, summarize, shapeItems } from './apify.js';

const server = new McpServer({ name: 'transcription-subtitles', version: '0.2.0' });

server.registerTool(
    'transcribe_media',
    {
        title: 'Transcribe audio/video to text and SRT/VTT subtitles',
        description:
            'Transcribe audio or video files from links (mp3, m4a, wav, flac, mp4, mov, webm…), Dropbox or cloud-drive share links, '
            + 'podcast RSS feeds and Apple Podcasts links into text with timestamps and SRT/VTT subtitles. Whisper large-v3-turbo, '
            + '99 languages, language auto-detected. Returns one row per file with the transcript (or subtitles) and download links '
            + 'for .txt, .srt and .vtt. Set translateSpeechToEnglish to get speech in any language as English text and subtitles. '
            + 'Paid per audio minute on Apify (about $0.004/min, $0.006/min translated to English; failed or silent files are free). '
            + 'Links to streaming or social-media platforms are not supported (their terms forbid downloading).',
        inputSchema: {
            urls: z.array(z.string().min(1)).min(1)
                .describe('Required. Media file links, Dropbox or cloud-drive share links ("anyone with the link"), podcast RSS feeds or Apple Podcasts links.'),
            format: z.enum(['text', 'srt', 'vtt', 'json']).optional()
                .describe('What to return inline: plain text (default), srt or vtt subtitles, or json = text plus timestamped segments. Download links for all formats are always included.'),
            language: z.string().regex(/^[a-z]{2}$/).optional()
                .describe('2-letter ISO code of the spoken language (en, de, es…). Leave out to auto-detect; set it for short or noisy clips.'),
            vocabulary: z.string().max(800).optional()
                .describe('Names and terms to spell right, comma separated, e.g. "Kubernetes, Dr. Okafor".'),
            translateSpeechToEnglish: z.boolean().optional()
                .describe('Translate speech in any language to English text and English SRT/VTT (Whisper large-v3). Costs about $0.006/min instead of $0.004; leave off for English audio. The row keeps the spoken language in "language"; no word timestamps.'),
            wordTimestamps: z.boolean().optional()
                .describe('Add per-word timestamps to the dataset rows (larger output).'),
            maxEpisodesPerFeed: z.number().int().min(1).max(500).optional()
                .describe('Newest episodes to transcribe per podcast feed. Default 3.'),
            episodesSince: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
                .describe('Skip feed episodes published before this date (YYYY-MM-DD).'),
            maxMinutesPerFile: z.number().int().min(1).max(600).optional()
                .describe('Transcribe at most this many minutes of each file. Default 240.'),
            maxTotalMinutes: z.number().int().min(0).optional()
                .describe('Stop starting new files once this many audio minutes would be used. Skipped files are free.'),
            maxTotalChargeUsd: z.number().positive().optional()
                .describe('Spending cap for this run in USD. Files the cap cannot cover are skipped, not charged.'),
        },
    },
    async (args) => {
        try {
            const { items, run } = await runTranscription(args, { apifyToken: process.env.APIFY_TOKEN, groqApiKey: process.env.GROQ_API_KEY });
            return {
                content: [
                    { type: 'text', text: `${summarize(items)}\nRun ${run.id} ${run.status}.` },
                    { type: 'text', text: JSON.stringify(shapeItems(items, args.format ?? 'text'), null, 2) },
                ],
                isError: run.status !== 'SUCCEEDED' && items.length === 0,
            };
        } catch (e) {
            return { content: [{ type: 'text', text: `Transcription failed: ${e.message}` }], isError: true };
        }
    },
);

await server.connect(new StdioServerTransport());
