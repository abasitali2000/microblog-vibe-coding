import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import pool from '../lib/db'
import redis from '../lib/redis'

export default async function likesRoutes(fastify: FastifyInstance) {
  fastify.post('/posts/:id/like', async (request: FastifyRequest, reply: FastifyReply) => {
    // auth
    try {
      await request.jwtVerify()
    } catch (err) {
      return reply.status(401).send({ error: 'unauthorized' })
    }

    const postId = (request.params as any)?.id
    if (!postId) return reply.status(400).send({ error: 'post id required' })

    const user: any = (request as any).user || {}
    const userId = user.sub

    // ensure post exists
    const postRes = await pool.query('SELECT 1 FROM posts WHERE id = $1', [postId])
    if (postRes.rowCount === 0) return reply.status(404).send({ error: 'post not found' })

    // try to insert like (idempotent)
    const res = await pool.query(
      'INSERT INTO likes (user_id, post_id) VALUES ($1, $2) ON CONFLICT (user_id, post_id) DO NOTHING RETURNING id',
      [userId, postId]
    )

    let likesCount = 0

    if ((res.rowCount || 0) > 0) {
      // successful insert, increment Redis counter
      try {
        likesCount = await redis.incr(`post:${postId}:likes_count`)
      } catch (err) {
        fastify.log.error(err)
        // fallback: get count from Postgres
        const c = await pool.query('SELECT COUNT(*)::int AS cnt FROM likes WHERE post_id = $1', [postId])
        likesCount = c.rows[0]?.cnt || 0
      }
    } else {
      // duplicate like; fetch current count from Redis or Postgres
      try {
        const v = await redis.get(`post:${postId}:likes_count`)
        if (v !== null) likesCount = parseInt(v, 10)
        else {
          const c = await pool.query('SELECT COUNT(*)::int AS cnt FROM likes WHERE post_id = $1', [postId])
          likesCount = c.rows[0]?.cnt || 0
          // set cache
          await redis.set(`post:${postId}:likes_count`, likesCount.toString())
        }
      } catch (err) {
        fastify.log.error(err)
        const c = await pool.query('SELECT COUNT(*)::int AS cnt FROM likes WHERE post_id = $1', [postId])
        likesCount = c.rows[0]?.cnt || 0
      }
    }

    return { status: 'ok', likes: likesCount }
  })
}
