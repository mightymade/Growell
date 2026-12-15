# Translations (Luganda)

Growell can show its most-used words in Luganda. Farmers pick it in **Settings, Appearance, Language**. The choice is kept on that device.

## Status: DRAFT

The Luganda texts were drafted without a native speaker. **Do not present them as final** until a Luganda speaker has checked every line. The language picker says "Draft" for this reason.

What is translated (the whole farmer path, about 530 lines):
- **The first screens:** the welcome page, log in and sign up, including the consent sentence and password rules. A language switch sits at the top of each, written in its own language ("English", "Luganda"), so a farmer can switch before reading anything else.
- **Home, Fields, a field's page and Add field:** health words, growth stages, crop names (Kasooli, Muwogo, Emmwaanyi and so on), the drawing help on the map, weather and the field diary heading.
- **Notifications and alerts:** the alert message itself (rebuilt from the drop and the likely cause), the answer buttons, and every "What to do now" step.
- **Dates:** Luganda month and day names (browsers don't have them).
- **The tutorial**, the bell and the offline notice.

Still in English: Settings (except the language choice), the admin pages, the reasons under "Other possible causes" and "Why we think this" (written on the server), notification titles, and texts (SMS). Anything without a translation shows in English, so nothing is ever blank.

## Getting the texts checked

1. Run `npm run i18n:csv`. It writes `translations.csv`: every line with its English, the Luganda draft, and two empty columns, "Correct?" and "Better Luganda". The "What to do now" steps come first: they tell farmers what to do and what not to do with fertiliser and sprays, so check those most carefully.
2. Send it to a Luganda speaker, ideally someone who works with farmers (an extension officer or an agriculture student from Buganda). Ask for plain, everyday words a farmer uses, not formal or church Luganda.
3. Put their corrections into `src/i18nStrings.ts` (texts and words) and `src/adviceLg.ts` (steps), run `npm test`, and remove the "Draft" note from `LANGS` once every line is checked.

## Adding a text

1. Add it to `EN` in `src/i18nStrings.ts` (and to `LG` if you have a checked translation).
2. Use it with `t("your.key")` from `src/i18n.ts`. For numbers or names, use `{name}` in the text and `t("key", { name: value })`.
3. `npm test` checks that every Luganda line has a matching English key and the same `{placeholders}`.

## Messages (push and SMS)

`notification_preferences.language` already exists on the server (`en` or `lg`), and Settings, Notifications still shows "Luganda (coming later)" for messages. Sending messages in Luganda needs the message templates translated and checked first, so it is not switched on.
