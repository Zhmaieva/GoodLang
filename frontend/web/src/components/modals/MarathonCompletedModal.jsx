import IonicText from "../IonicText.jsx";
import React from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../Buttons.jsx";
import ModalShell from "./ModalShell.jsx";

export default function MarathonCompletedModal({
                                                   open,
                                                   onClose,
                                                   theme,
                                               }) {
    let navigate;
    try {
        // eslint-disable-next-line react-hooks/rules-of-hooks
        navigate = useNavigate();
    } catch {
        navigate = null;
    }

    const goToAnalytics = () => {
        onClose?.();
        if (navigate) navigate("/analytics");
        else window.location.href = "/analytics";
    };

    return (
        <ModalShell
            open={open}
            id="marathon-completed-modal"
            theme={theme}
            title={<IonicText>{"Marathon completed 🎉"}</IonicText>}
            subtitle="7 days — 7 rules — complete"
            onClose={onClose}
            maxWidth={480}
        >
            <div
                style={{
                    marginBottom: 20,
                    textAlign: "left",
                    color: theme.text,
                    fontWeight: 400,
                    lineHeight: 1.35,
                    fontSize: 14.5,
                }}
            >
                Congratulations! You completed the marathon.<br />
                <span style={{ opacity: 0.8 }}>
                    See your progress on the Grammar page.
                </span>
            </div>

            <Button
                variant="offset"
                compact
                fullWidth
                shadowColor={theme.accent}
                shadowOffset={0}
                onClick={goToAnalytics}
                style={{
                    backgroundColor: theme.dark,
                    color: "#fff",
                    borderColor: "transparent",
                    boxShadow: "0 12px 28px rgba(89, 121, 66, 0.16)",
                }}
            >
                View my progress
            </Button>
        </ModalShell>
    );
}
