import { describe, it, expect } from "vitest";
import { translator } from "@/lib/i18n";
import { translateServerError } from "@/lib/i18n/server-errors";

describe("translateServerError", () => {
  it("translates a known server message into Ukrainian", () => {
    const t = translator("uk");

    expect(translateServerError("Invalid email or password", t)).toBe(
      "Email або пароль не підходять",
    );
    expect(translateServerError("User already exists", t)).toBe("На цей email уже є акаунт");
  });

  it("translates a known server message into Russian", () => {
    expect(translateServerError("Not authenticated", translator("ru"))).toBe(
      "Сначала нужно войти в аккаунт",
    );
  });

  it("translates the failures of Home's stats, progress and goal requests", () => {
    expect(translateServerError("Failed to fetch stats", translator("ru"))).toBe(
      "Не получилось загрузить статистику",
    );
    expect(translateServerError("Failed to save progress", translator("uk"))).toBe(
      "Не вийшло зберегти прогрес",
    );
    expect(translateServerError("Failed to save the goal", translator("ru"))).toBe(
      "Не получилось сохранить цель",
    );
  });

  it("translates the series lookup's limit, outage, missing key and failure", () => {
    const ru = translator("ru");
    const uk = translator("uk");

    expect(translateServerError("Daily series lookup limit reached", ru)).toBe(
      "Поиски серий на сегодня закончились. Добавьте книгу вручную или попробуйте завтра",
    );
    expect(translateServerError("Series lookup is unavailable right now", uk)).toBe(
      "Пошук серій зараз не працює. Спробуйте трохи пізніше",
    );
    expect(translateServerError("Series lookup is not configured", ru)).toBe(
      "Поиск серий на этом сервере не настроен",
    );
    expect(translateServerError("Failed to look up the series", uk)).toBe("Не вийшло знайти серію");
  });

  it("translates every message the auth endpoints and the client can produce", () => {
    const t = translator("ru");
    const english = [
      "Invalid email or password",
      "User already exists",
      "Registration failed",
      "Login failed",
      "Not authenticated",
      "Invalid token",
      "Request failed",
      "must be a valid email address",
      "is required",
      "must be at least 8 characters",
      "must be at most 72 bytes",
    ];

    for (const message of english) {
      expect(translateServerError(message, t)).not.toBe(message);
    }
  });

  it("translates the answer to a body over the server's size limit", () => {
    expect(translateServerError("Request body is too large", translator("ru"))).toBe(
      "Слишком много текста, чтобы сохранить за раз",
    );
  });

  it("keeps the field name when a validation message carries one", () => {
    expect(translateServerError("password: must be at most 72 bytes", translator("uk"))).toBe(
      "password: має бути не довшим за 72 байти",
    );
  });

  it("returns an unknown message unchanged", () => {
    expect(translateServerError("Something nobody mapped", translator("uk"))).toBe(
      "Something nobody mapped",
    );
  });

  it("words a server message for people in English too", () => {
    expect(translateServerError("Invalid token", translator("en"))).toBe("Please sign in again");
  });
});
