const sharp = require('sharp');

async function questionBankPdfFixture() {
  const diagram = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="320"><rect width="900" height="320" fill="#f3f6f8"/><rect x="100" y="60" width="700" height="200" rx="20" fill="#d9e8ed" stroke="#357080" stroke-width="4"/><text x="450" y="180" font-family="sans-serif" font-size="32" text-anchor="middle" fill="#173f4c">Question image fixture</text></svg>')).png().toBuffer();
  const tall = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="900"><rect width="360" height="900" fill="#eef2f5"/><rect x="35" y="35" width="290" height="830" fill="white" stroke="#64748b" stroke-width="3"/><circle cx="180" cy="300" r="100" fill="#d5e7de"/><text x="180" y="600" font-family="sans-serif" font-size="22" text-anchor="middle">Explanation image</text></svg>')).png().toBuffer();
  const images = new Map([
    ['https://images.example.test/question.png', { data: diagram, width: 900, height: 320 }],
    ['https://images.example.test/explanation.png', { data: tall, width: 360, height: 900 }],
  ]);
  const questions = Array.from({ length: 12 }, (_, index) => ({
    id: `question-${index + 1}`,
    questionText: `Sample clinical question ${index + 1}: Which of the following is the most appropriate response?`,
    options: ['First response', 'Second response', 'Third response', 'Fourth response', 'Fifth response'],
    correctAnswer: index % 5,
    questionImage: index === 0 || index === 7 ? 'https://images.example.test/question.png' : '',
    explanation: { text: index === 3
      ? Array.from({ length: 40 }, (_, line) => `Explanation paragraph ${line + 1}. This deliberately long explanation checks natural page wrapping, clear margins, and that all information remains readable. Measurements: 6 mm, 25 µm, α and β, ± 2, ≤ 5, ≥ 3.`).join('\n\n') + '\nLONG_EXPLANATION_END'
      : `Explanation for question ${index + 1}. This is a layout fixture, with selectable text, punctuation, and medical symbols: α, β, µm, ±, ≤ and ≥.`,
      image: index === 1 || index === 8 ? 'https://images.example.test/explanation.png' : '' },
  }));
  return { title: 'FRCS Urology - Sample Question Bank', questions, images,
    loadImage: async url => { if (!images.has(url)) throw new Error('Missing fixture image'); return images.get(url); } };
}
module.exports = questionBankPdfFixture;
