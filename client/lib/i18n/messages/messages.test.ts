import { describe, it, expect } from "vitest";
import type { Message, Tree } from "../core";
import { messages } from "./index";

function leaves(tree: Tree, prefix = ""): [string, Message][] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix + key;
    if (typeof value === "string" || "other" in value) return [[path, value as Message]];
    return leaves(value as Tree, `${path}.`);
  });
}

function texts(message: Message) {
  return typeof message === "string" ? [message] : Object.values(message);
}

function placeholders(message: Message) {
  return [...new Set(texts(message).flatMap((text) => text.match(/\{\w+\}/g) ?? []))].sort();
}

const english = leaves(messages.en);

const INFORMAL = {
  ru: "ты|тебя|тебе|тобой|твой|твоя|твоё|твои|твоих|твоим|твоими|твою|твоей|твоего|твоему|добавь|попробуй|проверь|введи|войди|выбери|нажми|отметь|напиши|открой|сохрани|заведи|создай|повтори|укажи|найди|посмотри|смотри|удали|убери|оставь|подожди|прочитай|читай|загляни|глянь|верни|сбрось|\\p{L}+(?:ешь|ёшь|ишь)(?:ся)?",
  uk: "ти|тебе|тобою|тобі|твій|твоя|твоє|твої|твого|твоїх|твоїм|твою|твоєї|твоєму|додай|спробуй|перевір|введи|увійди|обери|вибери|натисни|познач|напиши|відкрий|збережи|заведи|створи|повтори|вкажи|знайди|подивись|дивись|видали|прибери|залиш|зачекай|прочитай|читай|зазирни|глянь|поверни|скинь|\\p{L}+(?:еш|єш|иш|їш)(?:ся)?",
};

const NOT_INFORMAL = new Set(["хеш"]);

describe.each(["ru", "uk"] as const)("the %s messages", (locale) => {
  const translated = new Map(leaves(messages[locale]));

  it("have exactly the keys of the English ones", () => {
    expect([...translated.keys()].sort()).toEqual(english.map(([key]) => key).sort());
  });

  it("are all filled in", () => {
    for (const [key, message] of translated) {
      for (const text of texts(message)) {
        expect(text.trim(), key).not.toBe("");
      }
    }
  });

  it("use the same placeholders as the English ones", () => {
    for (const [key, message] of english) {
      const other = translated.get(key);
      const wanted = placeholders(message);
      expect(other && placeholders(other).filter((name) => wanted.includes(name)), key).toEqual(
        wanted,
      );
    }
  });

  it("address the reader politely, never with the informal you", () => {
    const informal = new RegExp(`(?<!\\p{L})(${INFORMAL[locale]})(?!\\p{L})`, "iu");

    for (const [key, message] of translated) {
      for (const text of texts(message)) {
        const found = [...text.matchAll(new RegExp(informal, "giu"))]
          .map((match) => match[0])
          .filter((word) => !NOT_INFORMAL.has(word.toLowerCase()));
        expect(found, `${key}: ${text}`).toEqual([]);
      }
    }
  });

  it("call the service Google Книги, keeping Google Books only in the API name", () => {
    for (const [key, message] of translated) {
      for (const text of texts(message)) {
        expect(text.match(/Google Books(?! API)/g) ?? [], `${key}: ${text}`).toEqual([]);
      }
    }
  });

  it("give every plural all four forms", () => {
    for (const [key, message] of translated) {
      if (typeof message === "string") continue;
      expect(Object.keys(message).sort(), key).toEqual(["few", "many", "one", "other"]);
    }
  });
});
