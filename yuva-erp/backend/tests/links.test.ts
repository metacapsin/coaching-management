// The links in the emails lead to THIS site. The address a request names (its Host header) can be written by the caller, so it is only
// used when it names the server computer itself; a public website says its address in PUBLIC_URL (Render gives it by itself).

import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import { after, before, beforeEach, describe, it } from 'node:test';
import { Api, PASSWORD, captureMail, dropDb, makeApi, newDb, startMongo, stopMongo } from './helpers.ts';

before(startMongo);
after(stopMongo);

describe('The links in the emails', () => {
  let api: Api;
  let db: ReturnType<typeof newDb>;
  let mail: ReturnType<typeof captureMail>;
  let own = ''; // the address the server really has: localhost and its port
  let n = 0;

  before(async () => {
    db = newDb();
    api = await makeApi(db);
    own = `http://localhost:${new URL(api.base).port}`;
    await api.call('POST', '/api/super/setup', { name: 'Sup', email: 's@x.com', password: PASSWORD });
  });
  after(async () => {
    await api.close();
    await dropDb(db);
  });
  beforeEach(() => {
    mail?.stop();
    mail = captureMail();
    api.limiters.register.entries.clear();
  });
  after(() => mail?.stop());

  /** A coaching asks to join, with the Host header written as given (fetch does not allow to write it). Back: the links to the Super Admin. */
  async function linksWhenHostIs(host: string): Promise<string[]> {
    n++;
    const body = JSON.stringify({ coachingName: `Link Coaching ${n}`, city: 'Kota', adminName: 'Link Person', email: `link${n}@x.com`, phone: '9812340000', password: PASSWORD });
    const status = await new Promise<number>((resolve, reject) => {
      const request = http.request(`${api.base}/api/public/register-coaching`, { method: 'POST', headers: { Host: host, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      });
      request.on('error', reject);
      request.end(body);
    });
    assert.equal(status, 200, host);
    const toSuper = mail.sent.filter((m) => m[0] === 's@x.com').at(-1)!;
    const links = [...`${toSuper[2]} ${toSuper[3] ?? ''}`.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((m) => m[0]);
    assert.ok(links.some((l) => l.includes('/api/super/decision?t=')), 'the Approve link is in the email');
    return links;
  }
  const allStartWith = (links: string[], site: string, why: string) => {
    for (const link of links) assert.ok(link.startsWith(`${site}/`) || link === site, `${why}: ${link.slice(0, 80)}`);
  };

  it('1 a stranger cannot point them to another website', async () => {
    for (const host of ['not-your-site.example', 'localhost.not-your-site.example', '127.0.0.1.not-your-site.example', 'not-your-site.example@localhost', 'localhost/not-your-site', '192.0.2.77:3001']) {
      allStartWith(await linksWhenHostIs(host), own, host);
    }
  });

  it('2 the names of the server computer are used as they come (this computer and its address on the network)', async () => {
    const network = Object.values(os.networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address;
    for (const host of ['localhost:3000', '127.0.0.1:3001', '[::1]:3001', `${os.hostname()}:3000`, ...(network ? [`${network}:3000`] : [])]) {
      allStartWith(await linksWhenHostIs(host), `http://${host}`, host);
    }
  });

  it('3 a website that says its address always gets its own links', async () => {
    try {
      process.env.RENDER_EXTERNAL_URL = 'https://academia.onrender.com';
      allStartWith(await linksWhenHostIs('not-your-site.example'), 'https://academia.onrender.com', 'the address Render gives');
      process.env.PUBLIC_URL = 'https://www.my-coaching.example/';
      allStartWith(await linksWhenHostIs('localhost:3000'), 'https://www.my-coaching.example', 'PUBLIC_URL comes first');
    } finally {
      delete process.env.PUBLIC_URL;
      delete process.env.RENDER_EXTERNAL_URL;
    }
  });
});
