/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('../../../testing-zone/node_modules/puppeteer-core');

const origin = process.env.CMS_TEST_ORIGIN || 'http://127.0.0.1:3025';
if (!['localhost','127.0.0.1'].includes(new URL(origin).hostname)) throw new Error('Local server required.');
const fixturePath = path.resolve('app/auth-navigation-preview/page.tsx');
const fixture = 'import { LandingHeader } from "@/components/landing-page/Header";\nexport default function Preview() { return <main><LandingHeader /><div className="h-screen bg-white" /></main>; }\n';

(async () => {
  if (fs.existsSync(fixturePath)) throw new Error('Preview route already exists.');
  const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
  const browser = await puppeteer.launch({ executablePath, headless: true, timeout: 60000 });
  try {
    fs.mkdirSync(path.dirname(fixturePath),{recursive:true});
    fs.writeFileSync(fixturePath,fixture);
    const artifacts = path.resolve('.test-artifacts/auth-navigation');
    fs.mkdirSync(artifacts,{recursive:true});
    for (const [width, height] of [[1366,900],[390,844],[320,568]]) {
      const page = await browser.newPage();
      const errors = [], documents = [];
      page.on('pageerror',error => { errors.push(error.message); console.error('Browser error:', error.message); });
      await page.setViewport({width,height});
      await page.setRequestInterception(true);
      page.on('request',request => {
        const url = new URL(request.url());
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(url);
        if (url.pathname.includes('/api/')) return request.respond({status:200,contentType:'application/json',body:JSON.stringify({countries:[{label:'United Kingdom (+44)',value:'United Kingdom-+44'}]})});
        if (!['localhost','127.0.0.1'].includes(url.hostname) && !url.protocol.startsWith('data')) return request.abort();
        return request.continue();
      });
      async function checkPages() {
        const fields = new Set();
        const nav = 'nav[aria-label="Form pages"]';
        for (let index = 0; index < 20; index++) {
          const state = await page.$eval('main section', section => {
            const frame = section.firstElementChild.getBoundingClientRect();
            const visible = [...section.querySelectorAll('[data-form-item]')].filter(item => item.getClientRects().length);
            return {
              fits: visible.every(item => {
                const box = item.getBoundingClientRect();
                return box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1;
              }),
              overflow: section.scrollHeight - section.clientHeight,
              ids: [...section.querySelectorAll('input, select')].filter(el => el.offsetHeight).map(el => el.id),
              more: [...section.querySelectorAll('nav button')].some(button => button.textContent === 'Next' && button.offsetHeight && !button.disabled),
            };
          });
          assert.ok(state.fits, 'All items on this page fit above the navigation');
          assert.equal(state.overflow, 0);
          for (const id of state.ids) fields.add(id);
          if (!state.more) return fields;
          await page.click(nav + ' button:last-child');
        }
        assert.fail('Form pagination did not reach the last page');
      }
      async function openFromHeader(mode) {
        console.log(`Checking ${width}px ${mode} navigation`);
        await page.goto(`${origin}/auth-navigation-preview`,{waitUntil:'networkidle0',timeout:120000});
        await page.waitForFunction(() => document.querySelector('[aria-label="Toggle menu"]'));
        if (width<768) await page.click('[aria-label="Toggle menu"]');
        await Promise.all([
          page.waitForNavigation({waitUntil:'networkidle0',timeout:120000}),
          page.$$eval(`a[href="/login?mode=${mode}"]`,nodes => nodes.find(node => node.getClientRects().length>0).click()),
        ]);
        await page.waitForFunction(expected => location.pathname === '/login' && new URL(location.href).searchParams.get('mode') === expected, {}, mode);
        await page.waitForSelector(mode === 'login' ? '#login-password' : '#signup-name');
        assert.equal(new URL(page.url()).searchParams.get('mode'),mode);
        assert.ok(documents.some(url => url.pathname==='/login' && url.searchParams.get('mode')===mode),'Account link requests a complete fresh document');
        const logo = await page.waitForSelector('img[alt="Urologics — Dr Ankit Goel"]' + (width < 768 ? '[sizes="64px"]' : ':not([sizes="64px"])'), {visible:true});
        assert.ok((await logo.evaluate(img => img.getAttribute('srcset'))).includes('urologics-login-hd.webp'));
        const close = await page.$eval('a[aria-label="Close and return to homepage"]', link => {
          const rect = link.getBoundingClientRect();
          return {width:rect.width, height:rect.height, rightGap:innerWidth-rect.right, top:rect.top, href:link.pathname};
        });
        assert.ok(close.width >= 44 && close.height >= 44 && close.rightGap <= 16 && close.top <= 16);
        assert.equal(close.href, '/');
        const layout = await page.$eval('main section', section => {
          const rect = section.getBoundingClientRect();
          return {
            left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
            formOverflows: section.scrollHeight > section.clientHeight,
            documentWidth: document.documentElement.scrollWidth,
            documentHeight: document.documentElement.scrollHeight,
          };
        });
        assert.equal(layout.documentWidth, width);
        assert.equal(layout.documentHeight, height);
        assert.equal(layout.top, 0);
        assert.equal(layout.right, width);
        assert.equal(layout.bottom, height);
        assert.equal(layout.left === 0, width < 768);
        assert.equal(layout.formOverflows, false);
        if (mode === 'signup') {
          assert.equal((await checkPages()).size, 7);
          if (width === 320) {
            await page.click('form button[type="submit"]');
            await page.waitForFunction(() => document.activeElement?.id === 'signup-name');
            assert.equal((await checkPages()).size, 7);
          }
        }
      }
      await openFromHeader('login');
      assert.ok(await page.$('#login-password'));
      await page.screenshot({path:path.join(artifacts,`login-${width}.png`),fullPage:true});
      await openFromHeader('signup');
      assert.ok(await page.$('#signup-name'));
      console.log('Switching signup panel to login');
      await page.waitForFunction(() => [...document.querySelectorAll('button')].some(node => node.textContent.trim() === 'Sign in' && Object.keys(node).some(key => key.startsWith('__reactProps'))), {timeout:120000});
      await page.$$eval('button[type="button"]',nodes=>nodes.find(node=>node.textContent.trim()==='Sign in').click());
      await page.waitForFunction(() => new URL(location.href).searchParams.get('mode') === 'login');
      assert.equal(new URL(page.url()).searchParams.get('mode'),'login');
      await page.reload({waitUntil:'networkidle0'}); assert.ok(await page.$('#login-password'));
      if (width === 320) {
        await page.focus('#login-password');
        await page.setViewport({width, height: 300});
        await page.waitForFunction(() => document.querySelector('main').clientHeight === 300);
        await page.addStyleTag({content: 'html { font-size: 200% }'});
        await page.waitForSelector('nav[aria-label="Form pages"]', {visible:true});
        const back = await page.$('nav[aria-label="Form pages"] button:first-child');
        while (!await back.evaluate(button => button.disabled)) await back.click();
        assert.equal((await checkPages()).size, 2);
        assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), 300);
        await page.setViewport({width,height});
      }
      await page.goto(`${origin}/login?next=%2Fweb%2Fcourses`,{waitUntil:'networkidle0'});
      const canonical=new URL(page.url());
      assert.equal(canonical.searchParams.get('mode'),'login');
      assert.equal(canonical.searchParams.get('next'),'/web/courses');
      await page.click('a[aria-label="Close and return to homepage"]');
      await page.waitForFunction(() => location.pathname === '/');
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log('Verified no-scroll sign-in and signup, paginated validation, enlarged text, mode switching, and return paths.');
  } finally {
    await browser.close();
    if (fs.existsSync(fixturePath) && fs.readFileSync(fixturePath,'utf8')===fixture) fs.unlinkSync(fixturePath);
    const generated=path.resolve('.next/dev/types/app/auth-navigation-preview/page.ts');
    if (fs.existsSync(generated)) fs.unlinkSync(generated);
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
