export const languages = [
    ['uk-UA','Ukrainian','Українська'], ['ru-RU','Russian','Русский'], ['pl-PL','Polish','Polski'],
    ['de-DE','German','Deutsch'], ['fr-FR','French','Français'], ['es-ES','Spanish','Español'],
    ['it-IT','Italian','Italiano'], ['pt-PT','Portuguese','Português'], ['nl-NL','Dutch','Nederlands'],
    ['sv-SE','Swedish','Svenska'], ['no-NO','Norwegian','Norsk'], ['da-DK','Danish','Dansk'],
    ['fi-FI','Finnish','Suomi'], ['cs-CZ','Czech','Čeština'], ['sk-SK','Slovak','Slovenčina'],
    ['hu-HU','Hungarian','Magyar'], ['ro-RO','Romanian','Română'], ['bg-BG','Bulgarian','Български'],
    ['el-GR','Greek','Ελληνικά'], ['tr-TR','Turkish','Türkçe'], ['zh-CN','Chinese (Simplified)','简体中文'],
    ['ja-JP','Japanese','日本語'], ['ko-KR','Korean','한국어'], ['th-TH','Thai','ไทย'],
    ['vi-VN','Vietnamese','Tiếng Việt'], ['id-ID','Indonesian','Bahasa Indonesia'], ['ms-MY','Malay','Bahasa Melayu'],
    ['he-IL','Hebrew','עברית'], ['ar-SA','Arabic','العربية'],
].map(([locale, name, nativeName]) => ({locale, name, nativeName}));
export const resolveLocale = value => languages.find(item => item.locale.toLowerCase() === String(value).toLowerCase())?.locale
    || languages.find(item => item.locale.split('-')[0] === String(value).toLowerCase().split('-')[0])?.locale || null;
