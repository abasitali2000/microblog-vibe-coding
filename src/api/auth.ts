import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import bcrypt from 'bcryptjs'
import pool from '../lib/db'

export default async function authRoutes(fastify: FastifyInstance) {
  fastify.post('/register', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as any
    const username: string = body?.username
    const password: string = body?.password

    if (!username || !password) {
      return reply.status(400).send({ error: 'username and password required' })
    }

    const hashed = await bcrypt.hash(password, 10)

    try {
      const res = await pool.query(
        'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id',
        [username, hashed]
      )
      return { id: res.rows[0].id }
    } catch (err: any) {
      // unique_violation
      if (err?.code === '23505') {
        return reply.status(409).send({ error: 'username already exists' })
      }
      fastify.log.error(err)
      return reply.status(500).send({ error: 'internal error' })
    }
  })

  fastify.post('/login', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as any
    const username: string = body?.username
    const password: string = body?.password

    if (!username || !password) {
      return reply.status(400).send({ error: 'username and password required' })
    }

    const res = await pool.query('SELECT id, password_hash FROM users WHERE username = $1', [username])
    if (res.rowCount === 0) return reply.status(401).send({ error: 'invalid credentials' })

    const user = res.rows[0]
    const ok = await bcrypt.compare(password, user.password_hash)
    if (!ok) return reply.status(401).send({ error: 'invalid credentials' })

    const token = fastify.jwt.sign({ sub: user.id, username })
    return { token }
  })
}
