'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const net = require('net');
const { createAppServer } = require('../server/index');

function createTestClient(port) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString('base64');
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      socket.write(
        'GET /ws HTTP/1.1\r\n' +
        'Host: 127.0.0.1:' + port + '\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        'Sec-WebSocket-Key: ' + key + '\r\n' +
        'Sec-WebSocket-Version: 13\r\n\r\n'
      );
    });

    let upgraded = false;
    let buf = Buffer.alloc(0);
    const messages = [];
    const waiters = [];

    function pushMsg(obj) {
      if (waiters.length > 0) {
        const w = waiters.shift();
        w(obj);
      } else {
        messages.push(obj);
      }
    }

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) return;
        upgraded = true;
        buf = buf.subarray(idx + 4);
        resolve(api);
      }
      while (buf.length >= 2) {
        const b1 = buf[1];
        let len = b1 & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          off = 4;
        }
        if (buf.length < off + len) return;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        try {
          pushMsg(JSON.parse(payload.toString('utf8')));
        } catch (_err) {
          // ignore non-json frames
        }
      }
    });

    socket.on('error', reject);

    const api = {
      send(obj) {
        const payload = Buffer.from(JSON.stringify(obj), 'utf8');
        const mask = crypto.randomBytes(4);
        let header;
        if (payload.length < 126) {
          header = Buffer.alloc(2);
          header[0] = 0x81;
          header[1] = 0x80 | payload.length;
        } else {
          header = Buffer.alloc(4);
          header[0] = 0x81;
          header[1] = 0x80 | 126;
          header.writeUInt16BE(payload.length, 2);
        }
        const masked = Buffer.allocUnsafe(payload.length);
        for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i & 3];
        socket.write(Buffer.concat([header, mask, masked]));
      },
      nextMessage(predicate, timeoutMs = 4000) {
        return new Promise((res, rej) => {
          const timer = setTimeout(() => rej(new Error('WS message timeout')), timeoutMs);
          function check() {
            for (let i = 0; i < messages.length; i++) {
              if (!predicate || predicate(messages[i])) {
                clearTimeout(timer);
                return res(messages.splice(i, 1)[0]);
              }
            }
            waiters.push((m) => {
              if (!predicate || predicate(m)) {
                clearTimeout(timer);
                res(m);
              } else {
                messages.push(m);
                check();
              }
            });
          }
          check();
        });
      },
      close() {
        socket.end();
      }
    };
  });
}

test('HTTP REST APIs (leaderboard, community, likes, challenges) and WebSocket 1v1 PK flow', async (t) => {
  const tmpStore = path.join(os.tmpdir(), 'tap10-test-' + Date.now() + '.json');
  const { server, wss } = createAppServer({ storePath: tmpStore });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = 'http://127.0.0.1:' + port;

  t.after(() => {
    wss.close();
    server.close();
    try { fs.unlinkSync(tmpStore); } catch (_err) {}
  });

  // 1. Health check
  const health = await fetch(base + '/health').then((r) => r.json());
  assert.equal(health.ok, true);

  // 2. Submit 305-tap balloon burst score & verify leaderboard ranking
  const splits = [30, 31, 30, 31, 30, 31, 30, 31, 30, 31];
  const scoreRes = await fetch(base + '/api/score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: 'tester_1',
      nickname: '爆破测试手',
      score: 305,
      splits,
      durationMs: 10000
    })
  }).then((r) => r.json());
  assert.equal(scoreRes.ok, true);
  assert.equal(scoreRes.isNewBest, true);
  assert.equal(scoreRes.rank, 2); // seed_01 has 308

  // 3. Reject cheater score
  const badRes = await fetch(base + '/api/score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'cheater', nickname: '外挂', score: 999 })
  });
  assert.equal(badRes.status, 400);

  // 4. Create community post & toggle like
  const postRes = await fetch(base + '/api/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: 'tester_1',
      nickname: '爆破测试手',
      score: 305,
      splits,
      text: '💥 成功打爆300下气球打卡！'
    })
  }).then((r) => r.json());
  assert.equal(postRes.ok, true);
  assert.equal(postRes.post.score, 305);

  const likeRes = await fetch(base + '/api/posts/' + postRes.post.id + '/like', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'tester_2' })
  }).then((r) => r.json());
  assert.equal(likeRes.ok, true);
  assert.equal(likeRes.likes, 1);
  assert.equal(likeRes.liked, true);

  // 5. Create async challenge & record attempt
  const chRes = await fetch(base + '/api/challenges', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'tester_1', nickname: '测试快手', score: 100, splits })
  }).then((r) => r.json());
  assert.equal(chRes.ok, true);
  const attRes = await fetch(base + '/api/challenges/' + chRes.challenge.id + '/attempt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'tester_2', nickname: '挑战者', score: 104 })
  }).then((r) => r.json());
  assert.equal(attRes.ok, true);
  assert.equal(attRes.attempt.win, true);

  // 6. WebSocket 1v1 room creation, join, and ready -> countdown
  const c1 = await createTestClient(port);
  const c2 = await createTestClient(port);
  t.after(() => {
    c1.close();
    c2.close();
  });

  await c1.nextMessage((m) => m.type === 'welcome');
  await c2.nextMessage((m) => m.type === 'welcome');

  c1.send({ type: 'create_room', userId: 'p1', nickname: '大拇指1号' });
  const created = await c1.nextMessage((m) => m.type === 'room_update');
  assert.match(created.roomCode, /^\d{4}$/);

  c2.send({ type: 'join_room', userId: 'p2', nickname: '大拇指2号', roomCode: created.roomCode });
  const joined = await c2.nextMessage((m) => m.type === 'room_update' && m.players.length === 2);
  assert.equal(joined.players.length, 2);

  c1.send({ type: 'ready', userId: 'p1', ready: true });
  c2.send({ type: 'ready', userId: 'p2', ready: true });
  const cd = await c1.nextMessage((m) => m.type === 'countdown');
  assert.equal(cd.count, 3);
});
