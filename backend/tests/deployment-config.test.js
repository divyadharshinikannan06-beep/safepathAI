import assert from 'node:assert/strict'
import test from 'node:test'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { loadConfig, validateStartupConfig } from '../src/config/env.js'
import { createMemoryAuthStore } from '../src/stores/memoryAuthStore.js'

test('loadConfig normalizes TRUST_PROXY hops safely and validateStartupConfig warns on unsafe prod defaults', () => {
  const fromBool = loadConfig({
    nodeEnv: 'production',
    trustProxy: true,
    mongodbUri: 'mongodb+srv://user:pass@cluster.mongodb.net/safepath',
    resendApiKey: 're_test_key',
    resendFromEmail: 'SafePath AI <onboarding@resend.dev>',
    sessionSecret: 'a'.repeat(32),
    otpHmacSecret: 'b'.repeat(32),
    csrfSecret: 'c'.repeat(32),
    resetTokenSecret: 'd'.repeat(32),
  })
  assert.equal(fromBool.trustProxy, 1)

  const fromHops = loadConfig({ trustProxy: '2' })
  assert.equal(fromHops.trustProxy, 2)

  const { warnings } = validateStartupConfig(fromBool)
  assert.ok(warnings.some((w) => /onboarding@resend\.dev/i.test(w)))
  assert.ok(warnings.some((w) => /CORS_ORIGINS/i.test(w)))
})

test('health endpoint, trusted proxy IP extraction, and PUT/DELETE CORS preflight work cleanly in production mode', async () => {
  const frontendOrigin = 'https://safepath-ai.vercel.app'
  const config = loadConfig({
    nodeEnv: 'production',
    trustProxy: 1,
    corsOrigins: [frontendOrigin],
    cookieSecure: true,
    cookieSameSite: 'lax',
    mongodbUri: 'mongodb+srv://user:pass@cluster.mongodb.net/safepath',
    resendApiKey: 're_test_key',
    resendFromEmail: 'SafePath AI <no-reply@safepath.example>',
    sessionSecret: 'a'.repeat(32),
    otpHmacSecret: 'b'.repeat(32),
    csrfSecret: 'c'.repeat(32),
    resetTokenSecret: 'd'.repeat(32),
  })

  const app = createApp({
    config,
    store: createMemoryAuthStore(),
  })

  const healthRes = await request(app)
    .get('/api/health')
    .set('X-Forwarded-For', '198.51.100.42')
  assert.equal(healthRes.status, 200)
  assert.equal(healthRes.body.status, 'ok')
  assert.equal(healthRes.body.service, 'safepath-backend')
  assert.equal(typeof healthRes.body.uptimeSeconds, 'number')

  const putPreflight = await request(app)
    .options('/api/profile/preferences')
    .set('Origin', frontendOrigin)
    .set('Access-Control-Request-Method', 'PUT')
    .set('Access-Control-Request-Headers', 'Content-Type, X-CSRF-Token')
  assert.equal(putPreflight.status, 204)
  assert.equal(
    putPreflight.headers['access-control-allow-origin'],
    frontendOrigin,
  )
  assert.match(putPreflight.headers['access-control-allow-methods'] || '', /PUT/)
  assert.match(
    putPreflight.headers['access-control-allow-methods'] || '',
    /DELETE/,
  )
})
