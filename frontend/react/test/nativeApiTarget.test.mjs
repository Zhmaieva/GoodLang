import assert from "node:assert/strict";
import test from "node:test";
import {resolveNativeApiTarget} from "../scripts/native-api-target.mjs";

test("normal builds use production and explicit API targets take precedence", () => {
    assert.equal(resolveNativeApiTarget(), "https://api.goodlang.app");
    assert.equal(resolveNativeApiTarget({local: true, override: " http://192.168.1.2:3009 "}), "http://192.168.1.2:3009");
});

test("phone test builds use the Wi-Fi address rather than localhost or a VPN", () => {
    assert.equal(resolveNativeApiTarget({local: true, interfaces: {
        utun0: [{address: "10.0.0.9", family: "IPv4", internal: false}],
        lo0: [{address: "127.0.0.1", family: "IPv4", internal: true}],
        en0: [{address: "fe80::1", family: "IPv6", internal: false},
            {address: "192.168.0.15", family: "IPv4", internal: false}],
    }}), "http://192.168.0.15:3000");
});

test("missing LAN configuration fails with guidance instead of silently using production", () => {
    assert.throws(() => resolveNativeApiTarget({local: true}), /GOODLANG_API_BASE_URL/);
});
