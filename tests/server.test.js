'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const net = require('net');
const { createAppServer } = require('../server/index');
const core = require('../shared/game-core');

function httpJson(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        headers: data
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
          : {}
      },
      (res) => {
        let out = '';
        res.on('data', (chunk) => { out += chunk; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, json: JSON.parse(out) });
          } catch (_e) {
            resolve({ status: res.statusCode, text: out });
          }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function createRawWsClient(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const key = crypto.randomBytes(16).toString('base64');
    const messages = [];
    const waiters = [];
    let upgraded = false;
    let buf = Buffer.alloc(0);

    function dispatch(msg) {
      if (waiters.length > 0) {
        const w = waiters.shift();
        w(msg);
      } else {
        messages.push(msg);
      }
    }

    socket.on('connect', () => {
      socket.write(
        'GET /ws HTTP/1.1\r\n' +
        'Host: 127.0.0.1:' + port + '\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        'Sec-WebSocket-Key: ' + key + '\r\n' +
        'Sec-WebSocket-Version: 13\r\n\r\n'
      );
    });

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) return;
        upgraded = true;
        buf = buf.subarray(idx + 4);
        resolve(client);
      }
      while (buf.length >= 2) {
        const len7 = buf[1] & 0x7f;
        let offset = 2;
        let payloadLen = len7;
        if (len7 === 126) {
          if (buf.length < 4) return;
          payloadLen = buf.readUInt16BE(2);
          offset = 4;
        }
        if (buf.length < offset + payloadLen) return;
        const payload = buf.subarray(offset, offset + payloadLen).toString('utf8');
        buf = buf.subarray(offset + payloadLen);
        try {
          dispatch(JSON.parse(payload));
        } catch (_e) {}
      }
    });

    socket.on('error', reject);

    const client = {
      send(obj) {
        const payload = Buffer.from(JSON.stringify(obj), 'utf8');
        const mask = crypto.randomBytes(4);
        const masked = Buffer.alloc(payload.length);
        for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
        const header = payload.length < 126
          ? Buffer.from([0x81, 0x80 | payload.length])
          : Buffer.from([0x81, 0x80 | 126, (payload.length >> 8) & 0xff, payload.length & 0xff]);
        socket.write(Buffer.concat([header, mask, masked]));
      },
      nextMessage(predicate, timeoutMs = 4000) {
        return new Promise((res, rej) => {
          const timer = setTimeout(() => rej(new Error('WS timeout')), timeoutMs);
          const check = (msg) => {
            if (!predicate || predicate(msg)) {
              clearTimeout(timer);
              res(msg);
            } else {
              waiters.push(check);
            }
          };
          while (messages.length > 0) {
            const m = messages.shift();
            if (!predicate || predicate(m)) {
              clearTimeout(timer);
              res(m);
              return;
            }
          }
          waiters.push(check);
        });
      },
      close() {
        socket.destroy();
      }
    };
  });
}

test('Speedrun leaderboard, Daily Community Wall-of-Shame balloon, and Turn-Based Bomb PK WebSocket', async () => {
  const tmpStore = path.join(os.tmpdir(), 'tap10-v3-test-' + Date.now() + '.json');
  const { server, store } = createAppServer({ storePath: tmpStore });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    // 1. Health & speedrun score submission
    const health = await httpJson(port, 'GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);

    const sub = await httpJson(port, 'POST', '/api/score', {
      userId: 'speed_tester',
      nickname: '闪电手',
      avatar: '⚡',
      burst: true,
      burstMs: 4120,
      pressure: 308,
      maxCombo: 6,
      perfectCount: 6,
      skinId: 'gold'
    });
    assert.equal(sub.status, 200);
    assert.equal(sub.json.ok, true);
    assert.equal(sub.json.rank, 1);

    const lb = await httpJson(port, 'GET', '/api/leaderboard?period=day&userId=speed_tester');
    assert.equal(lb.json.list[0].userId, 'speed_tester');
    assert.equal(lb.json.list[0].displayScore, '4.12s');

    // 2. Daily Community Balloon: pump until exploded -> culprit pinned -> laugh & roast
    const todayKey = core.getShanghaiDateKey();
    const dailyInternal = store.state.dailyBalloons[todayKey];
    dailyInternal.pressure = dailyInternal.secretLimit - 2;

    const p1 = await httpJson(port, 'POST', '/api/daily/pump', {
      userId: 'brave_1',
      nickname: '胆大王',
      avatar: '🦊',
      count: 1
    });
    assert.equal(p1.status, 200);
    assert.equal(p1.json.triggeredExplosion, false);

    const p2 = await httpJson(port, 'POST', '/api/daily/pump', {
      userId: 'unlucky_2',
      nickname: '小王手欠',
      avatar: '🤡',
      count: 1
    });
    assert.equal(p2.status, 200);
    assert.equal(p2.json.triggeredExplosion, true);
    assert.equal(p2.json.daily.exploded, true);
    assert.equal(p2.json.daily.culprit.nickname, '小王手欠');

    const laugh = await httpJson(port, 'POST', '/api/daily/laugh', { userId: 'brave_1' });
    assert.equal(laugh.status, 200);
    assert.ok(laugh.json.laughs >= 2);

    const roast = await httpJson(port, 'POST', '/api/daily/roast', {
      userId: 'brave_1',
      nickname: '胆大王',
      avatar: '🦊',
      text: '哈哈哈哈哈哈直接炸了',
      auditSafeMode: true
    });
    assert.equal(roast.status, 200);
    assert.equal(roast.json.ok, true);

    // 3. Turn-based Bomb PK over WebSocket
    const ws1 = await createRawWsClient(port);
    const ws2 = await createRawWsClient(port);

    ws1.send({ type: 'create_room', userId: 'pk_a', nickname: '玩家甲', avatar: '🐱' });
    const created = await ws1.nextMessage((m) => m.type === 'room_update');
    assert.ok(created.roomCode);

    ws2.send({ type: 'join_room', roomCode: created.roomCode, userId: 'pk_b', nickname: '玩家乙', avatar: '🐶' });
    await ws2.nextMessage((m) => m.type === 'room_update' && m.players.length === 2);

    ws1.send({ type: 'ready', ready: true });
    ws2.send({ type: 'ready', ready: true });
    const started = await ws1.nextMessage((m) => m.type === 'match_start', 5000);
    assert.equal(started.status, 'playing');
    assert.equal(started.secretLimit, undefined); // never leak hidden limit

    const activeWs = started.turnUserId === 'pk_a' ? ws1 : ws2;
    activeWs.send({ type: 'bomb_pump', holdMs: 550 }); // perfect +12
    const afterPump = await ws1.nextMessage((m) => m.type === 'bomb_state');
    assert.equal(afterPump.pressure, 12);
    assert.equal(afterPump.turnTaps, 1);

    activeWs.send({ type: 'bomb_pass' });
    const afterPass = await ws1.nextMessage((m) => m.type === 'bomb_state' && m.turnTaps === 0);
    assert.notEqual(afterPass.turnUserId, started.turnUserId);

    ws1.close();
    ws2.close();
  } finally {
    server.close();
    try { fs.unlinkSync(tmpStore); } catch (_e) {}
  }
});
