import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import pool from '../lib/db'
import redis from '../lib/redis'

export default async function usersRoutes(fastify: FastifyInstance) {
  // GET /v1/users/:username -> public profile
  fastify.get('/users/:username', async (request: FastifyRequest, reply: FastifyReply) => {
    const username = (request.params as any)?.username
    if (!username) return reply.status(400).send({ error: 'username required' })

    try {
      const res = await pool.query('SELECT id, username, created_at FROM users WHERE username = $1', [username])
      if (res.rowCount === 0) return reply.status(404).send({ error: 'user not found' })
      return res.rows[0]
    } catch (err) {
      fastify.log.error(err)
      return reply.status(500).send({ error: 'failed to fetch user' })
    }
  })

  // GET /v1/users/:username/posts -> user's posts with likes count
  fastify.get('/users/:username/posts', async (request: FastifyRequest, reply: FastifyReply) => {
    const username = (request.params as any)?.username
    if (!username) return reply.status(400).send({ error: 'username required' })

    try {
      const userRes = await pool.query('SELECT id FROM users WHERE username = $1', [username])
      if (userRes.rowCount === 0) return reply.status(404).send({ error: 'user not found' })
      const userId = userRes.rows[0].id

      const postsRes = await pool.query(
        'SELECT id, user_id, content, created_at FROM posts WHERE user_id = $1 ORDER BY created_at DESC',
        [userId]
      )

      const posts = postsRes.rows as any[]
      if (posts.length === 0) return { posts: [] }

      // Fetch likes counts from Redis; fallback to Postgres for misses
      try {
        const likeKeys = posts.map((p) => `post:${p.id}:likes_count`)
        const likeVals = await redis.mget(...likeKeys)
        const missingIds: string[] = []
        const counts: Record<string, number> = {}

        likeVals.forEach((v, i) => {
          const id = posts[i].id
          if (v === null) missingIds.push(id)
          else counts[id] = parseInt(v, 10) || 0
        })

        if (missingIds.length > 0) {
          const q = await pool.query(
            'SELECT post_id, COUNT(*)::int AS cnt FROM likes WHERE post_id = ANY($1) GROUP BY post_id',
            [missingIds]
          )
          const pipeline = redis.pipeline()
          for (const row of q.rows) {
            counts[row.post_id] = row.cnt
            pipeline.set(`post:${row.post_id}:likes_count`, String(row.cnt))
          }
          await pipeline.exec()
          for (const id of missingIds) {
            if (counts[id] === undefined) {
              counts[id] = 0
              await redis.set(`post:${id}:likes_count`, '0')
            }
          }
        }

        const postsWithLikes = posts.map((p) => ({ ...p, likes: counts[p.id] || 0 }))
        return { posts: postsWithLikes }
      } catch (err) {
        fastify.log.error(err)
        // fallback: return posts without likes
        return { posts }
      }
    } catch (err) {
      fastify.log.error(err)
      return reply.status(500).send({ error: 'failed to fetch posts' })
    }
  })
}
