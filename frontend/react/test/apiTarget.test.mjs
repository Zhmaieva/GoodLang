import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveApiTarget} from '../src/services/apiTarget.mjs';
test('phone development uses the Mac Metro address for the local backend', () => {
    assert.equal(resolveApiTarget({development:true,hostUri:'192.168.0.15:8081',platform:'ios'}),'http://192.168.0.15:3000');
});
test('release and explicit API configurations remain unchanged', () => {
    assert.equal(resolveApiTarget({development:false,hostUri:'192.168.0.15:8081'}),'https://api.goodlang.app');
    assert.equal(resolveApiTarget({development:true,autoLocal:false,configured:'https://test.example',hostUri:'192.168.0.15:8081'}),'https://test.example');
});
test('Android emulator loopback uses its host alias, tunnels never become API hosts', () => {
    assert.equal(resolveApiTarget({development:true,hostUri:'localhost:8081',platform:'android'}),'http://10.0.2.2:3000');
    assert.equal(resolveApiTarget({development:true,hostUri:'example.exp.direct:80'}),'https://api.goodlang.app');
});
