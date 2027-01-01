import { createServer, type Server } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { MockEmailProvider, SmtpEmailProvider } from './index.js';

const message = { to: 'sofie@voorbeeld.be', subject: 'Dag Zoë', text: 'Dag', html: '<p>Dag</p>' };

let server: Server | undefined;
afterEach(() => server?.close());

/** The smallest server that lets a message through, or refuses the recipient. */
async function smtpServer(recipientReply: string) {
  const received: string[] = [];
  server = createServer((socket) => {
    let inData = false;
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      const text = chunk.toString();
      received.push(text);
      if (inData) {
        if (text.endsWith('\r\n.\r\n')) {
          inData = false;
          socket.write('250 ok\r\n');
        }
      } else if (text.startsWith('RCPT')) socket.write(`${recipientReply}\r\n`);
      else if (text.startsWith('DATA')) {
        inData = true;
        socket.write('354 go\r\n');
      } else socket.write('250 ok\r\n');
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const options = { host: '127.0.0.1', port, user: '', password: '', from: 'krant@voorbeeld.be' };
  return { received, provider: new SmtpEmailProvider(options) };
}

it('hands a message to an SMTP server', async () => {
  const { provider, received } = await smtpServer('250 ok');
  await provider.send(message);
  const session = received.join('');
  expect(session).toContain('MAIL FROM:<krant@voorbeeld.be>');
  expect(session).toContain('RCPT TO:<sofie@voorbeeld.be>');
  expect(session).toContain('<p>Dag</p>');
});

it('rejects when the server refuses', async () => {
  const { provider } = await smtpServer('550 unknown');
  await expect(provider.send(message)).rejects.toThrow();
});

it('remembers what the mock was asked to send', async () => {
  const provider = new MockEmailProvider();
  await provider.send(message);
  expect(provider.sent).toEqual([message]);
});
