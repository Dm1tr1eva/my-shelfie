const { searchBlocks } = require("./seriesLookup");

const SOURCE = "https://en.wikipedia.org/wiki/Six_of_Crows";
const OTHER_SOURCE = "https://www.goodreads.com/book/show/23437156-six-of-crows";

const FOUND_AS = { title: "Six of Crows", author: "Leigh Bardugo" };

const DRAFT = {
  foundAs: FOUND_AS,
  text: "Каз Бреккер собирает шестерых отчаянных воров для невозможного ограбления.",
  sources: [SOURCE, OTHER_SOURCE],
};

function draftReply({
  answer = DRAFT,
  text,
  urls = [SOURCE, OTHER_SOURCE],
  before = [],
  stop = "end_turn",
} = {}) {
  return {
    stop_reason: stop,
    content: [
      { type: "thinking", thinking: "", signature: "opaque" },
      ...before,
      ...searchBlocks(urls),
      { type: "text", text: text ?? JSON.stringify(answer) },
    ],
    usage: { input_tokens: 1000, output_tokens: 200, server_tool_use: { web_search_requests: 1 } },
  };
}

module.exports = { SOURCE, OTHER_SOURCE, FOUND_AS, DRAFT, draftReply };
