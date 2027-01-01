import microphoneSvg from "../assets/ionicons/mic-outline.svg?raw";
import stopCircleSvg from "../assets/ionicons/stop-circle-outline.svg?raw";
import chatbubbleSvg from "../assets/ionicons/chatbubble-outline.svg?raw";
import phoneSvg from "../assets/ionicons/phone-portrait-outline.svg?raw";
import {resolveIconSize, iconStrokeWidth, prepareIonicSvg} from "./ionicSvg.js";
import svg0 from "../assets/ionicons/albums-outline.svg?raw";
import svg1 from "../assets/ionicons/arrow-back-outline.svg?raw";
import svg2 from "../assets/ionicons/arrow-forward-outline.svg?raw";
import svg3 from "../assets/ionicons/book-outline.svg?raw";
import svg4 from "../assets/ionicons/bulb-outline.svg?raw";
import svg5 from "../assets/ionicons/checkmark-outline.svg?raw";
import svg6 from "../assets/ionicons/chevron-back-outline.svg?raw";
import svg7 from "../assets/ionicons/chevron-down-outline.svg?raw";
import svg8 from "../assets/ionicons/chevron-forward-outline.svg?raw";
import svg9 from "../assets/ionicons/chevron-up-outline.svg?raw";
import svg10 from "../assets/ionicons/close-outline.svg?raw";
import svg11 from "../assets/ionicons/create-outline.svg?raw";
import svg12 from "../assets/ionicons/desktop-outline.svg?raw";
import svg13 from "../assets/ionicons/diamond-outline.svg?raw";
import svg14 from "../assets/ionicons/document-text-outline.svg?raw";
import svg15 from "../assets/ionicons/flower-outline.svg?raw";
import svg16 from "../assets/ionicons/globe-outline.svg?raw";
import svg17 from "../assets/ionicons/home-outline.svg?raw";
import svg18 from "../assets/ionicons/layers-outline.svg?raw";
import svg19 from "../assets/ionicons/leaf-outline.svg?raw";
import svg20 from "../assets/ionicons/lock-closed-outline.svg?raw";
import svg21 from "../assets/ionicons/log-out-outline.svg?raw";
import svg22 from "../assets/ionicons/mail-outline.svg?raw";
import svg23 from "../assets/ionicons/nutrition-outline.svg?raw";
import svg24 from "../assets/ionicons/pencil-outline.svg?raw";
import svg25 from "../assets/ionicons/person-circle-outline.svg?raw";
import svg26 from "../assets/ionicons/print-outline.svg?raw";
import svg27 from "../assets/ionicons/school-outline.svg?raw";
import svg28 from "../assets/ionicons/search-outline.svg?raw";
import svg29 from "../assets/ionicons/settings-outline.svg?raw";
import svg30 from "../assets/ionicons/shield-checkmark-outline.svg?raw";
import svg31 from "../assets/ionicons/sparkles-outline.svg?raw";
import svg32 from "../assets/ionicons/stats-chart-outline.svg?raw";
import svg33 from "../assets/ionicons/sync-outline.svg?raw";
import svg34 from "../assets/ionicons/cloud-outline.svg?raw";
import svg35 from "../assets/ionicons/refresh-outline.svg?raw";
import svg36 from "../assets/ionicons/eye-outline.svg?raw";
import svg38 from "../assets/ionicons/card-outline.svg?raw";
import svg37 from "../assets/ionicons/shuffle-outline.svg?raw";

import infoSvg from "../assets/ionicons/information-circle-outline.svg?raw";
import warningSvg from "../assets/ionicons/warning-outline.svg?raw";
import trophySvg from "../assets/ionicons/trophy-outline.svg?raw";

// Official Ionicons SVGs are inlined so icons work in the offline Expo WebView.
// The assets are trusted build-time files, never user-provided HTML.
function icon(name, svg) {
    function IonicIcon({size = "navigation", color = "currentColor", mirrored, style, ...props}) {
        const pixels = resolveIconSize(size);
        const {viewBox, body} = prepareIonicSvg(svg, iconStrokeWidth(size), name);
        const {weight, ...svgProps} = props;
        const labelled = props["aria-label"] || props["aria-labelledby"];
        return <svg xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} width={pixels} height={pixels}
            fill="currentColor" color={color} role={labelled ? "img" : undefined}
            aria-hidden={labelled ? undefined : true} focusable="false" data-ionicon={name} data-icon-size={pixels} data-weight={weight}
            style={{display: "inline-block", verticalAlign: "middle", flexShrink: 0, width: pixels, height: pixels,
                ...(mirrored ? {transform: "scaleX(-1)"} : {}), ...style}}
            {...svgProps} dangerouslySetInnerHTML={{__html: body}} />;
    }
    IonicIcon.displayName = `Ionicon(${name})`;
    return IonicIcon;
}

export const AppleLogo = icon("nutrition-outline", svg23);
export const ArrowLeft = icon("arrow-back-outline", svg1);
export const ArrowRight = icon("arrow-forward-outline", svg2);
export const BookOpen = icon("book-outline", svg3);
export const BracketsCurly = icon("book-outline", svg3);
export const Brain = icon("school-outline", svg27);
export const CaretDown = icon("chevron-down-outline", svg7);
export const CaretLeft = icon("chevron-back-outline", svg6);
export const CaretRight = icon("chevron-forward-outline", svg8);
export const CaretUp = icon("chevron-up-outline", svg9);
export const CreditCard = icon("card-outline", svg38);
export const ChartBar = icon("stats-chart-outline", svg32);
export const Check = icon("checkmark-outline", svg5);
export const Cloud = icon("cloud-outline", svg34);
export const CrownSimple = icon("diamond-outline", svg13);
export const Desktop = icon("desktop-outline", svg12);
export const EnvelopeSimple = icon("mail-outline", svg22);
export const Eye = icon("eye-outline", svg36);
export const FilePdf = icon("document-text-outline", svg14);
export const Flower = icon("flower-outline", svg15);
export const GearSix = icon("settings-outline", svg29);
export const GlobeHemisphereWest = icon("globe-outline", svg16);
export const House = icon("home-outline", svg17);
export const Lightbulb = icon("bulb-outline", svg4);
export const LockKey = icon("lock-closed-outline", svg20);
export const MagnifyingGlass = icon("search-outline", svg28);
export const Note = icon("document-text-outline", svg14);
export const PencilSimple = icon("pencil-outline", svg24);
export const PencilSimpleLine = icon("create-outline", svg11);
export const Printer = icon("print-outline", svg26);
export const Refresh = icon("refresh-outline", svg35);
export const ShieldCheck = icon("shield-checkmark-outline", svg30);
export const Shuffle = icon("shuffle-outline", svg37);
export const SignOut = icon("log-out-outline", svg21);
export const Sparkle = icon("sparkles-outline", svg31);
export const SpinnerGap = icon("sync-outline", svg33);
export const Stack = icon("layers-outline", svg18);
export const TextAa = icon("albums-outline", svg0);
export const Tree = icon("leaf-outline", svg19);
export const UserCircle = icon("person-circle-outline", svg25);
export const X = icon("close-outline", svg10);

export const InformationCircle = icon("information-circle-outline", infoSvg);
export const Warning = icon("warning-outline", warningSvg);
export const Trophy = icon("trophy-outline", trophySvg);

export const DeviceMobile = icon("phone-portrait-outline", phoneSvg);

export const ChatBubble = icon("chatbubble-outline", chatbubbleSvg);

export const Microphone = icon("mic-outline", microphoneSvg);
export const StopCircle = icon("stop-circle-outline", stopCircleSvg);
