const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const { NextRequest, NextResponse } = require('next/server');
const loader = require('./helpers/load-server-module.cjs');
const makeFixture = require('./fixtures/question-bank-pdf.cjs');

test('renders a multipage paper with images, Unicode fonts, and a valid PDF download', async () => {
  const fixture = await makeFixture();
  const { createQuestionBankPdf } = loader()('lib/server/questionBankPdf.ts');
  const pdf = await createQuestionBankPdf(fixture.title, fixture.questions, { loadImage: fixture.loadImage });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok((pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length > 3);
  assert.ok((pdf.toString('latin1').match(/\/Subtype \/Image\b/g) || []).length >= 2);
  const artifacts = path.resolve('.test-artifacts/question-bank-pdf');
  fs.mkdirSync(artifacts, { recursive: true });
  fs.writeFileSync(path.join(artifacts, 'sample-paper.pdf'), pdf);
});

test('refuses empty banks and identifies images that cannot be included', async () => {
  const { createQuestionBankPdf } = loader()('lib/server/questionBankPdf.ts');
  await assert.rejects(() => createQuestionBankPdf('Empty', []), /no questions/);
  await assert.rejects(() => createQuestionBankPdf('Broken', [{ questionText: 'Question', options: ['A'], correctAnswer: 0, questionImage: 'https://missing.example.test/image.png' }],
    { loadImage: async () => { throw Error('network failure'); } }), /Question 1: the question image/);
});

test('filename cannot add headers or path segments', () => {
  const { questionBankPdfFilename } = loader()('lib/server/questionBankPdf.ts');
  assert.equal(questionBankPdfFilename('Renal & Stone Bank'), 'renal-stone-bank.pdf');
  assert.equal(questionBankPdfFilename('../../\r\n"Bad: Name'), 'bad-name.pdf');
  assert.equal(questionBankPdfFilename('???'), 'question-bank.pdf');
});

test('image URLs reject private, mapped, reserved, and credential-bearing destinations', () => {
  const { parsePdfImageUrl, isPublicImageAddress } = loader()('lib/server/questionBankPdfImages.ts');
  for (const url of ['http://example.com/a.png', 'https://localhost/a.png', 'https://127.0.0.1/a.png',
    'https://2130706433/a.png', 'https://169.254.169.254/latest/meta-data', 'https://10.0.0.1/a.png',
    'https://[::1]/a.png', 'https://[::ffff:169.254.169.254]/a.png', 'https://user:password@example.com/a.png', 'https://example.com:8443/a.png']) {
    assert.throws(() => parsePdfImageUrl(url));
  }
  for (const ip of ['100.64.0.1', '192.168.1.1', '198.18.0.1', '224.0.0.1', '2001:db8::1', 'fc00::1']) assert.equal(isPublicImageAddress(ip), false);
  assert.equal(isPublicImageAddress('8.8.8.8'), true);
  assert.equal(isPublicImageAddress('2606:4700:4700::1111'), true);
});

test('Cloudinary HEIC and HEIF originals use bounded PNG delivery for PDF conversion', () => {
  const { questionBankPdfImageDeliveryUrl: delivery } = loader()('lib/server/questionBankPdfImages.ts');
  assert.equal(delivery('https://res.cloudinary.com/demo/image/upload/v123/questions/photo.heic'),
    'https://res.cloudinary.com/demo/image/upload/c_limit,w_1600,h_1800,f_png/v123/questions/photo.heic');
  assert.equal(delivery('https://res.cloudinary.com/demo/image/upload/f_auto,w_800/v123/questions/photo.HEIF?download=1'),
    'https://res.cloudinary.com/demo/image/upload/f_auto,w_800/c_limit,w_1600,h_1800,f_png/v123/questions/photo.HEIF?download=1');
  for (const url of ['https://res.cloudinary.com/demo/image/upload/v123/photo.png',
    'https://res.cloudinary.com/demo/image/upload/v123/photo.jpg', 'https://images.example.test/photo.heic',
    'https://res.cloudinary.com/demo/image/upload/s--signature--/v123/photo.heic']) {
    assert.equal(delivery(url), url);
  }
});

test('DNS addresses are validated before a request and pinned for the actual HTTPS connection', async () => {
  const sharp = require('sharp');
  const png = await sharp({ create: { width: 20, height: 40, channels: 3, background: '#ffffff' } }).png().toBuffer();
  let calls = 0;
  const load = loader({ 'node:dns/promises': { lookup: async () => [{ address: '8.8.8.8', family: 4 }] },
    'node:https': { request: (_url, options, onResponse) => {
      calls++;
      options.lookup('example.test', { all: true }, (error, addresses) => { assert.equal(error, null); assert.equal(addresses[0].address, '8.8.8.8'); });
      const req = new EventEmitter();
      req.end = () => { const response = Readable.from([png]); response.statusCode = 200; response.headers = {}; onResponse(response); };
      return req;
    } },
  });
  const image = await load('lib/server/questionBankPdfImages.ts').loadQuestionBankPdfImage('https://example.test/image', AbortSignal.timeout(5000));
  assert.equal(image.width, 20); assert.equal(image.height, 40); assert.equal(calls, 1);
  const blocked = loader({ 'node:dns/promises': { lookup: async () => [{ address: '127.0.0.1', family: 4 }] } });
  await assert.rejects(() => blocked('lib/server/questionBankPdfImages.ts').loadQuestionBankPdfImage('https://example.test/image', AbortSignal.timeout(5000)), /public HTTPS/);
});

test('redirects are validated again before accessing their destination', async () => {
  let calls = 0;
  const load = loader({ 'node:dns/promises': { lookup: async () => [{ address: '8.8.8.8', family: 4 }] },
    'node:https': { request: (_url, _options, onResponse) => {
      calls++; const req = new EventEmitter(); req.end = () => {
        const response = Readable.from([]); response.statusCode = 302; response.headers = { location: 'https://169.254.169.254/image' }; onResponse(response);
      }; return req;
    } },
  });
  await assert.rejects(() => load('lib/server/questionBankPdfImages.ts').loadQuestionBankPdfImage('https://example.test/image', AbortSignal.timeout(5000)));
  assert.equal(calls, 1);
});

test('malformed image redirects fail the export without escaping the request handler', async () => {
  const load = loader({ 'node:dns/promises': { lookup: async () => [{ address: '8.8.8.8', family: 4 }] },
    'node:https': { request: (_url, _options, onResponse) => {
      const req = new EventEmitter(); req.end = () => queueMicrotask(() => {
        const response = Readable.from([]); response.statusCode = 302; response.headers = { location: 'https://[' }; onResponse(response);
      }); return req;
    } },
  });
  await assert.rejects(() => load('lib/server/questionBankPdfImages.ts').loadQuestionBankPdfImage('https://example.test/image', AbortSignal.timeout(5000)));
});

function routeFixture({ unauthorized = false, exists = true, questions = [] } = {}) {
  const calls = [];
  const query = { where: (...args) => { calls.push(args); return query; }, orderBy: (...args) => { calls.push(args); return query; },
    get: async () => ({ docs: questions.map(question => ({ data: () => question })) }) };
  const load = loader({ '@/lib/server/adminAccess': { requireAdminSession: async () => ({ response: unauthorized ? NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) : null }) },
    '@/lib/firebaseAdmin': { getAdminDb: () => ({ collection: name => {
      calls.push(['collection', name]);
      return name === 'questionBanks' ? { doc: () => ({ get: async () => ({ exists, data: () => ({ title: 'Renal & Stones' }) }) }) } : query;
    } }) },
  });
  return { route: load('app/api/question-banks/[id]/export/route.ts'), calls };
}
const request = () => new NextRequest('https://urologics.co.uk/api/question-banks/bank/export');
const params = { params: Promise.resolve({ id: 'bank' }) };

test('export requires admin authorization before reading any bank data', async () => {
  const f = routeFixture({ unauthorized: true });
  assert.equal((await f.route.GET(request(), params)).status, 401);
  assert.equal(f.calls.length, 0);
});

test('missing and empty banks give actionable responses without a PDF', async () => {
  assert.equal((await routeFixture({ exists: false }).route.GET(request(), params)).status, 404);
  const response = await routeFixture().route.GET(request(), params);
  assert.equal(response.status, 400); assert.match((await response.json()).error, /no questions/);
});

test('authenticated export includes active saved questions in display order and sends private attachment headers', async () => {
  const f = routeFixture({ questions: [{ questionText: 'Saved question', options: ['First', 'Second'], correctAnswer: 1 }] });
  const response = await f.route.GET(request(), params);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.match(response.headers.get('content-disposition'), /attachment; filename="renal-stones.pdf"/);
  assert.match(response.headers.get('cache-control'), /private, no-store/);
  assert.deepEqual(f.calls.filter(call => call[0] !== 'collection'), [['bankId', '==', 'bank'], ['isActive', '==', true], ['createdAt', 'desc']]);
  assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
});
