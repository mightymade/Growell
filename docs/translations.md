# Translations (Luganda)

Growell can show its most-used words in Luganda. Farmers pick it in **Settings, Appearance, Language**. The choice is kept on that device.

## Status: DRAFT

The Luganda texts were drafted without a native speaker. **Do not present them as final** until a Luganda speaker has checked every line. The language picker says "Draft" for this reason.

What is translated so far (32 texts):
- the navigation (tab bar and sidebar);
- the greeting on Home;
- the alert card: the cause names, "Likely cause", "% sure", "Other possible causes", the answer buttons, "Why we think this" and "What to do now".

Everything else, including the alert messages themselves, notifications and texts (SMS), stays in English for now. A missing translation always falls back to English, so nothing is ever blank.

## Getting the texts checked

1. Run `npm run i18n:csv`. It writes `translations.csv`: every key with its English text, the Luganda draft, and two empty columns, "Correct?" and "Better Luganda".
2. Send it to a Luganda speaker, ideally someone who works with farmers (an extension officer or an agriculture student from Buganda). Ask for plain, everyday words a farmer uses, not formal or church Luganda.
3. Put their corrections into `LG` in `src/i18nStrings.ts`, run `npm test`, and remove the "Draft" note from `LANGS` once every line is checked.

## Adding a text

1. Add it to `EN` in `src/i18nStrings.ts` (and to `LG` if you have a checked translation).
2. Use it with `t("your.key")` from `src/i18n.ts`. For numbers or names, use `{name}` in the text and `t("key", { name: value })`.
3. `npm test` checks that every Luganda line has a matching English key and the same `{placeholders}`.

## Messages (push and SMS)

`notification_preferences.language` already exists on the server (`en` or `lg`), and Settings, Notifications still shows "Luganda (coming later)" for messages. Sending messages in Luganda needs the message templates translated and checked first, so it is not switched on.
