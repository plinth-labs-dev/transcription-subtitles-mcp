// Local stand-in for the Apify API used by the tests.
import http from 'node:http';

const LONG = 'word '.repeat(12_000); // 60k chars, over the inline cap
export const ROWS = [
    { sourceUrl: 'https://x.com/a.mp3', status: 'OK', title: 'a.mp3', language: 'en', durationSeconds: 11.1, chargedMinutes: 1,
        text: 'Ask not what your country can do for you.', segments: [{ start: 0, end: 3.2, text: 'Ask not what your country can do for you.' }],
        srt: '1\n00:00:00,000 --> 00:00:03,200\nAsk not what your country can do for you.\n', vtt: 'WEBVTT\n\n00:00.000 --> 00:03.200\nAsk not what your country can do for you.\n',
        txtUrl: 'https://kv/a.txt', srtUrl: 'https://kv/a.srt', vttUrl: 'https://kv/a.vtt', words: [{ w: 'Ask' }] },
    { sourceUrl: 'https://x.com/long.mp3', status: 'OK', title: 'long.mp3', language: 'en', durationSeconds: 3600, chargedMinutes: 60,
        text: LONG, srt: LONG, segments: [{ start: 0, end: 3600, text: LONG }], txtUrl: 'https://kv/l.txt', srtUrl: 'https://kv/l.srt', vttUrl: 'https://kv/l.vtt' },
    { sourceUrl: 'https://video.example.com/watch?v=1', status: 'UNSUPPORTED_SOURCE', error: 'Links to streaming or social-media platforms aren\'t supported.' },
    { sourceUrl: 'https://x.com/es.mp3', status: 'OK', task: 'translate', title: 'es.mp3', language: 'es', textLanguage: 'en', durationSeconds: 23, chargedMinutes: 1,
        text: 'Hello everyone and welcome to today\'s program.', txtUrl: 'https://kv/e.txt', srtUrl: 'https://kv/e.srt', vttUrl: 'https://kv/e.vtt' },
    { sourceUrl: 'https://x.com/silent.mp3', status: 'NO_SPEECH', error: 'No speech found.' },
];

export function startMock() {
    const calls = [];
    let polls = 0;
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
            calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
            const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
            if (req.headers.authorization !== 'Bearer good') return send(401, { error: { type: 'user-or-token-not-found', message: 'User was not found or authentication token is not valid' } });
            if (req.method === 'POST' && req.url.startsWith('/v2/acts/plinth-labs~audio-transcription-subtitle-generator/runs')) return send(201, { data: { id: 'run1', status: 'RUNNING', defaultDatasetId: 'ds1' } });
            if (req.url.startsWith('/v2/actor-runs/run1')) { polls++; return send(200, { data: { id: 'run1', status: polls > 1 ? 'SUCCEEDED' : 'RUNNING', defaultDatasetId: 'ds1' } }); }
            if (req.url.startsWith('/v2/datasets/ds1/items')) return send(200, ROWS);
            send(404, { error: { message: 'not found' } });
        });
    });
    return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, calls, base: `http://127.0.0.1:${server.address().port}` })));
}
