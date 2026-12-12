import { getAdminDb } from "@/lib/firebaseAdmin";
import { normalizeTestQuestion } from "@/lib/testQuestion";

function uniqueIds(value: unknown) {
  return Array.isArray(value) ? [...new Set(value.filter((v):v is string => typeof v === "string" && !!v && !v.includes("/")))] : [];
}
export async function loadTestQuestions(quiz: Record<string, unknown>, strict = false) {
  const db = getAdminDb();
  const ids = uniqueIds(quiz.questionIds);
  // Explicit selections are authoritative: exporting entire banks would include
  // questions that are not part of this test. Preserve the selected order.
  if (ids.length) {
    const docs: FirebaseFirestore.DocumentSnapshot[] = [];
    for (let i=0; i<ids.length; i+=100) docs.push(...await db.getAll(...ids.slice(i,i+100).map(id => db.collection("questions").doc(id))));
    if (strict && docs.some(d => !d.exists)) throw new Error("Some selected questions were deleted. Update the test before exporting.");
    return docs.filter(d => d.exists).map(d => normalizeTestQuestion(d.id,d.data()!));
  }
  const banks = uniqueIds(quiz.bankIds);
  const docs = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  for (let i=0;i<banks.length;i+=30) {
    const page = await db.collection("questions").where("bankId","in",banks.slice(i,i+30)).where("isActive","==",true).get();
    for (const doc of page.docs) docs.set(doc.id,doc);
  }
  return [...docs.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(d => normalizeTestQuestion(d.id,d.data()));
}
