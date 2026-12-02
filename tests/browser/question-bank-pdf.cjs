/* Local-only fixtures: no production bank, login, or PDF endpoint is contacted. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('../../../testing-zone/node_modules/puppeteer-core');
const makeFixture = require('../fixtures/question-bank-pdf.cjs');
const origin = process.env.QUESTION_BANK_TEST_ORIGIN || 'http://127.0.0.1:3037';
if (!['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) throw Error('Local origin only');
const fixturePath = path.resolve('app/pdf-export-check-local/[bankId]/page.tsx');
const fixtureSource = `"use client";
import { useEffect, useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebaseClient";
import BankQuestionsPage from "@/app/dashboard/content/questions/[bankId]/page";
export default function Fixture() {
  const [ready, setReady] = useState(false);
  useEffect(() => { void signInWithEmailAndPassword(auth, "admin@example.test", "fixture-password").then(() => setReady(true)); }, []);
  return ready ? <main className="p-6"><BankQuestionsPage /></main> : <p>Preparing local fixture</p>;
}`;

(async () => {
  if (fs.existsSync(fixturePath)) throw Error('Fixture already exists; refusing to overwrite it');
  fs.mkdirSync(path.dirname(fixturePath), { recursive: true });
  fs.writeFileSync(fixturePath, fixtureSource);
  const artifacts = path.resolve('.test-artifacts/question-bank-pdf');
  fs.mkdirSync(artifacts, { recursive: true });
  const downloads = fs.mkdtempSync(path.join(artifacts, 'downloads-'));
  const pdf = fs.readFileSync(path.join(artifacts, 'sample-paper.pdf'));
  const fixture = await makeFixture();
  const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath, headless: true, pipe: true, args: ['--no-sandbox'], timeout: 60000 });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const downloadClient = await browser.target().createCDPSession();
    await downloadClient.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });
    const completed = [];
    downloadClient.on('Browser.downloadProgress', event => { if (event.state === 'completed') completed.push(event.guid); });
    let mode = 'slow', exportCalls = 0, empty = false;
    const token = [Buffer.from('{"alg":"none"}').toString('base64url'), Buffer.from(JSON.stringify({ sub: 'pdf-admin', user_id: 'pdf-admin', email: 'admin@example.test', iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+3600, firebase: { sign_in_provider: 'password' } })).toString('base64url'), 'fixture'].join('.');
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      const json = (body, status = 200) => request.respond({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }, body: JSON.stringify(body) });
      if (url.hostname === 'identitytoolkit.googleapis.com') {
        if (url.pathname.endsWith('accounts:signInWithPassword')) return json({ localId: 'pdf-admin', email: 'admin@example.test', idToken: token, refreshToken: 'fixture-refresh', expiresIn: '3600', registered: true });
        if (url.pathname.endsWith('accounts:lookup')) return json({ users: [{ localId: 'pdf-admin', email: 'admin@example.test' }] });
        return json({});
      }
      if (url.pathname === '/api/question-banks/fixture/export') {
        exportCalls++;
        if (mode === 'failure') return json({ error: 'Question 2: the explanation image could not be included. Check its image URL and try again.' }, 422);
        const send = () => request.respond({ status: 200, contentType: 'application/pdf', headers: { 'content-disposition': 'attachment; filename="sample-question-bank.pdf"' }, body: pdf }).catch(() => {});
        if (mode === 'slow') { setTimeout(send, 6000); return; }
        return send();
      }
      if (url.pathname === '/api/question-banks/fixture') return json({ bank: { title: fixture.title, section: 'section1' } });
      if (url.pathname === '/api/questions') return json({ questions: empty ? [] : fixture.questions });
      if (fixture.images.has(request.url())) return request.respond({ status: 200, contentType: 'image/png', body: fixture.images.get(request.url()).data });
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) return request.abort();
      return request.continue();
    });
    const go = async () => {
      await page.goto(`${origin}/pdf-export-check-local/fixture`, { waitUntil: 'networkidle0', timeout: 120000 });
      await page.waitForSelector('h1');
    };
    const click = async label => page.$$eval('button', (buttons, label) => buttons.find(button => button.textContent.trim() === label)?.click(), label);
    const waitDownload = async count => {
      const deadline = Date.now() + 15000;
      while (completed.length < count && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
      assert.equal(completed.length, count, 'Browser completed the expected PDF downloads');
    };
    await page.setViewport({ width: 1280, height: 950 });
    await go();
    await click('Export to PDF');
    await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.textContent.includes('Creating PDF'));
    const firstMessage = await page.$eval('[role="status"]', element => element.textContent);
    await page.waitForFunction(first => document.querySelector('[role="status"]')?.textContent !== first, {}, firstMessage);
    assert.equal(exportCalls, 1);
    await page.screenshot({ path: path.join(artifacts, 'creating-pdf-desktop.png'), fullPage: true });
    await waitDownload(1);
    assert.deepEqual(fs.readFileSync(path.join(downloads, 'sample-question-bank.pdf')), pdf);
    await page.waitForFunction(() => document.body.textContent.includes('Your PDF is ready'));
    await click('Download again');
    await waitDownload(2);
    await click('Done');
    mode = 'failure';
    await page.setViewport({ width: 390, height: 844 });
    await click('Export to PDF');
    await page.waitForSelector('[role="alert"]');
    assert.match(await page.$eval('[role="alert"]', node => node.textContent), /Question 2/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(artifacts, 'pdf-error-mobile.png'), fullPage: true });
    mode = 'immediate';
    await click('Retry');
    await waitDownload(3);
    await click('Done');
    mode = 'slow';
    await click('Export to PDF');
    await page.waitForFunction(() => document.body.textContent.includes('Creating PDF'));
    await click('Cancel');
    assert.equal(await page.$('[role="dialog"]'), null);
    empty = true;
    await go();
    assert.equal(await page.$$eval('button', buttons => buttons.find(button => button.textContent.trim() === 'Export to PDF').disabled), true);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ automaticDownload: 'passed', rotatingMessages: 'passed', downloadAgain: 'passed', retry: 'passed', cancel: 'passed', emptyBank: 'disabled', mobileOverflow: 'none', browserErrors: 0, artifacts }));
  } finally {
    if (browser) await browser.close();
    fs.unlinkSync(fixturePath);
    fs.rmdirSync(path.dirname(fixturePath));
    fs.rmdirSync(path.dirname(path.dirname(fixturePath)));
    // Webpack's dev type generator can retain a removed fixture page.
    for (const root of ['.next/dev/types/app', '.next/types/app']) {
      const generated = path.resolve(root, 'pdf-export-check-local/[bankId]/page.ts');
      if (fs.existsSync(generated)) fs.unlinkSync(generated);
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
