import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import pool from '../lib/db'
import redis from '../lib/redis'
import { v4 as uuidv4 } from 'uuid'

export default async function repliesRoutes(fastify: FastifyInstance) {
  fastify.post('/posts/:id/reply', async (request: FastifyRequest, reply: FastifyReply) => {
    // require auth
    try {
      await request.jwtVerify()
    } catch (err) {
      return reply.status(401).send({ error: 'unauthorized' })
    }

    const parentId = (request.params as any)?.id
    if (!parentId) return reply.status(400).send({ error: 'post id required' })

    // check target post exists and has no parent (no nested replies)
    const res = await pool.query('SELECT parent_id FROM posts WHERE id = $1', [parentId])
    if (res.rowCount === 0) return reply.status(404).send({ error: 'post not found' })
    if (res.rows[0].parent_id !== null) return reply.status(400).send({ error: 'cannot reply to a reply' })

    const body = request.body as any
    const content: string = body?.content
    if (!content || typeof content !== 'string' || content.length < 1 || content.length > 280) {
      return reply.status(400).send({ error: 'content must be 1-280 characters' })
    }

    const user: any = (request as any).user || {}
    const userId = user.sub

    // fetch username
    let username: string | undefined
    try {
      const ur = await pool.query('SELECT username FROM users WHERE id = $1', [userId])
      username = ur.rows[0]?.username
    } catch (err) {
      fastify.log.error(err)
    }

    const id = uuidv4()
    const createdAt = new Date().toISOString()

    const postObj = {
      id,
      user_id: userId,
      username: username || userId,
      content,
      created_at: createdAt,
      parent_id: parentId,
    }

    // Insert reply into Postgres with parent_id
    try {
      await pool.query(
        'INSERT INTO posts (id, user_id, content, created_at, parent_id) VALUES ($1, $2, $3, $4, $5)',
        [id, userId, content, createdAt, parentId]
      )
    } catch (err) {
      fastify.log.error(err)
      return reply.status(500).send({ error: 'failed to create reply' })
    }

    // Push reply JSON onto post:<parentId>:replies list and set post:<id>
    try {
      const pipeline = redis.pipeline()
      pipeline.set(`post:${id}`, JSON.stringify(postObj))
      pipeline.rpush(`post:${parentId}:replies`, JSON.stringify(postObj))
      await pipeline.exec()
    } catch (err) {
      fastify.log.error(err)
    }

    return { id }
  })
}
