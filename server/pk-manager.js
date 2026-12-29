'use strict';

const core = require('../shared/game-core');

function genRoomCode(existing) {
  for (let i = 0; i < 40; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!existing.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function randomSecretLimit() {
  const min = core.BOMB_PK_CONFIG.minLimit;
  const max = core.BOMB_PK_CONFIG.maxLimit;
  return min + Math.floor(Math.random() * (max - min + 1));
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
      nickname: '拆弹侠',
      avatar: '🎈',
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
    if (msg.avatar) meta.avatar = String(msg.avatar).slice(0, 4);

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
        message: '正在匹配拆弹对手…'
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
    const playerIdx = room.players.findIndex((p) => p.ws === ws);
    if (playerIdx < 0) return;
    const player = room.players[playerIdx];

    if (type === 'ready' || type === 'rematch') {
      if (room.status === 'finished') {
        room.status = 'waiting';
        room.pressure = 0;
        room.turnTaps = 0;
        room.lastAction = null;
        room.players.forEach((p) => {
          p.totalPumps = 0;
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

    if (type === 'bomb_pump') {
      if (room.status !== 'playing') return;
      if (room.turnIndex !== playerIdx) return;
      if (room.turnTaps >= core.BOMB_PK_CONFIG.maxTurnTaps) return;

      const holdMs = Math.max(0, Math.min(2000, Number(msg.holdMs) || 40));
      const outcome = core.evaluateChargeRelease(holdMs, 0, 'bomb');
      const gain = Math.max(1, outcome.gain);
      this._applyBombPump(room, playerIdx, gain, outcome.kind, outcome.label);
      return;
    }

    if (type === 'bomb_pass') {
      if (room.status !== 'playing') return;
      if (room.turnIndex !== playerIdx) return;
      if (room.turnTaps < core.BOMB_PK_CONFIG.minTurnTaps) {
        ws.send({ type: 'error', message: '每回合至少要打 1 下才能交棒！' });
        return;
      }
      this._passTurn(room, player.nickname + ' 惊险交棒！');
    }
  }

  _applyBombPump(room, playerIdx, gain, kind, label) {
    const player = room.players[playerIdx];
    room.turnTaps += 1;
    room.pressure += gain;
    player.totalPumps += gain;
    room.lastAction = {
      userId: player.userId,
      nickname: player.nickname,
      kind,
      gain,
      label,
      at: Date.now()
    };

    if (room.pressure >= room.secretLimit) {
      this._finishBombMatch(room, playerIdx);
      return;
    }

    if (room.turnTaps >= core.BOMB_PK_CONFIG.maxTurnTaps) {
      this._passTurn(room, player.nickname + ' 打满 10 下自动交棒！');
      return;
    }

    this._broadcastRoom(room, 'bomb_state');
  }

  _passTurn(room, note) {
    room.turnIndex = 1 - room.turnIndex;
    room.turnTaps = 0;
    room.turnEndsAt = Date.now() + core.BOMB_PK_CONFIG.turnDurationMs;
    room.lastAction = {
      kind: 'pass',
      label: note || '轮到对方打气！',
      at: Date.now()
    };
    this._broadcastRoom(room, 'bomb_state');
  }

  _createRoomObject(code, hostMeta) {
    return {
      code,
      status: 'waiting', // waiting | countdown | playing | finished
      players: [this._makePlayer(hostMeta, true)],
      secretLimit: 80,
      pressure: 0,
      turnIndex: 0,
      turnTaps: 0,
      turnEndsAt: 0,
      lastAction: null,
      countdownTimer: null,
      tickTimer: null
    };
  }

  _makePlayer(meta, isHost) {
    return {
      ws: meta.ws,
      userId: meta.userId,
      nickname: meta.nickname,
      avatar: meta.avatar || '🎈',
      isHost,
      ready: false,
      totalPumps: 0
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
    room.pressure = 0;
    room.turnTaps = 0;
    room.players[0].isHost = true;
    room.players[0].ready = false;
    room.players[0].totalPumps = 0;
    this._broadcastRoom(room, 'opponent_left');
  }

  _startCountdown(room) {
    this._clearTimers(room);
    room.status = 'countdown';
    room.pressure = 0;
    room.turnTaps = 0;
    room.lastAction = null;
    room.players.forEach((p) => {
      p.totalPumps = 0;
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
        this._startBombMatch(room);
      }
    }, 800);
  }

  _startBombMatch(room) {
    room.status = 'playing';
    room.secretLimit = randomSecretLimit();
    room.pressure = 0;
    room.turnIndex = Math.random() < 0.5 ? 0 : 1;
    room.turnTaps = 0;
    room.turnEndsAt = Date.now() + core.BOMB_PK_CONFIG.turnDurationMs;
    room.lastAction = {
      kind: 'start',
      label: room.players[room.turnIndex].nickname + ' 先手打气！',
      at: Date.now()
    };
    this._broadcastRoom(room, 'match_start');

    room.tickTimer = setInterval(() => {
      if (room.status !== 'playing') return;
      const leftMs = Math.max(0, room.turnEndsAt - Date.now());
      if (leftMs <= 0) {
        if (room.turnTaps < core.BOMB_PK_CONFIG.minTurnTaps) {
          this._applyBombPump(room, room.turnIndex, 1, 'tap', '超时自动 +1');
          if (room.status === 'playing') {
            this._passTurn(room, '回合超时自动交棒！');
          }
        } else {
          this._passTurn(room, '回合超时自动交棒！');
        }
        return;
      }
      this._broadcastRoom(room, 'bomb_tick');
    }, 350);
  }

  _finishBombMatch(room, loserIdx) {
    this._clearTimers(room);
    room.status = 'finished';
    room.players.forEach((p) => {
      p.ready = false;
    });

    const loser = room.players[loserIdx];
    const winner = room.players[1 - loserIdx] || null;
    this._broadcastRoom(room, 'match_result', {
      loserId: loser ? loser.userId : null,
      loserName: loser ? loser.nickname : '',
      winnerId: winner ? winner.userId : null,
      winnerName: winner ? winner.nickname : '',
      secretLimit: room.secretLimit
    });
  }

  _broadcastRoom(room, type, extra = {}) {
    const visual = core.getHiddenBalloonVisual(room.pressure, room.secretLimit, 'bomb');
    const activePlayer = room.players[room.turnIndex] || null;
    const publicPlayers = room.players.map((p, idx) => ({
      userId: p.userId,
      nickname: p.nickname,
      avatar: p.avatar,
      isHost: p.isHost,
      ready: p.ready,
      totalPumps: p.totalPumps,
      isActiveTurn: room.status === 'playing' && idx === room.turnIndex
    }));

    const turnRemainingMs = room.status === 'playing'
      ? Math.max(0, room.turnEndsAt - Date.now())
      : 0;

    for (const p of room.players) {
      p.ws.send(Object.assign({
        type,
        roomCode: room.code,
        status: room.status,
        selfUserId: p.userId,
        players: publicPlayers,
        pressure: room.pressure,
        scale: visual.scale,
        dangerLevel: visual.dangerLevel,
        tensionText: visual.tensionText,
        turnUserId: activePlayer ? activePlayer.userId : null,
        turnTaps: room.turnTaps,
        maxTurnTaps: core.BOMB_PK_CONFIG.maxTurnTaps,
        turnRemainingMs,
        lastAction: room.lastAction,
        onlineCount: this.getOnlineCount()
      }, extra));
    }
  }
}

module.exports = { PkManager };
