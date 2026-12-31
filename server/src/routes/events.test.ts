import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'

const app = createApp()

describe('Events API', () => {
  describe('POST /api/events', () => {
    it('should create a new event', async () => {
      const response = await request(app).post('/api/events').send({
        id: 'test-event',
        title: 'Test Event',
        date_start: '1900',
        type: 'event',
      })

      expect(response.status).toBe(201)
      expect(response.body.id).toBe('test-event')
      expect(response.body.title).toBe('Test Event')
      expect(response.body.is_bce).toBe(false)
    })

    it('should create an event with tags', async () => {
      const response = await request(app)
        .post('/api/events')
        .send({
          id: 'tagged-event',
          title: 'Tagged Event',
          tags: ['philosophy', 'history'],
        })

      expect(response.status).toBe(201)

      const getResponse = await request(app).get('/api/events/tagged-event')
      expect(getResponse.body.tags).toHaveLength(2)
      expect(getResponse.body.tags.map((t: { name: string }) => t.name)).toContain('philosophy')
    })

    it('should link a tag named twice once, whatever its case and outer whitespace', async () => {
      const response = await request(app)
        .post('/api/events')
        .send({ id: 'repeated-tag', title: 'Repeated tag', tags: ['history', ' History '] })

      expect(response.status).toBe(201)

      const getResponse = await request(app).get('/api/events/repeated-tag')
      expect(getResponse.body.tags.map((t: { name: string }) => t.name)).toEqual(['history'])
    })

    it('should return 400 if id is missing', async () => {
      const response = await request(app).post('/api/events').send({
        title: 'No ID Event',
      })

      expect(response.status).toBe(400)
    })

    it('should return 409 if event id already exists', async () => {
      await request(app).post('/api/events').send({
        id: 'duplicate',
        title: 'First',
      })

      const response = await request(app).post('/api/events').send({
        id: 'duplicate',
        title: 'Second',
      })

      expect(response.status).toBe(409)
      expect(response.body.code).toBe('duplicate')
    })
  })

  describe('GET /api/events', () => {
    it('should return empty array when no events', async () => {
      const response = await request(app).get('/api/events')

      expect(response.status).toBe(200)
      expect(response.body).toEqual([])
    })

    it('should order and filter by year, with BCE years negative', async () => {
      await request(app).post('/api/events').send({ id: 'modern', title: 'Modern', date_start: '1886' })
      await request(app).post('/api/events').send({ id: 'late-antique', title: 'Late antique', date_start: '476' })
      await request(app).post('/api/events').send({ id: 'classical', title: 'Classical', date_start: '470', is_bce: true })

      const all = await request(app).get('/api/events')
      expect(all.body.map((e: { id: string }) => e.id)).toEqual(['classical', 'late-antique', 'modern'])

      const window = await request(app).get('/api/events?after=0&before=1000')
      expect(window.body.map((e: { id: string }) => e.id)).toEqual(['late-antique'])
    })

    it('should filter by type', async () => {
      await request(app).post('/api/events').send({ id: 'b1', title: 'Book', type: 'book' })
      await request(app).post('/api/events').send({ id: 'e1', title: 'Event', type: 'event' })

      const response = await request(app).get('/api/events?type=book')

      expect(response.status).toBe(200)
      expect(response.body).toHaveLength(1)
      expect(response.body[0].type).toBe('book')
    })

    it('should filter by tag, alone and with type', async () => {
      await request(app)
        .post('/api/events')
        .send({ id: 'tagged-book', title: 'Tagged book', type: 'book', tags: ['ancient'] })
      await request(app)
        .post('/api/events')
        .send({ id: 'tagged-event', title: 'Tagged event', type: 'event', tags: ['ancient'] })
      await request(app).post('/api/events').send({ id: 'untagged-book', title: 'Untagged book', type: 'book' })

      const byTag = await request(app).get('/api/events?tag=ancient')
      expect(byTag.body.map((e: { id: string }) => e.id).sort()).toEqual(['tagged-book', 'tagged-event'])

      const byTagAndType = await request(app).get('/api/events?tag=ancient&type=book')
      expect(byTagAndType.body.map((e: { id: string }) => e.id)).toEqual(['tagged-book'])
    })
  })

  describe('GET /api/events/:id', () => {
    it('should return every field the event was created with, and its empty relations', async () => {
      const fields = {
        title: 'Peloponnesian War',
        summary: 'Athens against Sparta',
        details: '<p>Thucydides wrote its history.</p>',
        date_start: '431',
        date_end: '404',
        date_precision: 'year',
        date_display: '431–404 BCE',
        is_bce: true,
        type: 'event',
      }
      await request(app)
        .post('/api/events')
        .send({ id: 'main-event', ...fields, tags: ['war'] })

      const response = await request(app).get('/api/events/main-event')

      expect(response.status).toBe(200)
      expect(response.body).toMatchObject({ id: 'main-event', ...fields })
      expect(response.body.tags.map((t: { name: string }) => t.name)).toEqual(['war'])
      expect(response.body.media).toEqual([])
      expect(response.body.relationships).toEqual([])
      expect(response.body.inverse_relationships).toEqual([])
    })

    it('should return 404 for non-existent event', async () => {
      const response = await request(app).get('/api/events/non-existent')

      expect(response.status).toBe(404)
    })
  })

  describe('PUT /api/events/:id', () => {
    it('should update an event', async () => {
      const created = await request(app).post('/api/events').send({ id: 'update-me', title: 'Original' })

      const response = await request(app).put('/api/events/update-me').send({ updated_at: created.body.updated_at, title: 'Updated Title' })

      expect(response.status).toBe(200)
      expect(response.body.title).toBe('Updated Title')
    })

    it('should return 404 for non-existent event', async () => {
      const response = await request(app).put('/api/events/non-existent').send({ updated_at: new Date().toISOString(), title: 'Updated' })

      expect(response.status).toBe(404)
    })

    it('should refuse a write made from a read older than the last write, and keep the newer one', async () => {
      const created = await request(app).post('/api/events').send({ id: 'two-tabs', title: 'Original' })
      const first = await request(app).put('/api/events/two-tabs').send({ updated_at: created.body.updated_at, title: 'Newer' })
      expect(first.status).toBe(200)

      const stale = await request(app).put('/api/events/two-tabs').send({ updated_at: created.body.updated_at, title: 'Older' })

      expect(stale.status).toBe(409)
      expect(stale.body.code).toBe('event_changed')
      const stored = await request(app).get('/api/events/two-tabs')
      expect(stored.body.title).toBe('Newer')
    })

    it('should refuse a field it does not read, and write nothing', async () => {
      const created = await request(app).post('/api/events').send({ id: 'strict-update', title: 'Original' })

      const response = await request(app)
        .put('/api/events/strict-update')
        .send({ updated_at: created.body.updated_at, title: 'Changed', subtitle: 'Changed' })

      expect(response.status).toBe(422)
      expect(response.body.code).toBe('unknown_field')
      expect(response.body.field).toBe('subtitle')
      const stored = await request(app).get('/api/events/strict-update')
      expect(stored.body.title).toBe('Original')
    })
  })

  describe('DELETE /api/events/:id', () => {
    it('should delete an event', async () => {
      await request(app).post('/api/events').send({ id: 'delete-me', title: 'To Delete' })

      const response = await request(app).delete('/api/events/delete-me')
      expect(response.status).toBe(204)

      const getResponse = await request(app).get('/api/events/delete-me')
      expect(getResponse.status).toBe(404)
    })

    it('should return 404 for non-existent event', async () => {
      const response = await request(app).delete('/api/events/non-existent')
      expect(response.status).toBe(404)
    })
  })

  describe('GET /api/events/search', () => {
    it('should search events by title', async () => {
      await request(app).post('/api/events').send({ id: 'n1', title: 'Nietzsche Book' })
      await request(app).post('/api/events').send({ id: 'm1', title: 'Marx Manifesto' })

      const response = await request(app).get('/api/events/search?q=nietzsche')

      expect(response.status).toBe(200)
      expect(response.body).toHaveLength(1)
      expect(response.body[0].title).toBe('Nietzsche Book')
    })

    it('should match on details, which only the single-event read returns', async () => {
      await request(app).post('/api/events').send({ id: 'd1', title: 'Plain', details: '<p>zarathustra</p>' })

      const search = await request(app).get('/api/events/search?q=zarathustra')
      expect(search.body.map((e: { id: string }) => e.id)).toEqual(['d1'])
      expect(search.body[0]).not.toHaveProperty('details')

      const list = await request(app).get('/api/events')
      expect(list.body[0]).not.toHaveProperty('details')

      const one = await request(app).get('/api/events/d1')
      expect(one.body.details).toBe('<p>zarathustra</p>')
    })

    it('should narrow a search by tag and type', async () => {
      await request(app)
        .post('/api/events')
        .send({ id: 'rome-book', title: 'Rome', type: 'book', tags: ['ancient'] })
      await request(app)
        .post('/api/events')
        .send({ id: 'rome-event', title: 'Plain', details: 'rome', type: 'event', tags: ['ancient'] })
      await request(app).post('/api/events').send({ id: 'rome-untagged', title: 'Rome', type: 'book' })
      await request(app)
        .post('/api/events')
        .send({ id: 'athens', title: 'Athens', type: 'book', tags: ['ancient'] })

      const byTag = await request(app).get('/api/events/search?q=rome&tag=ancient')
      expect(byTag.body.map((e: { id: string }) => e.id).sort()).toEqual(['rome-book', 'rome-event'])

      const byTagAndType = await request(app).get('/api/events/search?q=rome&tag=ancient&type=book')
      expect(byTagAndType.body.map((e: { id: string }) => e.id)).toEqual(['rome-book'])
    })

    it('should return 400 if query is missing', async () => {
      const response = await request(app).get('/api/events/search')

      expect(response.status).toBe(400)
    })
  })
})
