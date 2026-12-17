// HTML -> PDF on the server. Chromium is heavy, so every path here is guarded:
// if the browser cannot start (memory, missing binary) the caller falls back to
// the print-ready HTML and the student is told, never handed an empty file.
'use strict';

let browserPromise = null;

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

/* returns a Buffer with a real PDF, or throws */
async function htmlToPdf(html) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: 'load', timeout: 20000 });
    const buf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '20mm', bottom: '22mm', left: '18mm', right: '18mm' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;font-size:10px;color:#777;text-align:center;font-family:sans-serif">صفحة <span class="pageNumber"></span> من <span class="totalPages"></span></div>'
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
