import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startMock, ROWS } from './mock-apify.mjs';
import { summarize, shapeItems, buildInput, MAX_INLINE_CHARS } from '../src/apify.js';

const open = [];
after(async () => { for (const c of open) await c.close().catch(() => {}); });

async function connect(env) {
    const client = new Client({ name: 'test', version: '1.0.0' });
    open.push(client);
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ['src/index.js'], env: { PATH: process.env.PATH, ...env } }));
    return client;
}

test('lists one tool with urls required, without any token set', async () => {
    const client = await connect({});
    const { tools } = await client.listTools();
    assert.equal(tools.length, 1);
    assert.equal(tools[0].name, 'transcribe_media');
    assert.deepEqual(tools[0].inputSchema.required, ['urls']);
    await client.close();
});

test('runs the Actor, polls, returns summary and shaped rows; token only in header, Groq key in input', async () => {
    const { server, calls, base } = await startMock();
    open.push({ close: async () => server.close() });
    const client = await connect({ APIFY_TOKEN: 'good', GROQ_API_KEY: 'gsk', APIFY_API_BASE_URL: base });
    const r = await client.callTool({ name: 'transcribe_media', arguments: { urls: ['https://x.com/a.mp3'], language: 'en', maxTotalChargeUsd: 0.5 } });
    assert.equal(r.isError, false);
    assert.match(r.content[0].text, /3 of 5 files transcribed, 62 audio minutes charged; not transcribed \(free\): 1 UNSUPPORTED_SOURCE, 1 NO_SPEECH/);
    const rows = JSON.parse(r.content[1].text);
    assert.equal(rows.length, 5);
    assert.equal(rows[0].text, ROWS[0].text);
    assert.equal(rows[0].srtUrl, 'https://kv/a.srt');
    assert.equal(rows[0].words, undefined);
    assert.equal(rows[2].error, ROWS[2].error);
    const start = calls.find((c) => c.method === 'POST');
    assert.match(start.url, /maxTotalChargeUsd=0.5/);
    assert.deepEqual(start.body, { urls: ['https://x.com/a.mp3'], language: 'en', includeSegments: false, groqApiKey: 'gsk' });
    assert.ok(calls.every((c) => !c.url.includes('token=')));
    await client.close(); server.close();
});

test('clear errors: missing token, bad token, empty urls', async () => {
    const { server, base } = await startMock();
    open.push({ close: async () => server.close() });
    let client = await connect({ APIFY_API_BASE_URL: base });
    let r = await client.callTool({ name: 'transcribe_media', arguments: { urls: ['https://x.com/a.mp3'] } });
    assert.equal(r.isError, true); assert.match(r.content[0].text, /APIFY_TOKEN/);
    await client.close();
    client = await connect({ APIFY_TOKEN: 'wrong', APIFY_API_BASE_URL: base });
    r = await client.callTool({ name: 'transcribe_media', arguments: { urls: ['https://x.com/a.mp3'] } });
    assert.equal(r.isError, true); assert.match(r.content[0].text, /401/);
    r = await client.callTool({ name: 'transcribe_media', arguments: { urls: [] } });
    assert.equal(r.isError, true);
    await client.close(); server.close();
});

test('formats: srt/vtt inline, json adds segments, long text is cut with a pointer to the file', () => {
    const srt = shapeItems(ROWS, 'srt');
    assert.equal(srt[0].srt, ROWS[0].srt); assert.equal(srt[0].text, undefined);
    assert.equal(shapeItems(ROWS, 'vtt')[0].vtt, ROWS[0].vtt);
    const json = shapeItems(ROWS, 'json');
    assert.deepEqual(json[0].segments, ROWS[0].segments);
    assert.match(json[1].segments, /too long to show inline; full file at srtUrl/);
    const text = shapeItems(ROWS, 'text');
    assert.equal(text[1].inlineCut, true);
    assert.match(text[1].text, /cut here; full file at txtUrl/);
    assert.ok(JSON.stringify(text).length < MAX_INLINE_CHARS + 2000);
});

test('buildInput keeps only set fields and asks for segments only in json mode', () => {
    assert.deepEqual(buildInput({ urls: ['u'], format: 'json', vocabulary: '' }), { urls: ['u'] });
    assert.deepEqual(buildInput({ urls: ['u'] }), { urls: ['u'], includeSegments: false });
    assert.deepEqual(buildInput({ urls: ['u'], maxEpisodesPerFeed: 5, format: 'srt' }), { urls: ['u'], maxEpisodesPerFeed: 5, includeSegments: false });
    assert.equal(summarize([]), '0 of 0 files transcribed, 0 audio minutes charged.');
});

test('speech to English: the tool exposes translateSpeechToEnglish, passes it to the Actor, rows keep spoken and text language', async () => {
    const client = await connect({});
    const { tools } = await client.listTools();
    const prop = tools[0].inputSchema.properties.translateSpeechToEnglish;
    assert.equal(prop.type, 'boolean');
    assert.match(prop.description, /English/);
    await client.close();
    assert.deepEqual(buildInput({ urls: ['u'], translateSpeechToEnglish: true }), { urls: ['u'], translateSpeechToEnglish: true, includeSegments: false });
    assert.deepEqual(buildInput({ urls: ['u'] }), { urls: ['u'], includeSegments: false }, 'not sent unless set');
    const [row] = shapeItems([ROWS[3]], 'text');
    assert.equal(row.language, 'es');
    assert.equal(row.textLanguage, 'en');
    assert.equal(shapeItems([ROWS[0]], 'text')[0].textLanguage, undefined, 'plain transcripts carry no textLanguage');
});

test('docs and tool text name no unsupported platforms and no Google Drive', async () => {
    const { readFileSync } = await import('node:fs');
    const BRANDS = /youtube|tiktok|instagram|facebook|twitter|\bX\b,|vimeo|spotify|soundcloud|twitch|google|\bdrive\.|zoom|teams|\bmeet\b/i;
    for (const f of ['README.md', 'skills/transcribe-audio-video/SKILL.md', 'src/index.js', 'server.json', 'package.json']) {
        assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), BRANDS, f);
    }
});
