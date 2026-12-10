import net from 'node:net';
import tls from 'node:tls';

export function mailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function replyReader(socket) {
  let buffer = '';
  let waiter = null;
  const pump = () => {
    if (!waiter || !buffer.endsWith('\n')) return;
    const lines = buffer.split(/\r?\n/).filter(Boolean);
    const last = lines.at(-1) || '';
    if (last.length < 4 || last[3] !== ' ') return;
    const code = Number(last.slice(0, 3));
    buffer = '';
    const current = waiter;
    waiter = null;
    if (code >= 400) current.reject(new Error(last));
    else current.resolve(code);
  };
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    pump();
  });
  return () => new Promise((resolve, reject) => {
    waiter = { resolve, reject };
    pump();
  });
}

/**
 * Sends one plain-text message when SMTP is configured.
 * delivered is true only after the server accepts the message.
 */
export async function sendMail({ to, subject, text }) {
  if (!mailConfigured()) return { delivered: false, code: 'SMTP_NOT_CONFIGURED' };
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const socket = secure
    ? tls.connect({ host: process.env.SMTP_HOST, port, servername: process.env.SMTP_HOST })
    : net.connect({ host: process.env.SMTP_HOST, port });
  const nextReply = replyReader(socket);
  await new Promise((resolve, reject) => {
    socket.once(secure ? 'secureConnect' : 'connect', resolve);
    socket.once('error', reject);
  });
  const sendLine = async (line) => {
    socket.write(`${line}\r\n`);
    return nextReply();
  };
  try {
    await nextReply();
    await sendLine('EHLO dukaanos');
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
    await nextReply();
    await sendLine('QUIT').catch(() => {});
    return { delivered: true };
  } catch (error) {
    return { delivered: false, code: 'SMTP_REJECTED', detail: error.message };
  } finally {
    socket.end();
  }
}
