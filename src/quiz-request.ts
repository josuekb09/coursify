import { connectGemini, passAppCheck } from "@/gemini"
import {
  buildQuizPrompt,
  checkQuizReply,
  InvalidQuizError,
  QUIZ_INSTRUCTIONS,
  type QuizCount,
  type QuizSource,
} from "@/quiz"
import { Schema } from "firebase/ai"

const TIMEOUT_MS = 60_000

const REPLY_SCHEMA = Schema.object({
  properties: {
    questions: Schema.array({
      items: Schema.object({
        properties: {
          question: Schema.string({ description: "The question, in English." }),
          answer: Schema.string({ description: "The answer, in English." }),
          quote: Schema.string({ description: "Exact words copied from the page that prove the answer." }),
          page: Schema.integer({ description: "The number of the page the quote comes from." }),
        },
      }),
    }),
  },
})

/**
 * Sends one request, with no automatic retry. The text and the reply are neither stored nor logged.
 * Returns the checked quiz, or a message for the teacher when it failed.
 */
export async function requestQuiz(sources: QuizSource[], count: QuizCount, signal: AbortSignal) {
  if (!navigator.onLine) return OFFLINE
  try {
    const gemini = connectGemini()
    await passAppCheck(gemini)
    signal.throwIfAborted()
    const model = gemini.model({
      systemInstruction: QUIZ_INSTRUCTIONS,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: REPLY_SCHEMA,
        maxOutputTokens: 8_192,
      },
    })
    const { response } = await model.generateContent(buildQuizPrompt(sources, count), { signal, timeout: TIMEOUT_MS })
    const reply = response.text()
    if (!reply) throw new EmptyReplyError()
    return checkQuizReply(reply, sources, count)
  } catch (error) {
    return explain(error)
  }
}

class EmptyReplyError extends Error {}

const OFFLINE = "You are offline. Reconnect to the internet, then try again. Nothing was sent."

function explain(error: unknown) {
  const { code = "", name, customErrorData } = error as {
    code?: string
    name?: string
    customErrorData?: { status?: number }
  }
  const status = customErrorData?.status
  if (error instanceof InvalidQuizError) return "The AI reply could not be read. You can try again."
  if (status === 429) {
    return "Coursify has reached its free AI limit for now. Wait a minute and try again. If it still fails, try again tomorrow."
  }
  if (!navigator.onLine) return "The connection was lost. Reconnect to the internet, then try again."
  if (code.startsWith("appCheck/")) {
    return "Google could not confirm that this request comes from Coursify, so nothing was sent. Reload the page or try again later."
  }
  if (name === "AbortError") return "The AI service took too long to reply. You can try again."
  // The SDK reports a text that Google blocked in any of these ways, depending on the reason.
  if (code === "response-error" || error instanceof EmptyReplyError || error instanceof TypeError) {
    return "The AI service did not reply to this text. Try different pages."
  }
  if (status && status >= 500) return "The AI service is busy or unavailable. Try again in a few minutes."
  if (status) return "The AI service refused the request. Try again later."
  return "The quiz could not be created. Check your connection and try again later."
}
