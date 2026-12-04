import { normalizeName } from "./series-lookup";

const JOIN = String.raw`[.:,]\s+|\s+[—–-]\s+`;
const SEPARATOR = new RegExp(JOIN, "gu");
const MARKER = new RegExp(String.raw`^(\p{L}+)\s+(\d+|[IVXLCDMІХИ]+)(?:${JOIN}|\s+|[.:,]?$)`, "u");
const MARKER_WORDS = new Set([
  "книга",
  "книжка",
  "book",
  "том",
  "частина",
  "часть",
  "part",
  "volume",
]);

function withoutMarker(rest: string) {
  const marker = MARKER.exec(rest);
  if (!marker || !MARKER_WORDS.has(marker[1].toLowerCase())) return rest;
  return rest.slice(marker[0].length);
}

export function stripSeriesPrefix(title: string, seriesTitle: string) {
  const series = normalizeName(seriesTitle);
  for (const separator of title.matchAll(SEPARATOR)) {
    if (normalizeName(title.slice(0, separator.index)) !== series) continue;
    const rest = withoutMarker(title.slice(separator.index + separator[0].length));
    return /\p{L}/u.test(rest) ? rest : title;
  }
  return title;
}
