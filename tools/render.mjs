// Renders the film. Needs Node 22+, ffmpeg and Google Chrome.
//   node tools/render.mjs <source-folder> still <seconds> <wide|tall> <out.jpg>
//   node tools/render.mjs <source-folder> film <wide|tall> <audio> <out.mp4>
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, normalize } from 'node:path';

const FPS = 24;
const [src, mode, ...rest] = process.argv.slice(2);
const here = import.meta.dirname;
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@500;600;700&display=block"><body>.<script src="/comp.js"></script>`;
const server = createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  try {
    if (path === '/') return r.setHeader('content-type', 'text/html').end(page);
    const file = path === '/comp.js' ? join(here, 'comp.js') : path.startsWith('/src/') ? join(resolve(src), path.slice(5)) : null;
    r.end(await readFile(file));
  } catch { r.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise(ok => server.once('listening', ok));

const profile = await mkdtemp(join(tmpdir(), 'blue-ticks-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise(ok => chrome.stderr.on('data', d => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) ok(m[1]); }));
const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?http://127.0.0.1:${server.address().port}/`, { method: 'PUT' })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise(ok => ws.addEventListener('open', ok));
let id = 0; const waiting = new Map();
ws.addEventListener('message', m => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); waiting.delete(d.id); });
const run = expression => new Promise((ok, no) => {
  waiting.set(++id, d => d.result?.exceptionDetails ? no(new Error(d.result.exceptionDetails.exception?.description)) : ok(d.result.result.value));
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
});
const shoot = async (f, tall) => Buffer.from(await run(`frame(${f}, ${tall})`), 'base64');

try {
  while (!(await run('typeof frame === "function" && document.readyState === "complete"'))) await new Promise(r => setTimeout(r, 50));
  if (mode === 'still') {
    const [sec, shape, out] = rest;
    await writeFile(out, await shoot(Math.round(sec * FPS), shape === 'tall'));
  } else {
    const [shape, audio, out] = rest, tall = shape === 'tall', frames = (tall ? 15 : 30) * FPS;
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', FPS, '-c:v', 'mjpeg', '-i', '-', '-i', audio,
      '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart', '-t', frames / FPS, out].map(String), { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let f = 0; f < frames; f++) {
      if (!ff.stdin.write(await shoot(f, tall))) await new Promise(ok => ff.stdin.once('drain', ok));
      if (f % 120 === 0) console.log(`${shape} ${f}/${frames}`);
    }
    ff.stdin.end();
    const code = await new Promise(ok => ff.once('close', ok));
    if (code) throw new Error(`ffmpeg exited with ${code}`);
  }
} finally {
  ws.close(); server.close(); chrome.kill();
  await new Promise(ok => chrome.once('close', ok));
  await rm(profile, { recursive: true, force: true });
}
