import type { Educator, ProfileTab, Resource, ResourceKind } from "@/types"
import { dataUrlToBlob } from "@/documents"

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function downloadTextFile(filename: string, content: string) {
  downloadBlob(filename, new Blob([content], { type: "text/plain;charset=utf-8" }))
}

export function downloadDataUrl(filename: string, dataUrl: string) {
  if (dataUrl.startsWith("data:")) {
    try {
      const blob = dataUrlToBlob(dataUrl)
      downloadBlob(filename, blob)
      return
    } catch {
      // Fallback to direct anchor navigation
    }
  }
  const anchor = document.createElement("a")
  anchor.href = dataUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

export function resourceFilename(title: string, format?: string, originalName?: string): string {
  if (originalName) return originalName
  const cleanTitle = title.replace(/[^\w.-]+/g, "_").trim() || "resource"
  switch (format) {
    case "slides":
      return `${cleanTitle}.pptx`
    case "document":
      return `${cleanTitle}.pdf`
    case "spreadsheet":
      return `${cleanTitle}.xlsx`
    case "code":
      return `${cleanTitle}.zip`
    case "video":
      return `${cleanTitle}.mp4`
    default:
      return `${cleanTitle}.pdf`
  }
}

export function initialsFromName(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
}

export function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function formatCount(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k`
  }
  return value.toLocaleString()
}

export function formatBytes(bytes: number) {
  if (bytes <= 0) return "0 KB"
  const gb = bytes / 1_000_000_000
  if (gb >= 0.1) return `${gb.toFixed(1)} GB`
  const mb = bytes / 1_000_000
  if (mb >= 1) return `${mb.toFixed(1)} MB`
  return `${Math.max(bytes / 1000, 0.1).toFixed(1)} KB`
}

export function kindToTab(kind: ResourceKind): ProfileTab {
  if (kind === "lesson-plan") return "Lesson Plans"
  if (kind === "collection") return "Collections"
  return "Resources"
}

export function kindLabel(kind: ResourceKind) {
  if (kind === "lesson-plan") return "Lesson plan"
  if (kind === "collection") return "Collection"
  return "Resource"
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name
}

function foldSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
}

export function educatorMatchesQuery(educator: Educator, query: string) {
  const needle = foldSearchText(query.trim())
  if (!needle) return true
  const haystack = foldSearchText(
    [educator.name, educator.school, educator.subject, educator.email, educator.bio].join(" "),
  )
  if (haystack.includes(needle)) return true
  const tokens = needle.split(/\s+/).filter(Boolean)
  if (tokens.length > 1 && tokens.every((token) => haystack.includes(token))) {
    return true
  }
  return educator.name
    .split(/\s+/)
    .some((part) => foldSearchText(part).includes(needle))
}

export function searchEducators(pool: Educator[], query: string) {
  return pool.filter((educator) => educatorMatchesQuery(educator, query))
}

export function rankEducatorSearchResults(pool: Educator[], query: string, viewerId?: string) {
  const matches = searchEducators(pool, query)
  return matches.sort((a, b) => {
    if (viewerId) {
      if (a.id === viewerId) return -1
      if (b.id === viewerId) return 1
    }
    return a.name.localeCompare(b.name)
  })
}

export function followButtonLabel(following: boolean, followsYou: boolean) {
  if (following) return "Following"
  if (followsYou) return "Follow back"
  return "Follow"
}

export function filterResources(pool: Resource[], query: string, subject: string) {
  const words = foldSearchText(query).split(/\s+/).filter(Boolean)
  return pool.filter((resource) => {
    if (subject !== "All" && resource.subject !== subject) return false
    const text = [
      resource.title,
      resource.subject,
      resource.grade,
      resource.type,
      resource.format,
      resource.fileName ?? "",
    ].join(" ")
    const haystack = foldSearchText(text)
    return words.every((word) => haystack.includes(word))
  })
}

/** Resources that match the search, those with every word in the title first. */
export function searchResources(pool: Resource[], query: string, subject = "All") {
  const words = foldSearchText(query).split(/\s+/).filter(Boolean)
  const inTitle = (resource: Resource) => {
    const title = foldSearchText(resource.title)
    return words.every((word) => title.includes(word))
  }
  return filterResources(pool, query, subject).sort(
    (a, b) => Number(inTitle(b)) - Number(inTitle(a)) || a.title.localeCompare(b.title),
  )
}

export function buildCvText(educator: Educator) {
  return [
    educator.name.toUpperCase(),
    educator.subject || "Educator",
    educator.school,
    educator.email,
    "",
    "BIO & CREDENTIALS",
    educator.bio,
  ].join("\n")
}

export function todayLabel() {
  return new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
}

export function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error("Could not read that file."))
    reader.readAsDataURL(file)
  })
}

export function formatWhen(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const now = Date.now()
  const diff = now - date.getTime()
  if (diff < 60_000) return "Just now"
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

export function conversationIdFor(a: string, b: string) {
  return [a, b].sort().join(":")
}

export function isHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

export function formatEventWhen(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function mapsEmbedUrl(address: string) {
  return `https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=14&output=embed`
}

export function mapsSearchUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

/**
 * Returns a normalised https meeting link, or "" when the value can't be a real meeting URL.
 * A bare hostname like "https://zoom" is rejected: it has to have a dot-separated domain.
 */
export function normalizeMeetingUrl(value: string) {
  let candidate = value.trim()
  if (!candidate) return ""
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`
  try {
    const url = new URL(candidate)
    if (url.protocol !== "https:" && url.protocol !== "http:") return ""
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname)) return ""
    return url.toString()
  } catch {
    return ""
  }
}

export function meetingProvider(url: string) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "")
    if (host === "meet.google.com") return "Google Meet"
    if (host.endsWith("zoom.us")) return "Zoom"
    if (host.endsWith("teams.microsoft.com") || host.endsWith("teams.live.com")) return "Microsoft Teams"
    if (host.endsWith("webex.com")) return "Webex"
    return host
  } catch {
    return "Online"
  }
}

type Timed = { startsAt: string; endsAt?: string }

/** When a meetup finishes; meetups saved before end times existed count as one hour long. */
export function meetupEnd(event: Timed) {
  return event.endsAt ? new Date(event.endsAt) : new Date(new Date(event.startsAt).getTime() + 60 * 60_000)
}

/** Still to come, or happening right now. */
export function isUpcomingEvent(event: Timed) {
  return meetupEnd(event).getTime() >= Date.now()
}

function icsDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
}

// RFC 5545 text: escape backslashes, commas and semicolons, and write line breaks as \n.
function icsText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1")
}

type CalendarMeetup = Timed & { id: string; title: string; description: string; location?: string; meetingUrl?: string; agenda?: string[] }

function calendarDetails(event: CalendarMeetup) {
  const agenda = event.agenda?.length ? `\n\nAgenda:\n${event.agenda.map((item, i) => `${i + 1}. ${item}`).join("\n")}` : ""
  const link = event.meetingUrl ? `\n\nJoin: ${event.meetingUrl}` : ""
  return `${event.description}${agenda}${link}\n\nOrganised on Coursify`
}

/** An .ics file every calendar app (Apple, Outlook, Google) can import, with a reminder an hour before. */
export function meetupIcs(event: CalendarMeetup) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Coursify//Meetups//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.id}@coursify`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(new Date(event.startsAt))}`,
    `DTEND:${icsDate(meetupEnd(event))}`,
    `SUMMARY:${icsText(event.title)}`,
    `DESCRIPTION:${icsText(calendarDetails(event))}`,
    `LOCATION:${icsText(event.location ?? event.meetingUrl ?? "Online")}`,
    ...(event.meetingUrl ? [`URL:${event.meetingUrl}`] : []),
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(event.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
  return lines.join("\r\n")
}

export function googleCalendarUrl(event: CalendarMeetup) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${icsDate(new Date(event.startsAt))}/${icsDate(meetupEnd(event))}`,
    details: calendarDetails(event),
    location: event.location ?? event.meetingUrl ?? "",
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/**
 * Downloads a file from a cross-origin URL (e.g. Firebase Storage) under its real name. The
 * `download` attribute is ignored cross-origin, so the bytes are fetched first; if the bucket's
 * CORS policy blocks that, the file opens in a new tab instead.
 */
export async function downloadRemoteFile(url: string, filename: string): Promise<"download" | "open"> {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    downloadBlob(filename, await response.blob())
    return "download"
  } catch {
    window.open(url, "_blank", "noopener,noreferrer")
    return "open"
  }
}

export async function deliverResource(resource: Resource): Promise<"download" | "open"> {
  const targetName = resource.fileName || resourceFilename(resource.title, resource.format)

  if (resource.fileData) {
    downloadDataUrl(targetName, resource.fileData)
    return "download"
  }

  if (resource.fileUrl && isHttpUrl(resource.fileUrl)) {
    return downloadRemoteFile(resource.fileUrl, targetName)
  }

  if (resource.sourceUrl && isHttpUrl(resource.sourceUrl)) {
    window.open(resource.sourceUrl, "_blank", "noopener,noreferrer")
    return "open"
  }

  throw new Error("This file isn't available right now. Please try again later.")
}

export function isEducatorOnline(lastActiveAt?: string | null): boolean {
  if (!lastActiveAt) return false
  const diff = Date.now() - new Date(lastActiveAt).getTime()
  return diff >= 0 && diff <= 2 * 60 * 1000 // Active in last 2 minutes
}

export function formatEducatorActivity(lastActiveAt?: string | null): { isOnline: boolean; label: string } {
  if (!lastActiveAt) return { isOnline: false, label: "Offline" }
  const diff = Date.now() - new Date(lastActiveAt).getTime()
  if (diff >= 0 && diff <= 2 * 60 * 1000) {
    return { isOnline: true, label: "Active now" }
  }
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) {
    return { isOnline: false, label: `Active ${Math.max(1, minutes)}m ago` }
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    return { isOnline: false, label: `Active ${hours}h ago` }
  }
  const days = Math.floor(hours / 24)
  if (days === 1) {
    return { isOnline: false, label: "Active yesterday" }
  }
  return { isOnline: false, label: `Active ${days}d ago` }
}

