function toSourceDto(url) {
  return { url, domain: new URL(url).hostname.replace(/^www\./, "") };
}

function toAnnotationDraftDto(outcome) {
  if (outcome.result === "unknown") return { result: "unknown" };

  return {
    result: "draft",
    text: outcome.text,
    foundAs: { title: outcome.foundAs.title, author: outcome.foundAs.author },
    sources: outcome.sources.map(toSourceDto),
  };
}

module.exports = { toAnnotationDraftDto };
