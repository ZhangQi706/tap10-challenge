'use strict';

const config = require('../config');

class WxPkClient {
  constructor() {
    this.socketTask = null;
    this.isOpen = false;
    this.queue = [];
    this.onMessage = null;
    this.onStatus = null;
  }

  connect() {
    if (config.backendMode === 'cloud') return;
    if (this.socketTask) return;
    const self = this;
    const task = wx.connectSocket({
      url: config.wsUrl,
      fail(err) {
        self.socketTask = null;
        self.isOpen = false;
        if (self.onStatus) self.onStatus('error', (err && err.errMsg) || '连接失败');
      }
    });
    this.socketTask = task;

    task.onOpen(() => {
      self.isOpen = true;
      if (self.onStatus) self.onStatus('open');
      while (self.queue.length > 0) {
        const msg = self.queue.shift();
        self._sendRaw(msg);
      }
    });

    task.onMessage((res) => {
      if (!res || !res.data) return;
      try {
        const parsed = JSON.parse(res.data);
        if (self.onMessage) self.onMessage(parsed);
      } catch (_err) {
        // ignore
      }
    });

    task.onClose(() => {
      self.socketTask = null;
      self.isOpen = false;
      if (self.onStatus) self.onStatus('close');
    });

    task.onError((err) => {
      self.socketTask = null;
      self.isOpen = false;
      if (self.onStatus) self.onStatus('error', (err && err.errMsg) || '连接异常');
    });
  }

  _sendRaw(obj) {
    if (!this.socketTask || !this.isOpen) return;
    this.socketTask.send({ data: JSON.stringify(obj) });
  }

  send(obj) {
    if (config.backendMode === 'cloud') return;
    if (!this.socketTask) this.connect();
    if (this.isOpen) {
      this._sendRaw(obj);
    } else {
      this.queue.push(obj);
    }
  }

  close() {
    if (this.socketTask) {
      try {
        this.socketTask.close({});
      } catch (_err) {
        // ignore
      }
    }
    this.socketTask = null;
    this.isOpen = false;
    this.queue = [];
  }
}

module.exports = { WxPkClient };
