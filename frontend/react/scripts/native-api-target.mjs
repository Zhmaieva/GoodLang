export function resolveNativeApiTarget({override, local = false, interfaces = {}} = {}) {
    if (override?.trim()) return override.trim();
    if (!local) return "https://api.goodlang.app";

    // Prefer Wi-Fi/Ethernet over VPN adapters. A phone cannot reach the Mac's
    // backend through localhost, so embed its private LAN address instead.
    const preferred = ["en0", "en1", "eth0", "wlan0"];
    const names = [...new Set([...preferred, ...Object.keys(interfaces)])];
    for (const name of names) {
        if (/^(utun|tun|tap|lo)/.test(name)) continue;
        const address = (interfaces[name] || []).find((entry) =>
            !entry.internal && (entry.family === "IPv4" || entry.family === 4)
            && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(entry.address),
        );
        if (address) return `http://${address.address}:3000`;
    }
    throw new Error("No local network address found. Connect to Wi-Fi or set GOODLANG_API_BASE_URL explicitly.");
}
