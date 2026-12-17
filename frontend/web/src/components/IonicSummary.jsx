import {CaretDown} from "./IonicIcons.jsx";
import "./ionic-summary.css";

export default function IonicSummary({children, className = "", ...props}) {
    return <summary {...props} className={`gl-ionic-summary ${className}`}>
        <CaretDown size="inline" aria-hidden="true" />
        <span className="gl-ionic-summary-label">{children}</span>
    </summary>;
}
