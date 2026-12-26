import type { View } from "@/types"

/** The page an address opens. Only Discover has its own address; the rest of the app lives at "/". */
export function viewFromPath(pathname: string): View {
  return pathname.replace(/\/+$/, "").toLowerCase() === "/discover" ? "discover" : "dashboard"
}

/** The address to show for a page, or null when the current one already opens the right page. */
export function pathForView(view: View, pathname: string) {
  const isDiscover = view === "discover"
  if (isDiscover === (viewFromPath(pathname) === "discover")) return null
  return isDiscover ? "/discover" : "/"
}
