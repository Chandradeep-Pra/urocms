// Run in the Android or iOS project root. Without --apply this only previews.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

function transform(file, source) {
  let s = source.replaceAll("\r\n", "\n");
  function replace(before, after) {
    if (!s.includes(before)) throw new Error("Unexpected source in " + file + ". No files written.");
    s = s.replace(before, after);
  }
  if (file === "services/appApi.ts") {
    for (const name of ["MockSummary", "QuizSummary"]) {
      const header = "export interface " + name + " {";
      replace(header, header + '\n  category?: "chapter" | "mock" | "grand-mock";');
    }
  } else if (file === "services/mockExperience.ts") {
    replace('type: "mock" | "grand-mock", query: string', 'type: "chapter" | "mock" | "grand-mock", query: string');
    replace('const resolvedType = mock.type || quiz?.type || "mock";',
      'const resolvedType = mock.category || mock.type || quiz?.type || "mock";');
  } else {
    const begin = s.indexOf("  const filteredChapterQuizzes = useMemo(");
    const end = s.indexOf("  const renderMock =", begin);
    const card = s.indexOf("filteredChapterQuizzes.map((quiz) => {", end);
    const close = s.indexOf("\n          ) : (", card);
    if (begin < 0 || end < begin || card < end || close < card) throw new Error("Unknown Mocks layout");
    const renderQuiz = s.slice(card, close).trim()
      .replace("filteredChapterQuizzes.map((quiz) => {", "const renderQuiz = (quiz: QuizSummary) => {")
      .replace(/\}\)$/, "};")
      .replace("key={quiz.id}", 'key={"quiz:" + quiz.id}')
      .replace(/\n          /g, "\n");
    s = s.slice(0, begin) + `  const quizzes = [...chapterQuizzes, ...miniMockQuizzes, ...grandMockQuizzes];
  const linkedIds = new Set(mockRecords.map(mock => mock.quizId || mock.quiz?.id || mock.id));
  // Keep unscheduled mock question banks out of the student list.
  const standalone = filterQuizSummaries(chapterQuizzes, normalizedQuery)
    .filter(quiz => !linkedIds.has(quiz.id));
  const group = (category: "chapter" | "mock" | "grand-mock") => {
    const events = mockCatalog(mockRecords, quizzes, category, normalizedQuery);
    const tests = standalone.filter(quiz => (quiz.category || "chapter") === category);
    return { events, tests, count: events.length + tests.length };
  };
  const chapter = group("chapter");
  const mini = group("mock");
  const grand = group("grand-mock");
  ` + renderQuiz + "\n" + s.slice(end, card) + "renderGroup(chapter)" + s.slice(close);
    replace("  const toggleSection =", `  const renderGroup = (section: ReturnType<typeof group>) => (
    <>
      {section.events.map(renderMock)}
      {section.tests.map(renderQuiz)}
    </>
  );

  const toggleSection =`);
    for (const [old, key] of [["filteredChapterQuizzes","chapter"],["miniMockItems","mini"],["grandMockItems","grand"]]) {
      replace("count={" + old + ".length}", "count={" + key + ".count}");
      replace(old + ".length > 0", key + ".count > 0");
      if (key !== "chapter") replace(old + ".map(renderMock)", "renderGroup(" + key + ")");
    }
  }
  return source.includes("\r\n") ? s.replaceAll("\n", "\r\n") : s;
}

function prepare(root) {
  const files = ["services/appApi.ts", "services/mockExperience.ts", "app/tests/index.tsx"];
  return files.map(file => {
    const target = path.join(root, file);
    const source = fs.readFileSync(target, "utf8");
    if (source.includes("const resolvedType = mock.category") || source.includes("const chapter = group("))
      throw new Error("Already installed or partially updated. Check " + file);
    const result = transform(file, source);
    const ts = require("typescript");
    const { diagnostics } = ts.transpileModule(result, { fileName: file, reportDiagnostics: true,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } });
    if (diagnostics?.length) throw new Error("Syntax check failed for " + file);
    return { target, result };
  });
}

module.exports = { prepare };
if (require.main === module) {
  const [platform, flag, ...rest] = process.argv.slice(2);
  const expected = platform === "android" ? "migrate-expo-55" : platform === "ios" ? "iOS-ui-fixes" : null;
  if (!expected || (flag && flag !== "--apply") || rest.length) throw new Error("Choose android or ios, optionally followed by --apply");
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  if (git("branch", "--show-current") !== expected || git("rev-parse", "--show-prefix"))
    throw new Error("Run in the project root on " + expected);
  const changes = prepare(process.cwd());
  for (const { target, result } of changes) {
    if (flag === "--apply") fs.writeFileSync(target, result);
    console.log(target);
  }
  console.log(flag === "--apply" ? "Updated Home > Mocks on " + expected : "Preview only");
}
