import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.APP_ORIGIN = 'http://localhost:3000';

const { redis } = await import('../../../dist/modules/auth/session.js');
const { createApp } = await import('../../../dist/app.js');

test('health endpoint responds without authentication', async () => {
  const app = await createApp();
  await app.listen(0);

  try {
    const base = (await app.getUrl()).replace('[::1]', 'localhost');
    const response = await fetch(`${base}/healthy`);

    assert.equal(response.status, 200);

    const body = await response.json() as {
      status: string;
      service: string;
      timestamp: string;
    };

    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'sellflow-api');
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  } finally {
  await app.close();
  await redis?.quit();
}
});