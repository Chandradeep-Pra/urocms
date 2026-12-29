const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");

function load(file, mocks = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const out = {};
  new Function("exports", "require", js)(out, name => mocks[name] ?? require(name));
  return out;
}

const categories = load("lib/assessmentCategory.ts");
test("each card menu offers only the two other destinations", () => {
  const { AssessmentMenu } = load("components/dashboard/AssessmentMenu.tsx", {
    react: { useState: () => [false, () => {}] },
    "lucide-react": {}, sonner: {}, "@/lib/client/adminApi": {},
    "@/lib/assessmentCategory": categories, "@/components/ui/button": {},
    "@/components/ui/dropdown-menu": { DropdownMenuItem: "menuitem" },
  });
  for (const [type, label] of Object.entries(categories.assessmentLabels)) {
    const menu = AssessmentMenu({item:{id:"a",title:"Test",type}});
    const choices = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      if (node.type === "menuitem" && typeof node.props.children === "string") choices.push(node.props.children);
      visit(node.props.children);
    }
    visit(menu);
    assert.deepEqual(choices, Object.values(categories.assessmentLabels).filter(value => value !== label));
  }
});

test("moves require admin access and only update the category on the selected record", async () => {
  const writes = [];
  let authorized = false;
  const { PATCH } = load("app/api/assessments/[id]/category/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/assessmentCategory": categories,
    "@/lib/server/adminAccess": {requireAdminSession: () => authorized ? {} : {response:new Response(null,{status:403})}},
    "@/lib/firebaseAdmin": {getAdminDb:()=>({collection:source=>({doc:id=>({update:data=>writes.push({source,id,data})})})})},
  });
  const move = (source, category) => PATCH({json:async()=>({source,category,attempts:[],type:"chapter"})},
    {params: Promise.resolve({id:"item"})});
  assert.equal((await move("mocks","chapter")).status,403);
  authorized = true;
  assert.equal((await move("courses","mock")).status,400);
  assert.equal((await move("mocks","invalid")).status,400);
  for (const source of ["quizzes","mocks"]) {
    assert.equal((await move(source,"chapter")).status,200);
    assert.deepEqual(writes.pop(), {source,id:"item",data:{category:"chapter"}});
  }
  assert.equal(writes.length,0);
});
test("legacy chapter titles group without mutating the stored type", () => {
  for (const title of ["Chapter Wise Test", "FRCS CHAPTER-WISE", "Chapterwise 1", "Chapter_wise"]) {
    const row = Object.freeze({ title, type: "grand-mock" });
    assert.equal(categories.assessmentCategory(row), "chapter");
    assert.equal(categories.assessmentCategory({ ...row, category: "mock" }), "mock");
  }
  assert.equal(categories.assessmentCategory({type:"mock", questionCount:120}), "mock");
  assert.equal(categories.assessmentCategory({type:"grand-mock", questionCount:10}), "grand-mock");
});

test("chapter scheduling and edits preserve existing attachment keys and attempts", async () => {
  const original = {type:"grand-mock", quizId:"q", title:"Chapter Wise", attempts:[{marks:7}]};
  let created, patch;
  const db = { collection: name => ({
    add: data => { created = data; return {id:"new"}; },
    doc: id => ({
      id,
      get: () => ({ exists:true, data:()=> name==="quizzes" ? {type:"chapter",title:"Quiz"} : original }),
      update: data => { assert.equal(id,"existing"); patch=data; },
    }),
  }) };
  const service = load("lib/server/mockService.ts", {
    "@/lib/assessmentCategory": categories, "@/lib/firebaseAdmin": {getAdminDb:()=>db},
    "firebase-admin/firestore": {FieldValue:{serverTimestamp:()=>123}},
    "@/lib/server/adminActivity":{}, "./testQuestions":{}, "@/lib/server/mockAttempts":{},
    "@/lib/server/mockAttemptTracking":{}, "@/lib/server/adminMockAttempts":{},
  });
  const input = {title:"Renal",quizId:"q",startTime:"2030-01-01T12:00:00Z"};
  for (const category of ["chapter","mock","grand-mock"]) {
    await service.createMockSchedule({...input,category});
    assert.equal(created.category,category);
    assert.equal(created.type,category === "grand-mock" ? "grand-mock" : "mock");
    await service.updateMockSchedule("existing",{...input,category});
    assert.equal(patch.category,category);
    assert.equal(patch.quizId,original.quizId);
    for (const key of ["type","attempts","attemptsCount"]) assert.equal(key in patch,false);
  }
});
