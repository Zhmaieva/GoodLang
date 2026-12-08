# Interface language

Write all navigation and interface copy directly in English: menus, buttons, filters, status labels, validation messages, settings and dialogs. Do not add UI translation dictionaries or AI calls for these labels.

The saved translation language is separate. Keep using `localizationService.getLocale()` for generated source sentences, learning explanations and native vocabulary translations. Changing the translation language must not translate the interface.

`mobileCopy` supports existing bilingual call sites and always selects their English text. New interface copy should be plain English.
