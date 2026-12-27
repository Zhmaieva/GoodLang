export function checkoutPresentation(client, frontendUrl) {
    return client === 'native' ? {ui_mode: 'hosted', success_url: `${frontendUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${frontendUrl}/`}
        : {ui_mode: 'embedded', return_url: `${frontendUrl}/payment/success`};
}
