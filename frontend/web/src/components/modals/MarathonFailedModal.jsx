import React, { useEffect, useState } from "react";
import MarathonInfoModal from "./MarathonInfoModal.jsx";
import { disableMarathonFailedModal } from "../../services/marathonService.js";
import { Button } from "../Buttons.jsx";
import ModalShell from "./ModalShell.jsx";

export default function MarathonFailedModal({
                                                open,
                                                onClose,
                                                theme,
                                                account = null,
                                                ruleIds = [],
                                            }) {
    const [infoOpen, setInfoOpen] = useState(false);

    useEffect(() => {
        if (!open) return;
        setInfoOpen(false);
    }, [open]);

    if (!open) return null;

    const onCloseHandler = () => {
        onClose?.();
    };

    const handleStartNew = () => {
        disableMarathonFailedModal();
        setInfoOpen(true);
    };

    if (infoOpen) {
        return (
            <MarathonInfoModal
                open={true}
                onClose={() => {
                    setInfoOpen(false);
                    onCloseHandler();
                }}
                theme={theme}
                account={account}
                ruleIds={ruleIds}
            />
        );
    }

    return (
        <ModalShell
            open={open}
            id="marathon-failed-modal"
            theme={theme}
            title="Marathon ended"
            subtitle="You can try again"
            onClose={onCloseHandler}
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
                The marathon ended because the tasks were not completed on time.
                <br />
                <br />
                <span style={{ opacity: 0.8 }}>
                    Subscription access has ended.
                </span>
                <br />
                <br />
                <span style={{ opacity: 0.8 }}>
                    Start a new marathon to continue practicing without limits.
                </span>
            </div>

            <Button
                variant="offset"
                compact
                fullWidth
                shadowColor={theme.accent}
                shadowOffset={0}
                onClick={handleStartNew}
                style={{
                    backgroundColor: theme.accent,
                    color: "#fff",
                    borderColor: "transparent",
                    boxShadow: "0 12px 28px rgba(116, 119, 184, 0.16)",
                }}
            >
                Start a new marathon
            </Button>
        </ModalShell>
    );
}
