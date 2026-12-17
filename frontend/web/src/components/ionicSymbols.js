import {prepareIonicSvg} from "./ionicSvg.js";
import check from "../assets/ionicons/checkmark-outline.svg?raw";
import close from "../assets/ionicons/close-outline.svg?raw";
import forward from "../assets/ionicons/arrow-forward-outline.svg?raw";
import back from "../assets/ionicons/arrow-back-outline.svg?raw";
import info from "../assets/ionicons/information-circle-outline.svg?raw";
import warning from "../assets/ionicons/warning-outline.svg?raw";
import trophy from "../assets/ionicons/trophy-outline.svg?raw";
import down from "../assets/ionicons/chevron-down-outline.svg?raw";

const checkIcon = {svg: check, name: "checkmark-outline", label: "Correct"};
const closeIcon = {svg: close, name: "close-outline", label: "Incorrect"};
const nextIcon = {svg: forward, name: "arrow-forward-outline", label: "to"};
const downIcon = {svg: down, name: "chevron-down-outline"};
const completed = {svg: trophy, name: "trophy-outline"};
const symbols = new Map([
    ...["✓", "✔", "✅"].map((symbol) => [symbol, checkIcon]),
    ...["×", "✕", "✖", "❌"].map((symbol) => [symbol, closeIcon]),
    ["→", nextIcon], ["←", {svg: back, name: "arrow-back-outline", label: "from"}],
    ...["ⓘ", "ℹ"].map((symbol) => [symbol, {svg: info, name: "information-circle-outline", label: "Information"}]),
    ["⚠", {svg: warning, name: "warning-outline", label: "Warning"}],
    ["🎉", completed], ["💪", completed], ...["▾", "▼"].map((symbol) => [symbol, downIcon]),
]);
const marker = /[✓✔✅×✕✖❌→←ⓘℹ⚠🎉💪▾▼]\uFE0F?/gu;
export function splitIonicSymbols(value) {
    const text = String(value ?? "");
    const parts = [];
    let last = 0;
    for (const match of text.matchAll(marker)) {
        if (match.index > last) parts.push({text: text.slice(last, match.index)});
        parts.push({symbol: match[0].replace(/\uFE0F/g, ""), icon: symbols.get(match[0].replace(/\uFE0F/g, ""))});
        last = match.index + match[0].length;
    }
    if (last < text.length) parts.push({text: text.slice(last)});
    return parts;
}
export function ionicSymbolHtml(symbol) {
    const icon = symbols.get(symbol);
    if (!icon) return "";
    const {viewBox, body} = prepareIonicSvg(icon.svg, undefined, icon.name);
    return `<svg xmlns="http://www.w3.org/2000/svg" data-ionicon="${icon.name}" viewBox="${viewBox}" width="1em" height="1em" fill="currentColor" focusable="false" ${icon.label ? `role="img" aria-label="${icon.label}"` : 'aria-hidden="true"'} style="display:inline-block;vertical-align:-.15em;flex-shrink:0;width:1em;height:1em">${body}</svg>`;
}

// Only bundled teaching HTML goes here. User answers stay escaped React text.
// Walking text nodes preserves attributes, markup and existing inline icons.
export function withIonicSymbols(html, documentRef = globalThis.document) {
    if (!html || !documentRef) return html;
    const template = documentRef.createElement("template");
    template.innerHTML = String(html);
    const walker = documentRef.createTreeWalker(template.content, 4);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
        if (node.parentElement?.closest("svg, script, style, code, pre, textarea")) continue;
        const parts = splitIonicSymbols(node.nodeValue);
        if (!parts.some((part) => part.icon)) continue;
        const replacement = documentRef.createDocumentFragment();
        for (const part of parts) {
            if (part.text !== undefined) replacement.appendChild(documentRef.createTextNode(part.text));
            else {
                const icon = documentRef.createElement("template");
                icon.innerHTML = ionicSymbolHtml(part.symbol);
                replacement.appendChild(icon.content);
            }
        }
        node.replaceWith(replacement);
    }
    return template.innerHTML;
}
