// Curated advertising entry exercises. Bump when source, accepted answers, teaching notes or the campaign evaluation prompt/schema change.
export const CAMPAIGN_EXERCISE_VERSION = 1;
const exercise = (id, source, examples, hint, feedback) => Object.freeze({id, source, locale: "uk-UA",
    examples: Object.freeze(examples), hint, feedback});
export const CAMPAIGN_EXERCISES = Object.freeze([
    exercise("toilet-paper", "У нас закінчився туалетний папір.", [
        "We've run out of toilet paper.", "We have run out of toilet paper.", "We're out of toilet paper.",
        "We are out of toilet paper.", "We ran out of toilet paper.", "There's no toilet paper left.", "There is no toilet paper left.",
    ], "Як сказати, що запас чогось закінчився?", "Run out of — коли щось закінчилося. We’re out of… теж природний варіант."),
    exercise("phone-battery", "У мене розрядився телефон.", [
        "My phone died.", "My phone's battery died.", "My phone battery died.", "My phone ran out of battery.",
        "My phone has run out of battery.", "My phone is out of battery.", "My phone is dead.", "My phone's dead.",
        "My phone's battery is dead.", "My phone has died.",
    ], "В англійській про розряджений телефон часто кажуть так само, як про щось, що перестало працювати.",
    "My phone died — природний побутовий спосіб сказати, що телефон розрядився. Варіант із ran out of battery теж підходить."),
    exercise("kettle", "Постав чайник.", ["Put the kettle on.", "Put on the kettle."],
        "Йдеться про те, щоб почати кип’ятити воду, а не просто поставити предмет на поверхню.", "Put the kettle on означає поставити чайник грітися."),
    exercise("plant-windowsill", "Квітка на підвіконні.", [
        "The flower is on the windowsill.", "The plant is on the windowsill.", "There's a flower on the windowsill.",
        "There is a flower on the windowsill.", "There's a plant on the windowsill.", "There is a plant on the windowsill.",
        "The flower is on the window sill.", "The plant is on the window sill.",
    ], "В англійському реченні потрібне дієслово, навіть якщо в українському його немає.",
    "Windowsill — підвіконня. Для кімнатної квітки також природно сказати plant."),
    exercise("take-off-hat", "Зніми шапку.", [
        "Take off your hat.", "Take your hat off.", "Remove your hat.", "Take off your cap.", "Take your cap off.",
        "Remove your cap.", "Take off your beanie.", "Take your beanie off.",
    ], "Подумай про дієслово, яким описують знімання одягу.", "Take off — знімати одяг. Можна сказати і take off your hat, і take your hat off."),
    exercise("queue", "Я за тобою в черзі.", [
        "I'm behind you in the queue.", "I am behind you in the queue.", "I'm behind you in line.",
        "I am behind you in line.", "I'm after you in the queue.", "I am after you in the queue.",
    ], "У британській та американській англійській для черги є різні поширені слова.",
    "In the queue — британський варіант, in line — американський. Обидва підходять."),
    exercise("on-my-way", "Я вже в дорозі.", [
        "I'm already on my way.", "I am already on my way.", "I'm on my way already.",
        "I am on my way already.", "I'm on my way.", "I am on my way.",
    ], "Тут доречний сталий вираз зі словом way.", "On my way означає, що я вже вирушила або вирушив і прямую до місця призначення."),
    exercise("thanks-reminder", "Добре, що ти нагадав.", [
        "I'm glad you reminded me.", "I am glad you reminded me.", "It's a good thing you reminded me.",
        "It is a good thing you reminded me.", "Good thing you reminded me.", "Thanks for reminding me.",
        "Thank you for reminding me.", "It's good that you reminded me.",
    ], "Нагадав комусь — reminded someone.", "Після remind зазвичай називаємо людину: you reminded me. Thanks for reminding me теж природно передає цю думку."),
    exercise("not-on-purpose", "Я не навмисно.", [
        "I didn't mean to.", "I did not mean to.", "I didn't do it on purpose.", "I did not do it on purpose.",
        "It wasn't on purpose.", "It was not on purpose.", "I didn't mean it.", "I did not mean it.",
        "I didn't do it intentionally.", "I did not do it intentionally.", "It was an accident.",
    ], "Можна сказати, що ти не мала або не мав наміру це робити.", "I didn’t mean to — коротка природна фраза. On purpose означає навмисно."),
    exercise("zip-jacket", "Застебни куртку.", [
        "Zip up your jacket.", "Zip your jacket up.", "Do up your jacket.", "Do your jacket up.",
        "Fasten your jacket.", "Button up your jacket.", "Button your jacket up.",
    ], "Спосіб застібання може бути різним: блискавка або ґудзики.",
    "Zip up — застебнути на блискавку, button up — на ґудзики. Українське речення не уточнює застібку, тому підходять обидва варіанти."),
    exercise("lost-voice", "У мене сів голос.", [
        "I've lost my voice.", "I have lost my voice.", "I lost my voice.", "My voice is hoarse.", "I'm hoarse.", "I am hoarse.",
    ], "Голос можна «втратити», а осиплий голос описують словом hoarse.", "I’ve lost my voice — звичний вираз. Якщо голос лише осип, природно сказати my voice is hoarse."),
    exercise("sour-milk", "Молоко скисло.", [
        "The milk has gone sour.", "The milk's gone sour.", "The milk went sour.", "The milk is sour.",
        "The milk has turned sour.", "The milk turned sour.", "The milk has gone off.", "The milk's gone off.",
        "The milk has spoiled.", "The milk is spoiled.",
    ], "Sour означає кислий. Подумай, як описати зміну стану.", "Go sour або turn sour — скиснути. Go off також уживають про зіпсовані продукти."),
    exercise("move-over", "Посунься трохи.", [
        "Move over a little.", "Move over a bit.", "Move a little.", "Move a bit.",
        "Scoot over a little.", "Scoot over a bit.", "Could you move over a little?", "Can you move over a bit?",
    ], "Попроси людину трохи посунутися, щоб звільнити місце.", "Move over — посунутися, звільняючи місце. A little та a bit означають трохи."),
    exercise("overslept", "Я проспала.", ["I overslept.", "I've overslept.", "I have overslept."],
        "Є окреме дієслово для ситуації, коли прокинулася пізніше, ніж потрібно.", "Overslept — минула форма oversleep: проспати, прокинутися запізно."),
    exercise("water-boiled", "Вода закипіла.", [
        "The water has boiled.", "The water's boiled.", "The water is boiling.", "The water has come to a boil.",
        "The water came to a boil.", "The water has started boiling.", "The water started boiling.",
    ], "Boil — кипіти. Можна передати і початок кипіння, і теперішній результат.", "Come to a boil — закипіти. The water is boiling природно описує результат: вода вже кипить."),
    exercise("mixed-up-days", "Я переплутала дні.", [
        "I mixed up the days.", "I've mixed up the days.", "I have mixed up the days.", "I got the days mixed up.",
        "I've got the days mixed up.", "I have got the days mixed up.", "I got my days mixed up.", "I mixed the days up.", "I confused the days.",
    ], "Тут можна використати вираз, який буквально означає змішати щось між собою.", "Mix up — переплутати. I got the days mixed up — ще один природний варіант."),
    exercise("door-ajar", "Залиш двері прочиненими.", [
        "Leave the door ajar.", "Leave the door slightly open.", "Leave the door a little open.",
        "Leave the door open a little.", "Leave the door open a crack.", "Leave the door cracked open.", "Leave the doors ajar.",
    ], "Йдеться про двері, які залишають трохи відчиненими.", "Ajar означає прочинений. Також можна сказати slightly open або open a crack."),
]);
export const getCampaignExercise = (id) => CAMPAIGN_EXERCISES.find((item) => item.id === id) || null;
