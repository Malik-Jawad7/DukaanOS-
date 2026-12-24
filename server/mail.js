
import net from 'node:net';
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';

export function mailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function parseAddress(value) {
  const input = String(value || '').trim();
  const match = input.match(/<([^<>]+)>/);
  const address = (match ? match[1] : input).trim();

  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(address)) {
    throw new Error('Invalid SMTP email address.');
  }

  return address;
}

function safeHeader(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function createReplyReader(socket) {
  let buffer = '';
  let waiter = null;
  let failure = null;

  function pump() {
    if (!waiter) return;

    const lines = buffer.split(/\r?\n/);
    if (lines.length < 2) return;

    const first = lines[0].match(/^(\d{3})([ -])/);
    if (!first) return;

    const code = first[1];
    let endIndex = -1;

    if (first[2] === ' ') {
      endIndex = 0;
    } else {
      for (let i = 1; i < lines.length - 1; i++) {
        if (lines[i].startsWith(`${code} `)) {
          endIndex = i;
          break;
        }
      }
    }

    if (endIndex === -1) return;

    const responseLines = lines.slice(0, endIndex + 1);
    const response = responseLines.join('\r\n');

    const consumed = responseLines.join('\r\n').length;
    buffer = buffer.slice(consumed).replace(/^\r?\n/, '');

    const current = waiter;
    waiter = null;

    const numericCode = Number(code);

    if (numericCode >= 400) {
      current.reject(
        new Error(`SMTP server rejected request (${numericCode}).`)
      );
    } else {
      current.resolve({
        code: numericCode,
        text: response,
      });
    }

    pump();
  }

  function onData(chunk) {
    buffer += chunk.toString('utf8');
    pump();
  }

  function onError() {
    failure = new Error('SMTP connection failed.');
    if (waiter) {
      waiter.reject(failure);
      waiter = null;
    }
  }

  function onClose() {
    failure = new Error('SMTP connection closed unexpectedly.');
    if (waiter) {
      waiter.reject(failure);
      waiter = null;
    }
  }

  socket.on('data', onData);
  socket.on('error', onError);
  socket.on('close', onClose);

  return {
    nextReply() {
      return new Promise((resolve, reject) => {
        if (failure) return reject(failure);

        if (waiter) {
          return reject(new Error('SMTP reply already pending.'));
        }

        waiter = { resolve, reject };
        pump();
      });
    },

    detach() {
      socket.off('data', onData);
      socket.off('error', onError);
      socket.off('close', onClose);
    },
  };
}

function connectSocket(host, port, secure) {
  return new Promise((resolve, reject) => {
    const socket = secure
      ? tls.connect({
          host,
          port,
          servername: host,
        })
      : net.connect({ host, port });

    socket.setTimeout(15000);

    const event = secure ? 'secureConnect' : 'connect';

    function cleanup() {
      socket.off('error', onError);
      socket.off('timeout', onTimeout);
      socket.off(event, onConnect);
    }

    function onError() {
      cleanup();
      socket.destroy();
      reject(new Error('Could not connect to SMTP server.'));
    }

    function onTimeout() {
      cleanup();
      socket.destroy();
      reject(new Error('SMTP connection timed out.'));
    }

    function onConnect() {
      cleanup();
      resolve(socket);
    }

    socket.once('error', onError);
    socket.once('timeout', onTimeout);
    socket.once(event, onConnect);
  });
}

function upgradeToTls(socket, host) {
  return new Promise((resolve, reject) => {
    const tlsSocket = tls.connect(
      {
        socket,
        servername: host,
      },
      () => {
        tlsSocket.setTimeout(15000);
        resolve(tlsSocket);
      }
    );

    tlsSocket.once('error', () => {
      reject(new Error('SMTP TLS negotiation failed.'));
    });
  });
}

export async function sendMail({ to, subject, text }) {
  if (!mailConfigured()) {
    return {
      delivered: false,
      code: 'SMTP_NOT_CONFIGURED',
    };
  }

  let socket;
  let reader;

  try {
    const host = process.env.SMTP_HOST.trim();
    const port = Number(process.env.SMTP_PORT || 587);
    const secure =
      process.env.SMTP_SECURE === 'true' || port === 465;

    const username = process.env.SMTP_USER || '';
    const password = process.env.SMTP_PASS || '';

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('Invalid SMTP port.');
    }

    if (Boolean(username) !== Boolean(password)) {
      throw new Error('Both SMTP_USER and SMTP_PASS are required.');
    }

    const recipient = parseAddress(to);
    const sender = parseAddress(process.env.SMTP_FROM);

    socket = await connectSocket(host, port, secure);
    reader = createReplyReader(socket);

    const sendLine = async (line) => {
      socket.write(`${line}\r\n`);
      return reader.nextReply();
    };

    await reader.nextReply();

    let ehlo = await sendLine('EHLO dukaanos');

    if (!secure) {
      const supportsStartTls = /\bSTARTTLS\b/i.test(ehlo.text);
      const localTestServer = [
        '127.0.0.1',
        '::1',
        'localhost',
      ].includes(host.toLowerCase());

      if (!supportsStartTls) {
        if (!localTestServer || username) {
          throw new Error(
            'SMTP server does not support required STARTTLS.'
          );
        }
      } else {
        await sendLine('STARTTLS');

        reader.detach();
        reader = null;

        socket = await upgradeToTls(socket, host);
        reader = createReplyReader(socket);

        ehlo = await sendLine('EHLO dukaanos');
      }
    }

    if (username) {
      await sendLine('AUTH LOGIN');

      await sendLine(
        Buffer.from(username).toString('base64')
      );

      await sendLine(
        Buffer.from(password).toString('base64')
      );
    }

    await sendLine(`MAIL FROM:<${sender}>`);
    await sendLine(`RCPT TO:<${recipient}>`);
    await sendLine('DATA');

    const fromHeader = safeHeader(process.env.SMTP_FROM);

    const emailBody = String(text || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((line) => line.startsWith('.') ? `.${line}` : line)
      .join('\r\n');

    const message = [
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${randomUUID()}@dukaanos.local>`,
      `From: ${fromHeader}`,
      `To: ${recipient}`,
      `Subject: ${safeHeader(subject)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      emailBody,
      '.',
    ].join('\r\n');

    socket.write(`${message}\r\n`);

    await reader.nextReply();

    await sendLine('QUIT').catch(() => {});

    return {
      delivered: true,
    };
  } catch (error) {
    return {
      delivered: false,
      code: 'SMTP_REJECTED',
      detail: error.message,
    };
  } finally {
    reader?.detach();

    if (socket && !socket.destroyed) {
      socket.end();
    }
  }
}
