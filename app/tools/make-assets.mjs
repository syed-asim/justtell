/** Draws the app's icons and makes the alarm sound. Run again after changing the logo: node tools/make-assets.mjs */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = new URL('../assets/', import.meta.url);

const mark = (fill, tick) => `<path d="M16 21a6 6 0 0 1 6-6h20a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6H31l-8.2 6.6c-.7.6-1.8.1-1.8-.8V41a6 6 0 0 1-5-6Z" fill="${fill}"/><path d="m25 28.2 4.4 4.3 9.4-9.3" fill="none" stroke="${tick}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const svg = (body, view = '0 0 64 64') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">${body}</svg>`;
const blue = '#3150e6';
const images = {
  'icon.png': [1024, svg(`<rect width="64" height="64" fill="${blue}"/><g transform="translate(0 .8)">${mark('#fff', blue)}</g>`)],
  'android-icon.png': [1024, svg(`<g transform="translate(9.6 10.2) scale(.7)">${mark('#fff', blue)}</g>`)],
  // One colour: the tick is cut out of the bubble.
  'android-icon-mono.png': [1024, svg(`<mask id="m">${mark('#fff', '#000')}</mask><g transform="translate(9.6 10.2) scale(.7)"><rect width="64" height="64" fill="#fff" mask="url(#m)"/></g>`)],
  'notification-icon.png': [96, svg(`<mask id="m">${mark('#fff', '#000')}</mask><rect width="64" height="64" fill="#fff" mask="url(#m)"/>`, '12 11 40 40')],
  'splash-icon.png': [512, svg(`<rect width="64" height="64" rx="16" fill="${blue}"/>${mark('#fff', blue)}`)],
  'favicon.png': [64, svg(`<rect width="64" height="64" rx="16" fill="${blue}"/>${mark('#fff', blue)}`)],
};
const browser = await chromium.launch();
for (const [name, [size, code]] of Object.entries(images)) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${code}`);
  await page.screenshot({ path: new URL(name, out).pathname, omitBackground: true });
  await page.close();
}
await browser.close();

// 24 seconds of a rising two-note chime: phones stop notification sounds after 30.
const rate = 22_050; const seconds = 24; const samples = new Int16Array(rate * seconds);
const note = (at, hz, loud) => {
  const start = Math.floor(at * rate);
  for (let i = 0; i < rate * 0.55 && start + i < samples.length; i++) {
    const t = i / rate; const shape = Math.min(1, t / 0.008) * Math.exp(-t * 5.5);
    const wave = Math.sin(2 * Math.PI * hz * t) + 0.35 * Math.sin(4 * Math.PI * hz * t) + 0.12 * Math.sin(6 * Math.PI * hz * t);
    samples[start + i] = Math.max(-32000, Math.min(32000, samples[start + i] + wave * shape * loud * 17000));
  }
};
for (let bar = 0; bar < seconds; bar += 1.6) {
  const loud = Math.min(1, 0.45 + bar / 12);
  [[0, 880], [0.18, 1108.7], [0.36, 1318.5], [0.72, 1108.7], [0.9, 1318.5]].forEach(([t, hz]) => note(bar + t, hz, loud));
}
const head = Buffer.alloc(44); const bytes = samples.byteLength;
head.write('RIFF', 0); head.writeUInt32LE(36 + bytes, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(bytes, 40);
writeFileSync(new URL('alarm.wav', out), Buffer.concat([head, Buffer.from(samples.buffer)]));
