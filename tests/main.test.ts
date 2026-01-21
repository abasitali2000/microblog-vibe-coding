import request from 'supertest'
import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import { fastify } from '../src/server'

let app: any
let server: any
let agent: request.SuperTest<request.Test>

beforeAll(async () => {
  await fastify.ready()
  app = fastify
  server = app.server
  agent = request(server)
})

afterAll(async () => {
  await app.close()
})

describe('Master flow', () => {
  const username = 'auto_tester'
  const password = 'testpass123'
  let token: string
  let postId: string

  it('registers user (or tolerates existing)', async () => {
    const res = await agent.post('/auth/register').send({ username, password })
    expect([200, 409]).toContain(res.status)
  })

  it('logs in and receives a token', async () => {
    const res = await agent.post('/auth/login').send({ username, password })
    expect(res.status).toBe(200)
    expect(res.body.token).toBeTruthy()
    token = res.body.token
  })

  it('creates a post', async () => {
    const res = await agent.post('/v1/posts').set('Authorization', `Bearer ${token}`).send({ content: 'Automated test post' })
    expect(res.status).toBe(200)
    expect(res.body.id).toBeTruthy()
    postId = res.body.id
  })

  it('replies to the post', async () => {
    const res = await agent.post(`/v1/posts/${postId}/reply`).set('Authorization', `Bearer ${token}`).send({ content: 'Automated reply' })
    expect(res.status).toBe(200)
    expect(res.body.id).toBeTruthy()
  })

  it('likes the post', async () => {
    const res = await agent.post(`/v1/posts/${postId}/like`).set('Authorization', `Bearer ${token}`).send({})
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
    expect(typeof res.body.likes).toBe('number')
  })

  it('feed contains the post', async () => {
    const res = await agent.get('/v1/feed')
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.posts)).toBe(true)
    const found = res.body.posts.find((p: any) => p.id === postId)
    expect(found).toBeTruthy()
  })

  it('profile returns the user', async () => {
    const res = await agent.get(`/v1/users/${username}`)
    expect(res.status).toBe(200)
    expect(res.body.username).toBe(username)
  })

  it('user posts returns the post', async () => {
    const res = await agent.get(`/v1/users/${username}/posts`)
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.posts)).toBe(true)
    const found = res.body.posts.find((p: any) => p.id === postId)
    expect(found).toBeTruthy()
  })
})
