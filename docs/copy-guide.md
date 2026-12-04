# Copy guide: voice, rules and glossary (EN · RU · UK)

**Last verified against the messages:** 2026-12-04

How every visible string is written. Strings live in `client/lib/i18n/messages/<locale>/`;
English is the source of keys, `messages.test.ts` keeps the three locales in step. Decided with
the author on 2026-11-26; the working draft in Russian is kept outside git
(`design-v3/copy-guide-draft.md`).

**Russian and Ukrainian are written each on its own.** The meaning matches the English key,
the form does not have to: if a verb is natural in Ukrainian and a noun in Russian, write it
that way. Neither is a translation of the other or of English. Tone references: mbooks.com.ua,
yakaboo.ua, litres.ru — their book vocabulary, never their words for buying.

## Voice

A friend who reads a lot: warm, short, to the point. Not cute ("Oops!", diminutives), not
bureaucratic ("данный", "выполнить запрос", "пользователь").

- **The reader is addressed as "вы" / "ви"**, lower case, imperatives included: «Попробуйте
  ещё раз», «Спробуйте ще раз». This replaces the earlier "ты" rule. No "Вы можете…".
- **Leave the pronoun out where the sentence works without it**: impersonal forms, an
  infinitive, «нужно…» / «потрібно…»: «Сначала нужно войти в аккаунт», «Загружаем
  библиотеку…», not «Загружаем вашу библиотеку…».
- **Statuses on a book speak as the reader**, first person: «Читаю», «Хочу», «Посоветую?».
- **Processes are "we", present tense**: «Ищем…», «Сохраняем…» / «Шукаємо…».
- **No grammatical gender of the reader.** No past tense with "you", no short adjectives about
  the reader: «Дочитано», «начато 3 окт», «Удалить «X»?», «Уже в библиотеке». The gender of a
  book, a series or the AI is fine.
- **Errors never mention the server.** Say what did not work and offer to try again:
  «Не получилось сохранить книгу», «Не вийшло. Спробуйте ще раз». A message about the network
  may say «Проверьте подключение» / «Перевірте з’єднання». The privacy page, which describes
  where data goes, is not an error and names the server.
- **No system jargon**: not «сессия», «токен», «запрос». An expired sign-in reads «Нужно
  войти ещё раз» / «Потрібно увійти ще раз» / "Please sign in again": one short line saying
  why, as the UK government patterns do (DWP "Manage a session timeout", Home Office "Manage a
  service timing out", ONS "Sorry, you need to sign in again").
- **Disputed wording is checked** against dictionaries or published practice, and the source
  is named where the decision is recorded.
- **Politeness for uncertain help**: «ИИ может ошибаться — пожалуйста, проверьте» /
  «ШІ може помилятися — перевірте, будь ласка», never «проверь».

## Forms by kind of text

- Button: infinitive — «Сохранить», «Добавить книгу» / «Зберегти», «Додати книжку».
- Heading, field label: noun — «Аннотация», «Начало» / «Анотація», «Початок».
- Hint, error: a statement or the polite imperative — «Нужно не меньше 8 символов»,
  «Проверьте подключение и попробуйте ещё раз».
- Placeholder: an example or what goes in, no «Введите…» — «Название, автор или серия».
- Screen-reader labels may be a little longer, in the same voice.
- Length: buttons and labels 1–3 words, hints one sentence of about 12 words, dialogs and empty
  states at most two sentences. No hint that repeats what the screen shows.

## Rules

- **No "buy" / «купить» / «купити».** Books are also free or online: «Где взять», «В
  вишлисте».
- **Book numbers are `#N`**: «Корни хаоса #1», `#4–6`, never `№`.
- **Quotes** «ёлочки», nested „лапки“. **Dash** — long with spaces; ranges with an en dash and
  no spaces (`2026–2027`). **Ellipsis** is one character `…`.
- **Full stop** only when the text has two sentences or more; none on buttons, headings,
  chips, toasts and one-line hints. **No exclamation marks.**
- **Ukrainian apostrophe** is always `’` (U+2019). **Russian** always writes «ё».
- **Case** as in a sentence. «ИИ» / «ШІ» in capitals. «email» lower case in a sentence.
- **Numbers** as digits with a no-break space before the word; thousands with a no-break space
  («12 400»); percent without a space («38%»); rating «4 из 5» / «4 з 5»; age «16+».
- **Dates** in a row: day and a short month without a full stop, the year only when it is not
  the current one: «3 окт», «3 жовт 2025».
- **Plurals** fill all four ICU forms (`one`, `few`, `many`, `other`, the last for fractions),
  and the whole phrase agrees, not only the noun: «Осталась 1 книга», «Осталось 5 книг».
- **Ukrainian norm**: правопис 2019. Avoid calques: «по моїх книгах» → «у моїх книжках»,
  «підходити під фільтри» → «відповідати фільтрам», «співпадає» → «збігається», «на
  протязі» → «протягом», «даний» → «цей».
- **No names in address**: the Ukrainian vocative cannot be built reliably for any name, so
  no language greets the reader by name.
- **The service is «Google Книги»** in Russian and Ukrainian, as Google names it on its own
  site in those languages (its branding guide asks for the site's own terms). The name is
  plural and the sentence agrees: «Google Книги сейчас не отвечают», «в Google Книгах», «из
  Google Книг»; «у Google Книгах», «з Google Книг». «Google Books API» is the technical
  product and keeps its English name.

## Glossary

| EN | RU | UK | Note |
|---|---|---|---|
| Library | Библиотека | Бібліотека | the section and the whole collection |
| shelf | полка | полиця | one series' row; warm phrases on Home |
| Wishlist | Вишлист | Вішліст | |
| In wishlist | В вишлисте | У вішлісті | |
| book | книга | книжка | UK says «книжка» everywhere, except the proper name «Google Книги» |
| Add a book | Добавить книгу | Додати книжку | |
| Title, author or series | Название, автор или серия | Назва, автор або серія | |
| Search the wishlist | Поиск по вишлисту | Пошук у вішлісті | |
| Filters · Reset | Фильтры · Сбросить | Фільтри · Скинути | |
| Show N books | Показать 6 книг | Показати 6 книжок | all ICU forms |
| Save | Сохранить | Зберегти | |
| Cancel | Отмена | Скасувати | always |
| Undo | Отменить | Скасувати | in a toast; UK equals Cancel |
| Done | Готово | Готово | |
| Try again | Попробовать ещё раз | Спробувати ще раз | one form |
| Delete | Удалить | Видалити | |
| Close | Закрыть | Закрити | |
| Sign in · Log out | Войти · Выйти | Увійти · Вийти | |
| Create account | Создать аккаунт | Створити акаунт | |
| Sign in first | Сначала нужно войти в аккаунт | Спочатку потрібно увійти в акаунт | |
| Please sign in again | Нужно войти ещё раз | Потрібно увійти ще раз | an expired sign-in |
| Confirm password | Пароль ещё раз | Пароль ще раз | |
| Couldn't … | Не получилось … | Не вийшло … | say what failed |
| Check your connection and try again | Проверьте подключение и попробуйте ещё раз | Перевірте з’єднання й спробуйте ще раз | |
| Nothing found | Ничего не нашлось | Нічого не знайшлося | |
| Loading… | Загружаем… | Завантажуємо… | |
| Series | Серия | Серія | not «цикл» |
| Standalone book(s) | Отдельная книга · Отдельные книги | Окрема книжка · Окремі книжки | |
| Not part of a series | Вне серий | Поза серіями | |
| Not in the catalogue (yet) | (Ещё) нет в каталоге | (Ще) немає в каталозі | |
| Not before 2027 | Не раньше 2027 | Не раніше 2027 | |
| +N more | +9 ещё | +9 ще | |
| Books in the series | Книг в серии | Книжок у серії | |
| Cover · Change cover | Обложка · Сменить обложку | Обкладинка · Змінити обкладинку | |
| Annotation | Аннотация | Анотація | |
| My note | Моя заметка | Моя нотатка | |
| Quote · Impressions · Moods | Цитата · Впечатления · Ощущения | Цитата · Враження · Відчуття | |
| Would recommend? Yes · Maybe · No | Посоветую? Да · Может быть · Нет | Пораджу? Так · Можливо · Ні | |
| Trope | Троп · тропы | Троп · тропи | |
| Age · Not set | Возраст · Не указан | Вік · Не вказано | |
| Paper · E-book · Audiobook | Бумажная · Электронная · Аудиокнига | Паперова · Електронна · Аудіокнига | also the short link types |
| Pages · Duration | Страниц · Длительность | Сторінок · Тривалість | |
| Rating | Оценка | Оцінка | |
| Started · Finished (rows) | Начало · Конец | Початок · Кінець | |
| I have it: Yes · Want | У меня: Есть · Хочу | У мене: Є · Хочу | |
| To read · Reading · Read · Dropped | В планах · Читаю · Прочитано · Брошено | У планах · Читаю · Прочитано · Покинуто | |
| Listening · Listened | Слушаю · Прослушано | Слухаю · Прослухано | on the audiobook itself |
| Very much · Want · Someday | Очень хочу · Хочу · Когда-нибудь | Дуже хочу · Хочу · Коли-небудь | |
| Ongoing · Readable now · Complete · Unknown | Выходит · Можно читать · Завершена · Неизвестно | Виходить · Можна читати · Завершена · Невідомо | |
| Where to get it | Где взять | Де взяти | never "buy" |
| Link language | Язык ссылки | Мова посилання | |
| Welcome back | С возвращением | З поверненням | no name |
| Read in 2026 · Pages this year | Прочитано в 2026 · Страниц за год | Прочитано в 2026 · Сторінок за рік | |
| Currently reading · Mark page · Finished | Сейчас читаю · Отметить страницу · Дочитано | Зараз читаю · Позначити сторінку · Дочитано | |
| Where are you now? | На чём вы остановились? | На чому ви зупинилися? | open: see the review |
| Year goal · Change goal | Цель на 2026 · Изменить цель | Мета на 2026 · Змінити мету | |
| Read per month | Прочитано по месяцам | Прочитано за місяцями | |
| Waiting for continuation | Ждут продолжения | Чекають на продовження | |
| Whole wishlist · Whole library | Весь вишлист · Вся библиотека | Увесь вішліст · Уся бібліотека | |
| Empty wishlist | Здесь будут желаемые книги | Тут будуть бажанки | |
| AI | ИИ | ШІ | |
| AI can be wrong, please check | ИИ может ошибаться — пожалуйста, проверьте | ШІ може помилятися — перевірте, будь ласка | |
| Google Books | Google Книги | Google Книги | plural; «Google Books API» stays English |
| Found in Google Books | Найдено в Google Книгах | Знайдено в Google Книгах | |

## What the test cannot catch

`messages.test.ts` fails on the informal pronouns, a list of common informal imperatives and the
second-person endings (RU `-ешь/-ёшь/-ишь`, UK `-еш/-єш/-иш/-їш`; «хеш» is a known exception),
and on «Google Books» in Russian or Ukrainian anywhere but «Google Books API». It
cannot see an informal imperative outside its list («Сохраняй», «Відпочинь»), a past tense that
reveals gender, or a sentence that is polite but stiff: those are left to review.
