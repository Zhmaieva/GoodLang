import React from "react";
import { Button } from "../Buttons.jsx";
import ModalShell from "./ModalShell.jsx";

export default function DailyTasksNeedMorePracticeModal({
                                                            open,
                                                            onClose,
                                                            theme,
                                                        }) {
    const contentBoxStyle = {
        marginBottom: 12,
        textAlign: "left",
        color: theme.text,
        fontWeight: 400,
        lineHeight: 1.35,
        fontSize: 14.5,
    };

    return (
        <ModalShell
            open={open}
            id="marathon-daily-more-modal"
            theme={theme}
            title="Tasks completed"
            subtitle="A little more practice is needed"
            onClose={onClose}
            maxWidth={500}
        >
            <div style={contentBoxStyle}>
                Today’s tasks are complete, but some rules need more practice to continue the marathon.
            </div>

            <div style={{ ...contentBoxStyle, marginBottom: 20 }}>
                <span style={{ opacity: 0.85 }}>
                    Finish your practice{" "}
                </span>
                <span style={{ color: "#000", opacity: 1 }}>
                    before the deadline
                </span>
                <span style={{ opacity: 0.85 }}>
                     to stay in the marathon.
                </span>
            </div>

            <Button
                variant="offset"
                compact
                fullWidth
                shadowColor={theme.accent}
                shadowOffset={0}
                onClick={onClose}
                style={{
                    backgroundColor: theme.accent,
                    color: "#fff",
                    borderColor: "transparent",
                    boxShadow: "0 12px 28px rgba(116, 119, 184, 0.16)",
                }}
            >
                OK
            </Button>
        </ModalShell>
    );
}
