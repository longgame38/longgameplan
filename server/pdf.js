// HTML -> PDF on the server. Chromium is heavy, so every path here is guarded:
// if the browser cannot start (memory, missing binary) the caller falls back to
// the print-ready HTML and the student is told, never handed an empty file.
//
// The server image has no Arabic fonts, so the Arabic faces are fetched once and
// inlined as data URIs; without them every Arabic glyph prints as an empty box.
'use strict';

let browserPromise = null;
let fontCssPromise = null;

const AR_RANGE = 'U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFF';
const LAT_RANGE = 'U+0000-024F,U+2000-206F,U+20AC';
const FONTS = [
  { weight: 400, range: AR_RANGE, url: 'https://cdn.jsdelivr.net/npm/@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2' },
  { weight: 700, range: AR_RANGE, url: 'https://cdn.jsdelivr.net/npm/@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-700-normal.woff2' },
  { weight: 400, range: LAT_RANGE, url: 'https://cdn.jsdelivr.net/npm/@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-latin-400-normal.woff2' }
];

function fetchFont(url) {
  return new Promise(function (resolve, reject) {
    const https = require('https');
    const req = https.get(url, { timeout: 15000 }, function (res) {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('font http ' + res.statusCode)); }
      const parts = [];
      res.on('data', function (c) { parts.push(c); });
      res.on('end', function () { resolve(Buffer.concat(parts)); });
    });
    req.on('timeout', function () { req.destroy(new Error('font timeout')); });
    req.on('error', reject);
  });
}

async function fontCss() {
  if (!fontCssPromise) {
    fontCssPromise = (async function () {
      const out = [];
      for (const f of FONTS) {
        try {
          const buf = await fetchFont(f.url);
          if (!buf || buf.length < 3000) throw new Error('font too small');
          out.push('@font-face{font-family:"Noto Naskh Arabic";font-style:normal;font-weight:'
            + f.weight + ';font-display:block;src:url(data:font/woff2;base64,'
            + buf.toString('base64') + ') format("woff2");unicode-range:' + f.range + '}');
        } catch (e) {
          console.error('[pdf] font failed %s %s', f.url.slice(-40), String((e && e.message) || e).slice(0, 120));
        }
      }
      if (!out.length) { fontCssPromise = null; throw new Error('no-arabic-font'); }
      return out.join('\n');
    })().catch(function (e) { fontCssPromise = null; throw e; });
  }
  return fontCssPromise;
}

async function launch() {
  const chromium = require('@sparticuz/chromium');
  const puppeteer = require('puppeteer-core');
  const execPath = await chromium.executablePath();
  return puppeteer.launch({
    args: chromium.args,
    defaultViewport: { width: 900, height: 1200 },
    executablePath: execPath,
    headless: true
  });
}

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = launch().catch(function (e) {
      browserPromise = null;
      throw e;
    });
  }
  return browserPromise;
}

async function closeBrowser() {
  if (!browserPromise) return;
  try { const b = await browserPromise; await b.close(); } catch (e) {}
  browserPromise = null;
}

function withFonts(html, css) {
  // the export doc carries its own print footer (@page bottom-center). Chromium
  // prints our numbered footer as well, so the doc's one would show twice.
  const clean = String(html).replace(/@page\s*\{[^{}]*\{[^{}]*\}[^{}]*\}/g, '');
  const tag = '<style>' + css + '</style>';
  if (/<\/head>/i.test(clean)) return clean.replace(/<\/head>/i, tag + '</head>');
  return tag + clean;
}

/* returns a Buffer with a real PDF, or throws */
async function htmlToPdf(html) {
  const css = await fontCss();
  const doc = withFonts(html, css);
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(doc, { waitUntil: 'load', timeout: 25000 });
    try {
      await page.evaluate(function () { return document.fonts ? document.fonts.ready : true; });
    } catch (e) {}
    const footer = '<style>@font-face{font-family:"Noto Naskh Arabic";src:url(data:font/woff2;base64,'
      + (css.match(/base64,([A-Za-z0-9+\/=]+)/) || ['', ''])[1] + ') format("woff2")}'
      + 'div{width:100%;font-size:10px;color:#777;text-align:center;font-family:"Noto Naskh Arabic",serif}</style>'
      + '<div>صفحة <span class="pageNumber"></span> من <span class="totalPages"></span></div>';
    const buf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '20mm', bottom: '22mm', left: '18mm', right: '18mm' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: footer
    });
    if (!buf || buf.length < 2000) throw new Error('pdf too small: ' + (buf ? buf.length : 0));
    return buf;
  } finally {
    try { await page.close(); } catch (e) {}
  }
}

function available() {
  try {
    require.resolve('puppeteer-core');
    require.resolve('@sparticuz/chromium');
    return true;
  } catch (e) { return false; }
}

module.exports = { htmlToPdf, available, closeBrowser };
