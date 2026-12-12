import { CheckCircle2 } from "lucide-react";
import type { TestQuestion } from "@/lib/testQuestion";

export default function QuestionDetails({question,number}:{question:TestQuestion;number:number}) {
  return <div className="bg-slate-50 p-4 sm:p-6">
    <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Question {number}</p>
      <p className="mt-3 whitespace-pre-wrap break-words text-base leading-7 text-slate-900">{question.questionText}</p>
      {question.questionImage && <img src={question.questionImage} alt={`Question ${number} illustration`} className="mt-4 max-h-80 max-w-full rounded-lg object-contain"/>}
      <ol className="mt-5 space-y-2.5" aria-label="Answer options">
        {question.options.map((option,i)=><li key={i} className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${question.correctAnswer===i ? "border-teal-300 bg-teal-50" : "border-slate-200"}`}>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold text-slate-600 ring-1 ring-slate-200">{String.fromCharCode(65+i)}</span>
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{option}</span>
          {question.correctAnswer===i && <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-teal-800"><CheckCircle2 size={16} aria-hidden="true"/><span className="hidden sm:inline">Correct</span><span className="sr-only sm:hidden">Correct answer</span></span>}
        </li>)}
      </ol>
      <div className="mt-6 border-t border-slate-200 pt-5"><h3 className="text-sm font-semibold text-slate-900">Explanation</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-600">{question.explanation.text || "No explanation provided."}</p>{question.explanation.image && <img src={question.explanation.image} alt="Answer explanation illustration" className="mt-4 max-h-80 max-w-full rounded-lg object-contain"/>}</div>
    </div>
  </div>;
}
