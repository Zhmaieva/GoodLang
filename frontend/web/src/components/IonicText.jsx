import {Fragment} from "react";
import {ionicSymbolHtml, splitIonicSymbols} from "./ionicSymbols.js";

// Text stays escaped by React; only our vendored Ionicons are inserted as SVG.
export default function IonicText({children}) {
    if (typeof children !== "string") return children;
    return splitIonicSymbols(children).map((part, index) => part.text !== undefined
        ? <Fragment key={index}>{part.text}</Fragment>
        : <span key={index} dangerouslySetInnerHTML={{__html: ionicSymbolHtml(part.symbol)}} />);
}
