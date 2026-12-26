// Checks the quote verification in src/quiz.ts. Run with: npm run test:quiz
import assert from "node:assert/strict"
import { createServer } from "vite"

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" })
const quiz = await server.ssrLoadModule("/src/quiz.ts")
const { checkQuizReply, buildQuizPrompt, countCharacters, quizToText, InvalidQuizError, DRAFT_NOTICE } = quiz

let passed = 0
let failed = 0
function check(name, run) {
  try {
    run()
    passed += 1
    console.log(`  ok  ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL  ${name}\n${error.stack}`)
  }
}

const sources = [
  { page: 1, text: "Newton's first law states that an object\nstays at rest   unless a net force acts on it." },
  { page: 2, text: "Force F newton (N)\nMass m kilogram (kg)" },
  { page: 2, text: "Read the table row by row." },
  { page: 4, text: "x=(−b±√(b^2−4ac))/(2a)" },
]
const item = (quote, page, extra = {}) => ({ question: "What is it?", answer: "This.", quote, page, ...extra })
const run = (items, count = 10) => checkQuizReply(JSON.stringify({ questions: items }), sources, count)
const kept = (quote, page) => run([item(quote, page)]).questions.length === 1

check("an exact quote on the stated page is kept", () => {
  assert.deepEqual(run([item("Mass m kilogram (kg)", 2)]), { questions: [item("Mass m kilogram (kg)", 2)], removed: 0 })
  assert.ok(kept("x=(−b±√(b^2−4ac))/(2a)", 4))
})
check("line breaks, tabs, double and non-breaking spaces do not matter", () => {
  assert.ok(kept("that an object stays at rest unless a net force", 1))
  assert.ok(kept("  that an\tobject\u00a0stays  at\nrest ", 1))
})
check("a quote from another page is removed", () => {
  assert.ok(!kept("Mass m kilogram (kg)", 1))
  assert.ok(!kept("Newton's first law", 2))
})
check("a page that was not sent is removed", () => {
  for (const page of [3, 0, -1, 1.5]) assert.ok(!kept("Newton's first law", page))
})
check("any changed, missing or joined word is removed", () => {
  assert.ok(!kept("an object stays in rest", 1))
  assert.ok(!kept("an object stays rest", 1))
  assert.ok(!kept("newton's first law", 1))
  assert.ok(!kept("Newton’s first law", 1))
  assert.ok(!kept("Newton's first law … a net force acts on it", 1))
  assert.ok(!kept("Newton'sfirstlaw", 1))
})
check("a quote cannot run across two separate pieces of the same page", () => {
  assert.ok(kept("Read the table row by row.", 2))
  assert.ok(!kept("(kg) Read the table", 2))
})
check("an empty or very short quote is removed", () => {
  for (const quote of ["", "   \n ", "N", "law s"]) assert.ok(!kept(quote, 1), quote)
})
check("incomplete or wrongly typed questions are removed and counted", () => {
  const bad = [
    item("Newton's first law", "1"),
    item("Newton's first law", 1, { question: " " }),
    item("Newton's first law", 1, { answer: undefined }),
    item(["Newton's first law"], 1),
    null,
    "text",
  ]
  assert.deepEqual(run(bad), { questions: [], removed: 6 })
})
check("the removed count and the order are right in a mixed reply", () => {
  const good = [item("Newton's first law", 1), item("Force F newton (N)", 2)]
  const result = run([good[0], item("Invented sentence.", 1), good[1], item("Force F newton (N)", 4)])
  assert.deepEqual(result, { questions: good, removed: 2 })
})
check("never more questions than requested", () => {
  assert.equal(run(Array(9).fill(item("Newton's first law", 1)), 5).questions.length, 5)
})
check("a reply that is not a quiz is refused", () => {
  for (const reply of ["", "Sorry", '{"questions":[', "null", "[]", '{"questions":{}}']) {
    assert.throws(() => checkQuizReply(reply, sources, 5), InvalidQuizError, reply)
  }
  assert.deepEqual(checkQuizReply('{"questions":[]}', sources, 5), { questions: [], removed: 0 })
})
check("the prompt holds the given pages, the count, and nothing else", () => {
  assert.equal(
    buildQuizPrompt(sources.slice(1, 3), 5),
    'Write 5 quiz questions with answers from these pages.\n\n<page number="2">\nForce F newton (N)\nMass m kilogram (kg)\n</page>\n\n<page number="2">\nRead the table row by row.\n</page>',
  )
  assert.equal(countCharacters(sources.slice(1, 3)), 65)
})
check("copied questions never contain the answers; both parts carry the notice", () => {
  const list = [item("Force F newton (N)", 2, { question: "Unit of force?", answer: "The newton" })]
  const questions = quizToText("questions", list, "slide")
  const memo = quizToText("memorandum", list, "slide")
  assert.equal(questions, `Quiz questions\n\n${DRAFT_NOTICE}\n\n1. Unit of force?`)
  assert.equal(memo, `Memorandum\n\n${DRAFT_NOTICE}\n\n1. The newton\n   Slide 2: “Force F newton (N)”`)
  assert.doesNotMatch(questions + memo + quiz.QUIZ_INSTRUCTIONS.replace("Do not mention CAPS", ""), /CAPS/)
})

await server.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
