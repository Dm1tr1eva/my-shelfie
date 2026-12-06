function toSourceDto(url) {
  return { url, domain: new URL(url).hostname.replace(/^www\./, "") };
}

function toAnnotationDraftDto(outcome) {
  if (outcome.result === "unknown") return { result: "unknown" };

  return {
    result: "draft",
    ...(outcome.text !== undefined && { text: outcome.text }),
    ...(outcome.genres !== undefined && { genres: outcome.genres }),
    ...(outcome.tropes !== undefined && { tropes: outcome.tropes }),
    foundAs: { title: outcome.foundAs.title, author: outcome.foundAs.author },
    sources: outcome.sources.map(toSourceDto),
  };
}

module.exports = { toAnnotationDraftDto };
