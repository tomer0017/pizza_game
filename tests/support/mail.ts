import { createServer, type AddressInfo } from 'node:net';

/** A mail server that keeps what it gets. */
export async function fakeMail() {
  const mails: string[] = [];
  const server = createServer((socket) => {
    let data = false;
    let mail = '';
    let rest = '';
    socket.write('220 test\r\n');
    socket.on('error', () => {});
    socket.on('data', (chunk) => {
      rest += chunk.toString();
      for (let at = rest.indexOf('\r\n'); at >= 0; at = rest.indexOf('\r\n')) {
        const line = rest.slice(0, at);
        rest = rest.slice(at + 2);
        if (data) {
          if (line === '.') {
            data = false;
            mails.push(mail);
            mail = '';
            socket.write('250 ok\r\n');
          } else mail += `${line}\n`;
        } else if (/^data/i.test(line)) {
          data = true;
          socket.write('354 go\r\n');
        } else if (/^quit/i.test(line)) socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const waitFor = async <T>(look: () => T | undefined): Promise<T> => {
    for (let i = 0; i < 500; i++) {
      const found = look();
      if (found !== undefined) return found;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('the mail did not come');
  };
  const tokenIn = (mail: string) => /\/login#([\w-]{43})/.exec(mail.replaceAll('=\n', '').replaceAll('=3D', '='))![1]!;
  return {
    env: { SMTP_URL: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`, MAIL_FROM: 'Dough District <game@play.test>' },
    mails,
    close: () => new Promise((r) => server.close(r)),
    /** The secret of the sign-in link in the mail number `count`. */
    link: async (count: number) => tokenIn(await waitFor(() => mails[count - 1])),
    /** The same for the newest mail to one address. */
    linkTo: async (address: string) => tokenIn(await waitFor(() => mails.findLast((m) => new RegExp(`^To: .*${address.replaceAll('.', '\\.')}`, 'im').test(m)))),
  };
}
