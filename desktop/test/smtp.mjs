// Denemelerde kullanılan küçük posta sunucusu: gelen postaları bellekte tutar, dışarı bir şey göndermez.
import net from 'node:net'
import tls from 'node:tls'

/** key/cert verilirse TLS ile dinler; pass verilirse yalnızca o şifreyi kabul eder. */
export function smtpServer({ port = 0, pass, key, cert } = {}) {
  const mails = [], talk = s => {
    let buf = '', data = null, to = '', login = 0
    const say = t => s.write(t + '\r\n'); say('220 deneme ESMTP'); s.on('error', () => {})
    const check = p => say(!pass || p === pass ? '235 2.7.0 tamam' : '535 5.7.8 kullanici ya da sifre yanlis')
    s.on('data', d => {
      buf += d
      for (let i; (i = buf.indexOf('\r\n')) >= 0;) {
        const l = buf.slice(0, i); buf = buf.slice(i + 2)
        if (data !== null) { if (l === '.') { const [h, ...b] = data.split('\n\n'), raw = b.join('\n\n'), enc = /transfer-encoding: *(\S+)/i.exec(h)?.[1]; mails.push({ to, headers: h, text: enc === 'base64' ? Buffer.from(raw, 'base64').toString() : enc === 'quoted-printable' ? Buffer.from(raw.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, x) => String.fromCharCode(parseInt(x, 16))), 'latin1').toString() : raw }); data = null; say('250 alindi') } else data += l + '\n' }
        else if (login) { if (login++ === 1) say('334 UGFzc3dvcmQ6'); else { login = 0; check(Buffer.from(l, 'base64').toString()) } }
        else if (/^EHLO/i.test(l)) { say('250-deneme'); say('250 AUTH PLAIN LOGIN') }
        else if (/^AUTH PLAIN/i.test(l)) check(Buffer.from(l.slice(11), 'base64').toString().split('\0')[2])
        else if (/^AUTH LOGIN/i.test(l)) { login = 1; say('334 VXNlcm5hbWU6') }
        else if (/^STARTTLS/i.test(l)) say('502 desteklenmiyor')
        else if (/^RCPT TO/i.test(l)) { to = /<(.+)>/.exec(l)[1]; say('250 tamam') }
        else if (/^DATA/i.test(l)) { data = ''; say('354 yazin') }
        else if (/^QUIT/i.test(l)) { say('221 gule gule'); s.end() }
        else say('250 tamam')
      }
    })
  }
  const server = key ? tls.createServer({ key, cert }, talk) : net.createServer(talk)
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => ok({ port: server.address().port, mails, close: () => server.close(), code: () => mails.at(-1)?.text.match(/\b\d{6}\b/)?.[0] })) })
}
