import { describe, it, expect, vi, afterEach } from 'vitest'
import request from 'supertest'
import { createApp } from './app.js'
import { db } from './db/index.js'

const app = createApp()

describe('probe routes', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('GET /api/health answers 200 whatever the database state', async () => {
    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body.status).toBe('ok')
  })

  it('GET /api/ready answers 503 until the database first answers, then stays ready through an outage', async () => {
    const starting = createApp()
    const execute = vi.spyOn(db, 'execute')
    execute.mockRejectedValueOnce(new Error('Connection terminated unexpectedly'))

    const beforeFirstAnswer = await request(starting).get('/api/ready')
    const firstAnswer = await request(starting).get('/api/ready')
    execute.mockRejectedValue(new Error('Connection terminated unexpectedly'))
    const duringOutage = await request(starting).get('/api/ready')

    expect(beforeFirstAnswer.status).toBe(503)
    expect(beforeFirstAnswer.body).toEqual({ status: 'not_ready', database: 'error' })
    expect(firstAnswer.status).toBe(200)
    expect(duringOutage.status).toBe(200)
    expect(duringOutage.body.database).toBe('reached')
  })
})

describe('a database that cannot answer', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('answers a route with the 503 that names the database, as drizzle wraps a refused connection', async () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' })
    vi.spyOn(db, 'select').mockImplementationOnce(() => {
      throw new Error('Failed query: select "id", "name" from "tags"', { cause: refused })
    })

    const response = await request(app).get('/api/tags')

    expect(response.status).toBe(503)
    expect(response.body.code).toBe('database_unavailable')
  })
})

describe('error bodies', () => {
  it('answers an unmatched path and an unparsable body in the shared shape', async () => {
    const unmatched = await request(app).get('/api/no-such-route')
    const unparsable = await request(app).post('/api/events').set('Content-Type', 'application/json').send('{')

    expect(unmatched.status).toBe(404)
    expect(Object.keys(unmatched.body).sort()).toEqual(['error', 'message'])
    expect(unmatched.body.error).toBe('Not Found')
    expect(unparsable.status).toBe(400)
    expect(unparsable.body.error).toBe('Bad Request')
  })
})
