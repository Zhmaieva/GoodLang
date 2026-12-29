import {ChatBubble} from "../IonicIcons.jsx";
import "./exercise-context.css";

export default function ExerciseContext({children}) {
    if (!children) return null;
    return <p className="gl-exercise-context">
        <ChatBubble size={16} />
        <span dir="auto">{children}</span>
    </p>;
}
