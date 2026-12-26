import { firebaseConfig, isFirebaseConfigured } from "@/firebase"
import { getAI, getGenerativeModel, GoogleAIBackend, type ModelParams } from "firebase/ai"
import { getApps, initializeApp } from "firebase/app"
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from "firebase/app-check"

/**
 * Gemini through Firebase AI Logic (free tier). Import this file only from code that is itself
 * loaded on a click, so reCAPTCHA never runs for people who do not use the AI features.
 */

const MODEL = "gemini-3.5-flash-lite"

// A separate Firebase app: App Check does not touch the app's own Firestore, Storage and Auth
// connections, and the signed-in user's token is never sent along with the AI request.
const APP_NAME = "coursify-ai"

export type Gemini = {
  appCheck: AppCheck
  model: (params?: Omit<ModelParams, "model">) => ReturnType<typeof getGenerativeModel>
}

export function connectGemini(): Gemini {
  if (!isFirebaseConfigured()) throw new Error("The VITE_FIREBASE_ keys are missing from this build.")
  if (import.meta.env.VITE_USE_EMULATORS === "true") {
    throw new Error("AI Logic has no emulator. Run the app against the real project.")
  }
  const siteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY
  if (!siteKey) throw new Error("VITE_RECAPTCHA_ENTERPRISE_SITE_KEY is missing from this build.")

  // Local development only. Vite removes this block from production builds.
  if (import.meta.env.DEV) {
    Object.assign(globalThis, { FIREBASE_APPCHECK_DEBUG_TOKEN: true })
  }

  const app = getApps().find((item) => item.name === APP_NAME) ?? initializeApp(firebaseConfig, APP_NAME)
  const appCheck = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: false,
  })
  const ai = getAI(app, { backend: new GoogleAIBackend() })
  return { appCheck, model: (params) => getGenerativeModel(ai, { ...params, model: MODEL }) }
}

/** Call before each request: the SDK would otherwise hide a failure and send a dummy token. */
export async function passAppCheck({ appCheck }: Gemini) {
  await getToken(appCheck)
}
