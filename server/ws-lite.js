'use strict';

const crypto = require('crypto');
const { EventEmitter } = require('events');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function buildFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf || ''), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }
  return Buffer.concat([header, payload]);
}

class WsClient extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.closed = false;
    this.isAlive = true;

    socket.setNoDelay(true);
    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._cleanup());
    socket.on('end', () => this._cleanup());
    socket.on('error', () => this._cleanup());
  }

  send(data) {
    if (this.closed || this.socket.destroyed) return false;
    const text = typeof data === 'string' ? data : JSON.stringify(data);
    try {
      this.socket.write(buildFrame(0x1, Buffer.from(text, 'utf8')));
      return true;
    } catch (_err) {
      this._cleanup();
      return false;
    }
  }

  ping() {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(buildFrame(0x9, Buffer.alloc(0)));
    } catch (_err) {
      this._cleanup();
    }
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    const reasonBuf = Buffer.from(String(reason), 'utf8');
    const payload = Buffer.alloc(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    try {
      if (!this.socket.destroyed) {
        this.socket.write(buildFrame(0x8, payload));
        this.socket.end();
      }
    } catch (_err) {
      // ignore
    }
    this._cleanup();
  }

  _cleanup() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
  }

  _onData(chunk) {
    this.isAlive = true;
    this.buffer = Buffer.concat([this.buffer, chunk]);
    if (this.buffer.length > 1024 * 256) {
      this.close(1009, 'Message too large');
      return;
    }

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        const hi = this.buffer.readUInt32BE(2);
        const lo = this.buffer.readUInt32BE(6);
        if (hi !== 0 || lo > 1024 * 128) {
          this.close(1009, 'Message too large');
          return;
        }
        payloadLen = lo;
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      const frameLen = offset + maskLen + payloadLen;
      if (this.buffer.length < frameLen) return;

      let payload = this.buffer.subarray(offset + maskLen, frameLen);
      if (masked) {
        const maskKey = this.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ maskKey[i & 3];
        }
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      this.buffer = this.buffer.subarray(frameLen);

      if (opcode === 0x8) {
        this.close(1000, 'Normal');
        return;
      }
      if (opcode === 0x9) {
        try {
          this.socket.write(buildFrame(0xa, payload));
        } catch (_err) {
          this._cleanup();
        }
        continue;
      }
      if (opcode === 0xa) {
        this.isAlive = true;
        continue;
      }
      if (opcode === 0x1 || opcode === 0x2) {
        this.emit('message', payload.toString('utf8'));
      }
    }
  }
}

class WsServer extends EventEmitter {
  constructor(httpServer, wsPath = '/ws') {
    super();
    this.wsPath = wsPath;
    this.clients = new Set();

    httpServer.on('upgrade', (req, socket, head) => {
      const reqPath = (req.url || '/').split('?')[0];
      if (reqPath !== this.wsPath) {
        socket.destroy();
        return;
      }
      const key = req.headers['sec-websocket-key'];
      if (!key) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }
      const accept = crypto
        .createHash('sha1')
        .update(key + WS_GUID)
        .digest('base64');

      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
      );

      const client = new WsClient(socket);
      this.clients.add(client);
      client.on('close', () => {
        this.clients.delete(client);
      });
      this.emit('connection', client, req);
      if (head && head.length > 0) {
        client._onData(head);
      }
    });

    this.pingTimer = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          client.close(1001, 'Timeout');
          continue;
        }
        client.isAlive = false;
        client.ping();
      }
    }, 25000);
    if (this.pingTimer.unref) this.pingTimer.unref();
  }

  close() {
    clearInterval(this.pingTimer);
    for (const client of this.clients) {
      client.close(1001, 'Shutdown');
    }
    this.clients.clear();
  }
}

module.exports = { WsServer, WsClient };
