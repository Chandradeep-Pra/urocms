export type TestQuestion = {
  id: string;
  questionText: string;
  questionImage?: string;
  options: string[];
  correctAnswer: number;
  explanation: {text?: string; image?: string};
};
export function normalizeTestQuestion(id: string, data: Record<string, unknown>): TestQuestion {
  const options = Array.isArray(data.options) ? data.options.map(String) : [];
  const raw = data.correctAnswer;
  let answer = typeof raw === "number" ? raw : typeof raw === "string" ? options.indexOf(raw) : -1;
  if (answer < 0 && typeof raw === "string" && /^[A-Z]$/.test(raw)) answer = raw.charCodeAt(0) - 65;
  if (answer < 0 && typeof raw === "string" && /^\d+$/.test(raw)) answer = Number(raw);
  if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) answer = -1;
  const explanation = data.explanation;
  return {id, questionText:String(data.questionText || ""), questionImage:typeof data.questionImage === "string" ? data.questionImage : undefined,
    options, correctAnswer:answer, explanation:typeof explanation === "string" ? {text:explanation} : explanation && typeof explanation === "object" ? {
      text:typeof (explanation as {text?:unknown}).text === "string" ? (explanation as {text:string}).text : undefined,
      image:typeof (explanation as {image?:unknown}).image === "string" ? (explanation as {image:string}).image : undefined,
    } : {}};
}
