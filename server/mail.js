import net from 'node:net';
import tls from 'node:tls';

export function mailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function createReplyReader(socket) {
  let buffer = '';
  let waiter = null;
  const pump = () => {
    if (!waiter || !buffer.endsWith('\n')) return;
    const lines = buffer.split(/\r?\n/).filter(Boolean);
    const last = lines.at(-1) || '';
    if (last.length < 4 || last[3] !== ' ') return;
    const code = Number(last.slice(0, 3));
    const text = buffer;
    buffer = '';
    const current = waiter;
    waiter = null;
    if (code >= 400) current.reject(new Error(last));
    else current.resolve({ code, text });
  };
  const onData = (chunk) => {
    buffer += chunk.toString('utf8');
    pump();
  };
  socket.on('data', onData);
  return {
    nextReply: () => new Promise((resolve, reject) => {
      waiter = { resolve, reject };
      pump();
    }),
    detach: () => {
      socket.off('data', onData);
    },
  };
}

/**
 * Sends one plain-text message when SMTP is configured.
 * Supports implicit TLS (port 465 / SMTP_SECURE=true) and STARTTLS (port 587).
 * delivered is true only after the server accepts the message.
 */
export async function sendMail({ to, subject, text }) {
  if (!mailConfigured()) return { delivered: false, code: 'SMTP_NOT_CONFIGURED' };
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  let socket = secure
    ? tls.connect({ host: process.env.SMTP_HOST, port, servername: process.env.SMTP_HOST })
    : net.connect({ host: process.env.SMTP_HOST, port });
  socket.setTimeout(15000);
  let reader = createReplyReader(socket);

  await new Promise((resolve, reject) => {
    socket.once(secure ? 'secureConnect' : 'connect', resolve);
    socket.once('error', reject);
    socket.once('timeout', () => reject(new Error('SMTP connection timed out.')));
  });

  const sendLine = async (line) => {
    socket.write(`${line}\r\n`);
    return reader.nextReply();
  };

  try {
    await reader.nextReply();
    const ehlo = await sendLine('EHLO dukaanos');
    if (!secure && /\bSTARTTLS\b/i.test(ehlo.text)) {
      await sendLine('STARTTLS');
      reader.detach();
      socket = await new Promise((resolve, reject) => {
        const tlsSocket = tls.connect({ socket, servername: process.env.SMTP_HOST }, () => resolve(tlsSocket));
        tlsSocket.once('error', reject);
      });
      socket.setTimeout(15000);
      reader = createReplyReader(socket);
      await sendLine('EHLO dukaanos');
    }
    if (process.env.SMTP_USER) {
      await sendLine('AUTH LOGIN');
      await sendLine(Buffer.from(process.env.SMTP_USER).toString('base64'));
      await sendLine(Buffer.from(process.env.SMTP_PASS || '').toString('base64'));
    }
    await sendLine(`MAIL FROM:<${process.env.SMTP_FROM}>`);
    await sendLine(`RCPT TO:<${to}>`);
    await sendLine('DATA');
    const body = [
      `From: ${process.env.SMTP_FROM}`,
      `To: ${to}`,
      `Subject: ${String(subject || '').replace(/[\r\n]/g, ' ')}`,
      'Content-Type: text/plain; charset=utf-8',
      '',
      String(text || ''),
      '.',
    ].join('\r\n');
    socket.write(`${body}\r\n`);
    await reader.nextReply();
    await sendLine('QUIT').catch(() => {});
    return { delivered: true };
  } catch (error) {
    return { delivered: false, code: 'SMTP_REJECTED', detail: error.message };
  } finally {
    socket.end();
  }
}
