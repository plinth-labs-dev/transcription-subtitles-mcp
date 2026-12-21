// Thin Apify API client: start the transcription Actor, wait for it, return the dataset rows.
export const ACTOR_ID = 'plinth-labs~audio-transcription-subtitle-generator';
export const ACTOR_URL = 'https://apify.com/plinth-labs/audio-transcription-subtitle-generator';
const API = process.env.APIFY_API_BASE_URL || 'https://api.apify.com';
const TERMINAL = new Set(['SUCCEEDED', 'FAILED', 'TIMED-OUT', 'ABORTED']);
// Keep tool results small enough for an agent's context window. Full files stay at txtUrl/srtUrl/vttUrl.
export const MAX_INLINE_CHARS = 40_000;

async function call(path, { token, method = 'GET', body, fetchImpl = fetch } = {}) {
    const res = await fetchImpl(`${API}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
        let msg = text;
        try { msg = JSON.parse(text).error?.message ?? text; } catch { /* keep raw text */ }
        throw new Error(`Apify API ${res.status}: ${String(msg).slice(0, 300)}`);
    }
    return JSON.parse(text);
}

/** Map tool arguments to the Actor input. Only fields the caller set are sent. */
export function buildInput(args, { groqApiKey } = {}) {
    const input = { urls: args.urls };
    const copy = ['language', 'vocabulary', 'translateSpeechToEnglish', 'wordTimestamps', 'maxEpisodesPerFeed', 'episodesSince', 'maxMinutesPerFile', 'maxTotalMinutes'];
    for (const k of copy) if (args[k] !== undefined && args[k] !== '') input[k] = args[k];
    if ((args.format ?? 'text') !== 'json') input.includeSegments = false;
    if (groqApiKey) input.groqApiKey = groqApiKey;
    return input;
}

/**
 * @param {object} args tool arguments
 * @param {{apifyToken?: string, groqApiKey?: string, fetchImpl?: typeof fetch, maxWaitMs?: number}} opts
 */
export async function runTranscription(args, { apifyToken, groqApiKey, fetchImpl = fetch, maxWaitMs = 30 * 60_000 } = {}) {
    if (!apifyToken) throw new Error('Set the APIFY_TOKEN environment variable (Apify Console → Settings → API & Integrations).');
    if (!Array.isArray(args?.urls) || !args.urls.length) throw new Error('Give at least one audio/video link or podcast feed in "urls".');
    const q = new URLSearchParams({ waitForFinish: '60' });
    if (args.maxTotalChargeUsd) q.set('maxTotalChargeUsd', String(args.maxTotalChargeUsd));
    const opts = { token: apifyToken, fetchImpl };
    let run = (await call(`/v2/acts/${ACTOR_ID}/runs?${q}`, { ...opts, method: 'POST', body: buildInput(args, { groqApiKey }) })).data;
    const deadline = Date.now() + maxWaitMs;
    while (!TERMINAL.has(run.status)) {
        if (Date.now() > deadline) throw new Error(`Run ${run.id} is still ${run.status}. Results will be in dataset ${run.defaultDatasetId} when it finishes.`);
        run = (await call(`/v2/actor-runs/${run.id}?waitForFinish=60`, opts)).data;
    }
    const items = await call(`/v2/datasets/${run.defaultDatasetId}/items?clean=true&format=json`, opts);
    if (run.status !== 'SUCCEEDED' && !items.length) throw new Error(`Run ${run.id} ended ${run.status}: ${run.statusMessage ?? 'no results'}`);
    return { run: { id: run.id, status: run.status, statusMessage: run.statusMessage }, items };
}

export function summarize(items) {
    const ok = items.filter((r) => r.status === 'OK');
    const minutes = ok.reduce((s, r) => s + (r.chargedMinutes ?? 0), 0);
    const failed = items.filter((r) => r.status !== 'OK');
    const byStatus = {};
    for (const r of failed) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    const failedText = failed.length ? `; not transcribed (free): ${Object.entries(byStatus).map(([s, n]) => `${n} ${s}`).join(', ')}` : '';
    return `${ok.length} of ${items.length} files transcribed, ${minutes} audio minutes charged${failedText}.`;
}

/**
 * Shape rows for the agent: keep the fields it needs and cap inline text so a long
 * recording doesn't flood the context window. Full files stay at txtUrl/srtUrl/vttUrl.
 * format: 'text' | 'srt' | 'vtt' | 'json' (json = text + timestamped segments)
 */
export function shapeItems(items, format = 'text') {
    let budget = MAX_INLINE_CHARS;
    const take = (out, field, value, urlField) => {
        if (value === undefined || value === null) return;
        const str = typeof value === 'string' ? value : JSON.stringify(value);
        if (str.length <= budget) { out[field] = value; budget -= str.length; return; }
        out.inlineCut = true;
        out[field] = typeof value === 'string' && budget > 0
            ? `${value.slice(0, budget)}\n…[cut here; full file at ${urlField}]`
            : `[too long to show inline; full file at ${urlField}]`;
        budget = 0;
    };
    return items.map((r) => {
        if (r.status !== 'OK') return drop({ sourceUrl: r.sourceUrl, title: r.title, status: r.status, error: r.error ?? r.note });
        const out = {
            sourceUrl: r.sourceUrl, title: r.title, podcastTitle: r.podcastTitle, publishedAt: r.publishedAt,
            status: r.status, language: r.language, textLanguage: r.task === 'translate' ? r.textLanguage : undefined,
            durationSeconds: r.durationSeconds, chargedMinutes: r.chargedMinutes,
            truncated: r.truncated || undefined, txtUrl: r.txtUrl, srtUrl: r.srtUrl, vttUrl: r.vttUrl,
        };
        if (format === 'srt') take(out, 'srt', r.srt, 'srtUrl');
        else if (format === 'vtt') take(out, 'vtt', r.vtt, 'vttUrl');
        else {
            take(out, 'text', r.text, 'txtUrl');
            if (format === 'json') take(out, 'segments', r.segments, 'srtUrl');
        }
        return drop(out);
    });
}

function drop(o) {
    for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === null) delete o[k];
    return o;
}
