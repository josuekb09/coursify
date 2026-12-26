import { connectGemini, passAppCheck } from "@/gemini"

/**
 * One fixed request to Gemini through Firebase AI Logic, to prove the setup works.
 */

export const AI_TEST_PROMPT = "Reply with the single word: OK"

export type AiTestResult =
  | { ok: true; text: string }
  | { ok: false; step: "setup" | "app-check" | "model"; code: string; message: string; details?: string }

export async function runAiSmokeTest(): Promise<AiTestResult> {
  let step: "setup" | "app-check" | "model" = "setup"
  try {
    const gemini = connectGemini()

    step = "app-check"
    await passAppCheck(gemini)

    step = "model"
    const { response } = await gemini.model().generateContent(AI_TEST_PROMPT)
    const text = response.text()
    if (!text) {
      return {
        ok: false,
        step,
        code: "empty-response",
        message: "The model answered without any text.",
        details: JSON.stringify(response.candidates ?? response.promptFeedback ?? null, null, 2),
      }
    }
    return { ok: true, text }
  } catch (error) {
    const { code, message, customData, customErrorData } = error as {
      code?: string
      message?: string
      customData?: unknown
      customErrorData?: unknown
    }
    const details = customErrorData ?? customData
    return {
      ok: false,
      step,
      code: code ?? (error instanceof Error ? error.name : "unknown"),
      message: message ?? String(error),
      details: details && Object.keys(details).length ? JSON.stringify(details, null, 2) : undefined,
    }
  }
}
