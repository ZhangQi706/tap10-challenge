'use strict';

const core = require('../shared/game-core');

function genRoomCode(existing) {
  for (let i = 0; i < 40; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!existing.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

class PkManager {
  constructor(store) {
    this.store = store;
    this.rooms = new Map();
    this.clientMeta = new Map();
    this.matchQueue = [];
  }

  getOnlineCount() {
    return Math.max(1, this.clientMeta.size);
  }

  attach(ws) {
    const meta = {
      ws,
      userId: 'ws_' + Math.random().toString(36).slice(2, 10),
      nickname: '神秘选手',
      roomCode: null
    };
    this.clientMeta.set(ws, meta);

    ws.send({
      type: 'welcome',
      onlineCount: this.getOnlineCount()
    });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch (_err) {
        return;
      }
      this._handleMessage(ws, meta, msg);
    });

    ws.on('close', () => {
      this._removeFromQueue(ws);
      this._leaveRoom(ws, meta);
      this.clientMeta.delete(ws);
    });
  }

  _handleMessage(ws, meta, msg) {
    const type = msg && msg.type;
    if (msg.userId) meta.userId = String(msg.userId).slice(0, 48);
    if (msg.nickname) meta.nickname = core.sanitizeNickname(msg.nickname);

    if (type === 'ping') {
      ws.send({ type: 'pong', onlineCount: this.getOnlineCount() });
      return;
    }

    if (type === 'create_room') {
      this._removeFromQueue(ws);
      this._leaveRoom(ws, meta);
      const code = genRoomCode(this.rooms);
      const room = this._createRoomObject(code, meta);
      this.rooms.set(code, room);
      meta.roomCode = code;
      this._broadcastRoom(room, 'room_update');
      return;
    }

    if (type === 'join_room') {
      this._removeFromQueue(ws);
      const code = String(msg.roomCode || '').trim();
      const room = this.rooms.get(code);
      if (!room) {
        ws.send({ type: 'error', message: '未找到房间号 ' + code + '，请核对后重试' });
        return;
      }
      if (room.players.length >= 2) {
        ws.send({ type: 'error', message: '该房间已满员（2/2）' });
        return;
      }
      if (room.status !== 'waiting') {
        ws.send({ type: 'error', message: '该房间对局正在进行中' });
        return;
      }
      this._leaveRoom(ws, meta);
      meta.roomCode = code;
      room.players.push(this._makePlayer(meta, false));
      this._broadcastRoom(room, 'room_update');
      return;
    }

    if (type === 'quick_match') {
      this._leaveRoom(ws, meta);
      this._removeFromQueue(ws);

      // Look for another waiting player
      while (this.matchQueue.length > 0) {
        const peerWs = this.matchQueue.shift();
        const peerMeta = this.clientMeta.get(peerWs);
        if (peerWs === ws || !peerMeta || peerWs.closed || peerMeta.roomCode) {
          continue;
        }
        const code = genRoomCode(this.rooms);
        const room = this._createRoomObject(code, peerMeta);
        room.players.push(this._makePlayer(meta, false));
        room.players[0].ready = true;
        room.players[1].ready = true;
        this.rooms.set(code, room);
        peerMeta.roomCode = code;
        meta.roomCode = code;
        this._broadcastRoom(room, 'room_update');
        this._startCountdown(room);
        return;
      }

      this.matchQueue.push(ws);
      ws.send({
        type: 'matching',
        onlineCount: this.getOnlineCount(),
        message: '正在匹配在线对手…'
      });
      return;
    }

    if (type === 'cancel_match') {
      this._removeFromQueue(ws);
      ws.send({ type: 'match_cancelled' });
      return;
    }

    if (type === 'leave_room') {
      this._removeFromQueue(ws);
      this._leaveRoom(ws, meta);
      ws.send({ type: 'left_room' });
      return;
    }

    const room = meta.roomCode ? this.rooms.get(meta.roomCode) : null;
    if (!room) return;
    const player = room.players.find((p) => p.ws === ws);
    if (!player) return;

    if (type === 'ready' || type === 'rematch') {
      if (room.status === 'finished') {
        room.status = 'waiting';
        room.players.forEach((p) => {
          p.score = 0;
          p.splits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
          p.lastTapAt = 0;
          p.ready = p.ws === ws;
        });
        this._broadcastRoom(room, 'room_update');
        return;
      }
      if (room.status !== 'waiting') return;
      player.ready = msg.ready !== false;
      this._broadcastRoom(room, 'room_update');
      if (room.players.length === 2 && room.players.every((p) => p.ready)) {
        this._startCountdown(room);
      }
      return;
    }

    if (type === 'tap') {
      if (room.status !== 'playing') return;
      const now = Date.now();
      const elapsed = now - room.startAt;
      if (elapsed < 0 || elapsed > core.DURATION_MS + 150) return;
      if (player.score >= core.MAX_VALID_TAPS) return;
      const delta = Math.max(1, Math.min(3, Math.floor(Number(msg.delta) || 1)));
      if (now - player.lastTapAt < core.MIN_TAP_INTERVAL_MS * delta - 6) return;
      const secIdx = Math.min(9, Math.max(0, Math.floor(elapsed / 1000)));
      if (player.splits[secIdx] + delta > core.MAX_SECOND_TAPS) return;
      player.lastTapAt = now;
      player.score = Math.min(core.MAX_VALID_TAPS, player.score + delta);
      player.splits[secIdx] += delta;
    }
  }

  _createRoomObject(code, hostMeta) {
    return {
      code,
      status: 'waiting', // waiting | countdown | playing | finished
      players: [this._makePlayer(hostMeta, true)],
      countdownTimer: null,
      tickTimer: null,
      startAt: 0,
      endAt: 0
    };
  }

  _makePlayer(meta, isHost) {
    return {
      ws: meta.ws,
      userId: meta.userId,
      nickname: meta.nickname,
      isHost,
      ready: false,
      score: 0,
      splits: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      lastTapAt: 0
    };
  }

  _removeFromQueue(ws) {
    const idx = this.matchQueue.indexOf(ws);
    if (idx >= 0) this.matchQueue.splice(idx, 1);
  }

  _clearTimers(room) {
    if (room.countdownTimer) {
      clearInterval(room.countdownTimer);
      room.countdownTimer = null;
    }
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
  }

  _leaveRoom(ws, meta) {
    if (!meta.roomCode) return;
    const code = meta.roomCode;
    meta.roomCode = null;
    const room = this.rooms.get(code);
    if (!room) return;
    room.players = room.players.filter((p) => p.ws !== ws);
    if (room.players.length === 0) {
      this._clearTimers(room);
      this.rooms.delete(code);
      return;
    }
    this._clearTimers(room);
    room.status = 'waiting';
    room.players[0].isHost = true;
    room.players[0].ready = false;
    room.players[0].score = 0;
    room.players[0].splits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    this._broadcastRoom(room, 'opponent_left');
  }

  _startCountdown(room) {
    this._clearTimers(room);
    room.status = 'countdown';
    room.players.forEach((p) => {
      p.score = 0;
      p.splits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      p.lastTapAt = 0;
    });
    let left = 3;
    this._broadcastRoom(room, 'countdown', { count: left });
    room.countdownTimer = setInterval(() => {
      left -= 1;
      if (left > 0) {
        this._broadcastRoom(room, 'countdown', { count: left });
      } else {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
        this._startMatch(room);
      }
    }, 900);
  }

  _startMatch(room) {
    room.status = 'playing';
    room.startAt = Date.now();
    room.endAt = room.startAt + core.DURATION_MS;
    this._broadcastRoom(room, 'match_start', {
      durationMs: core.DURATION_MS,
      remainingMs: core.DURATION_MS
    });

    room.tickTimer = setInterval(() => {
      const remainingMs = Math.max(0, room.endAt - Date.now());
      this._broadcastRoom(room, 'match_tick', { remainingMs });
      if (remainingMs <= 0) {
        this._finishMatch(room);
      }
    }, 66);
  }

  _finishMatch(room) {
    this._clearTimers(room);
    room.status = 'finished';

    // Persist valid scores to global leaderboard
    room.players.forEach((p) => {
      p.ready = false;
      if (p.score > 0 && this.store) {
        this.store.submitScore({
          userId: p.userId,
          nickname: p.nickname,
          score: p.score,
          splits: p.splits,
          durationMs: core.DURATION_MS,
          platform: 'pk'
        });
      }
    });

    const p0 = room.players[0];
    const p1 = room.players[1];
    let winnerId = null;
    if (p0 && p1) {
      if (p0.score > p1.score) winnerId = p0.userId;
      else if (p1.score > p0.score) winnerId = p1.userId;
    }

    this._broadcastRoom(room, 'match_result', {
      winnerId,
      isDraw: Boolean(p0 && p1 && p0.score === p1.score),
      remainingMs: 0
    });
  }

  _broadcastRoom(room, type, extra = {}) {
    const publicPlayers = room.players.map((p) => ({
      userId: p.userId,
      nickname: p.nickname,
      isHost: p.isHost,
      ready: p.ready,
      score: p.score,
      splits: p.splits,
      tier: core.getTier(p.score)
    }));

    for (const p of room.players) {
      p.ws.send(Object.assign({
        type,
        roomCode: room.code,
        status: room.status,
        selfUserId: p.userId,
        players: publicPlayers,
        onlineCount: this.getOnlineCount()
      }, extra));
    }
  }
}

module.exports = { PkManager };
