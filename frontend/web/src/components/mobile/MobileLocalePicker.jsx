import MobileSheet from "./MobileSheet.jsx";
import LocalePickerContent from "./LocalePickerContent.jsx";
import "./mobile-locale.css";

export default function MobileLocalePicker({onClose, onContinue, title = "What's your native language?", confirmLabel = "Continue", ...pickerProps}) {
    return <MobileSheet title={title} className="gl-locale-sheet" onClose={onClose}
        footer={<button type="button" className="gl-locale-continue" disabled={!pickerProps.selected} onClick={onContinue}>{confirmLabel}</button>}>
        <LocalePickerContent {...pickerProps} />
    </MobileSheet>;
}
