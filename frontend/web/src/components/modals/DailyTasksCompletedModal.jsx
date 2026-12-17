import IonicText from "../IonicText.jsx";
import React from "react";
import { Button } from "../Buttons.jsx";
import ModalShell from "./ModalShell.jsx";

export default function DailyTasksCompletedModal({
                                                     open,
                                                     onClose,
                                                     theme,
                                                 }) {
    const contentBoxStyle = {
        marginBottom: 20,
        textAlign: "left",
        color: theme.text,
        fontWeight: 400,
        lineHeight: 1.35,
        fontSize: 14.5,
    };

    return (
        <ModalShell
            open={open}
            id="marathon-daily-completed-modal"
            theme={theme}
            title={<IonicText>{"That’s it for today 💪"}</IonicText>}
            subtitle="Today’s marathon tasks are complete"
            onClose={onClose}
            maxWidth={480}
        >
            <div style={contentBoxStyle}>
                You’re done for today.<br />
                <span style={{ opacity: 0.8 }}>
                    Continue with free practice or wait for the next marathon day.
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
                    backgroundColor: theme.dark,
                    color: "#fff",
                    borderColor: "transparent",
                    boxShadow: "0 12px 28px rgba(89, 121, 66, 0.16)",
                }}
            >
                OK
            </Button>
        </ModalShell>
    );
}
