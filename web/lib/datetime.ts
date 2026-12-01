export type Language = "en" | "zh";

/** Project deadlines are Unix seconds at the end of the learner's local day. */
export function deadlineDateInput(seconds: number | null | undefined): string {
  if (seconds == null) return "";
  const date = new Date(seconds * 1000);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function deadlineFromDateInput(value: string): number | null {
  return value ? new Date(`${value}T23:59:59`).getTime() / 1000 : null;
}

export function getLocale(lang: Language): string {
  return lang === "zh" ? "zh-CN" : "en-US";
}

export function formatDate(
  date: Date,
  lang: Language,
  options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
  },
): string {
  return new Intl.DateTimeFormat(getLocale(lang), options).format(date);
}

export function formatTime(
  date: Date,
  lang: Language,
  options: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" },
): string {
  return new Intl.DateTimeFormat(getLocale(lang), options).format(date);
}
