// Curated advertising entry exercises. Bump when source, accepted answers, teaching notes or the campaign evaluation prompt/schema change.
export const CAMPAIGN_EXERCISE_VERSION = 2;
const exercise = (id, source, examples, hint, feedback) => Object.freeze({id, source, locale: "uk-UA",
    examples: Object.freeze(examples), hint, feedback});
const UKRAINIAN_EXERCISES = Object.freeze([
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
// Localized ads have their own stable IDs, drafts, cache entries and attribution.
const localizedExercise = (baseId, language, locale, source, hint, feedback) => Object.freeze({
    ...UKRAINIAN_EXERCISES.find(item => item.id === baseId), id: `${baseId}-${language}`, locale, source, hint, feedback,
});
export const CAMPAIGN_EXERCISES = Object.freeze([
    ...UKRAINIAN_EXERCISES,
    localizedExercise("phone-battery", "ko", "ko-KR", "휴대폰 배터리가 다 됐어요.",
        "배터리가 다 된 휴대폰을 영어에서는 작동을 멈춘 것처럼 표현하기도 해요.",
        "My phone died는 휴대폰 배터리가 다 됐다는 뜻으로 자주 쓰는 자연스러운 표현이에요. My phone ran out of battery도 가능해요."),
    localizedExercise("on-my-way", "ko", "ko-KR", "벌써 가고 있어요.",
        "way가 들어가는 관용 표현을 생각해 보세요.",
        "On my way는 목적지를 향해 가고 있다는 뜻이에요. I'm already on my way라고 하면 이미 출발해서 가고 있다는 의미예요."),
    localizedExercise("not-on-purpose", "es", "es-ES", "No lo hice a propósito.",
        "Puedes decir que no tenías intención de hacerlo.",
        "I didn't mean to es una forma breve y natural de decirlo. On purpose significa a propósito."),
    localizedExercise("thanks-reminder", "es", "es-ES", "Menos mal que me lo has recordado.",
        "Para decir que alguien te recordó algo, usa reminded me.",
        "Después de remind suele indicarse la persona: you reminded me. Thanks for reminding me también transmite esta idea de forma natural."),
    localizedExercise("kettle", "it", "it-IT", "Metti su il bollitore.",
        "Si tratta di iniziare a scaldare l'acqua, non soltanto di appoggiare un oggetto su una superficie.",
        "Put the kettle on significa mettere a scaldare il bollitore."),
    localizedExercise("queue", "it", "it-IT", "Sono dietro di te in fila.",
        "Nell'inglese britannico e in quello americano si usano parole diverse per indicare la fila.",
        "In the queue è la variante britannica, in line quella americana. Entrambe vanno bene."),
]);
export const getCampaignExercise = (id) => CAMPAIGN_EXERCISES.find((item) => item.id === id) || null;
export function getNextCampaignExercise(id) {
    const current = getCampaignExercise(id);
    if (!current) return null;
    const exercises = CAMPAIGN_EXERCISES.filter(item => item.locale === current.locale);
    return exercises[(exercises.findIndex(item => item.id === id) + 1) % exercises.length];
}
