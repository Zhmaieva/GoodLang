import IonicText from "./IonicText.jsx";
import React from "react";

export default function Examples({ items, theme, fontSize }) {
    const border = theme?.border ?? "#e1e2dc";
    const surface = theme?.surface ?? "#fff";
    const text = theme?.text ?? "#1c1c1a";
    const muted = theme?.muted ?? "#767676";

    const block = {
        background: surface,
        border: `1px solid ${border}`,
        borderRadius: 14,
        padding: "14px 16px",
        margin: "8px 0",
    };

    const en = {
        fontSize,
        fontWeight: 400,
        color: text,
        fontFamily: 'var(--font-family-base)',
    };

    const ua = {
        fontSize,
        color: muted,
        marginTop: 2,
        fontWeight: 400,
        fontFamily: 'var(--font-family-base)',
    };

    return (
        <div>
            {items.map(([enText, uaText], idx) => (
                <div key={idx} style={block}>
                    <div style={en}><IonicText>{enText}</IonicText></div>
                    <div style={ua}><IonicText>{uaText}</IonicText></div>
                </div>
            ))}
        </div>
    );
}
