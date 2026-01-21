import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { Pool } from 'pg'
import pool from '../lib/db'
import redis from '../lib/redis'
import { v4 as uuidv4 } from 'uuid'

export default async function postsRoutes(fastify: FastifyInstance) {
  // Create post (requires JWT)
  fastify.post('/posts', async (request: FastifyRequest, reply: FastifyReply) => {
    // Verify JWT and get payload
    try {
      await request.jwtVerify()
    } catch (err) {
      return reply.status(401).send({ error: 'unauthorized' })
    }

    const body = request.body as any
    const content: string = body?.content

    if (!content || typeof content !== 'string' || content.length < 1 || content.length > 280) {
      return reply.status(400).send({ error: 'content must be 1-280 characters' })
    }

    // user id from token
    const user: any = (request as any).user || {}
    const userId = user.sub

    // get username for nicer client display
    let username: string | undefined
    try {
      const u = await pool.query('SELECT username FROM users WHERE id = $1', [userId])
      username = u.rows[0]?.username
    } catch (err) {
      fastify.log.error(err)
    }

    const id = uuidv4()
    const createdAt = new Date().toISOString()

    const postObj: any = {
      id,
      user_id: userId,
      username: username || userId,
      content,
      created_at: createdAt,
    }

    // Insert into Postgres
    try {
      await pool.query(
        'INSERT INTO posts (id, user_id, content, created_at) VALUES ($1, $2, $3, $4)',
        [id, userId, content, createdAt]
      )
    } catch (err) {
      fastify.log.error(err)
      return reply.status(500).send({ error: 'failed to create post' })
    }

    // Write to Redis: sorted set + full post JSON
    try {
      const score = Date.now()
      const key = `post:${id}`
      const pipeline = redis.pipeline()
      pipeline.zadd('global:feed', score.toString(), id)
      pipeline.set(key, JSON.stringify(postObj))
      await pipeline.exec()
    } catch (err) {
      fastify.log.error(err)
      // Not a fatal error for the API client; return success with warning
    }

    return { id }
  })

  // Get feed (latest 20)
  fastify.get('/feed', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const ids: string[] = await redis.zrevrange('global:feed', 0, 19)
      if (ids.length === 0) return { posts: [] }

      // fetch posts (from Redis cache; if missing, fallback to Postgres and cache)
      const keys = ids.map((id) => `post:${id}`)
      const results = await redis.mget(...keys)

      // build a map of id -> post (might be null for misses)
      const postMap: Record<string, any> = {}
      results.forEach((r, i) => {
        const id = ids[i]
        postMap[id] = r ? JSON.parse(r) : null
      })

      const missingIds = ids.filter((id) => !postMap[id])
      if (missingIds.length > 0) {
        const q = await pool.query(
          'SELECT p.id, p.user_id, p.content, p.created_at, u.username FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ANY($1)',
          [missingIds]
        )
        const pipeline = redis.pipeline()
        for (const row of q.rows) {
          const obj = { id: row.id, user_id: row.user_id, username: row.username, content: row.content, created_at: row.created_at }
          postMap[row.id] = obj
          pipeline.set(`post:${row.id}`, JSON.stringify(obj))
        }
        await pipeline.exec()
      }

      let posts = ids.map((id) => postMap[id]).filter(Boolean) as any[]

      // fetch likes counts for posts from Redis; fall back to Postgres for misses
      try {
        const likeKeys = posts.map((p) => `post:${p.id}:likes_count`)
        const likeVals = await redis.mget(...likeKeys)
        const missingCountIds: string[] = []
        const counts: Record<string, number> = {}

        likeVals.forEach((v, i) => {
          const id = posts[i].id
          if (v === null) missingCountIds.push(id)
          else counts[id] = parseInt(v, 10) || 0
        })

        if (missingCountIds.length > 0) {
          const q = await pool.query(
            'SELECT post_id, COUNT(*)::int AS cnt FROM likes WHERE post_id = ANY($1) GROUP BY post_id',
            [missingCountIds]
          )
          // write counts into Redis and into counts map
          const pipeline = redis.pipeline()
          for (const row of q.rows) {
            counts[row.post_id] = row.cnt
            pipeline.set(`post:${row.post_id}:likes_count`, String(row.cnt))
          }
          await pipeline.exec()
          // for any missing ids with no rows, set 0
          for (const id of missingCountIds) {
            if (counts[id] === undefined) {
              counts[id] = 0
              pipeline.set(`post:${id}:likes_count`, '0')
            }
          }
          await pipeline.exec()
        }

        // attach counts
        posts = posts.map((p) => ({ ...p, likes: counts[p.id] || 0 }))
      } catch (err) {
        fastify.log.error(err)
        // continue without counts
        posts = posts.map((p) => ({ ...p, likes: 0 }))
      }

      return { posts }
    } catch (err) {
      fastify.log.error(err)
      return reply.status(500).send({ error: 'failed to fetch feed' })
    }
  })

  // Get a single post + replies
  fastify.get('/posts/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const postId = (request.params as any)?.id
    if (!postId) return reply.status(400).send({ error: 'post id required' })

    try {
      // try Redis first
      const postRaw = await redis.get(`post:${postId}`)
      let post: any
      if (postRaw) {
        post = JSON.parse(postRaw)
      } else {
        const res = await pool.query('SELECT p.id, p.user_id, p.content, p.created_at, p.parent_id, u.username FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = $1', [postId])
        if (res.rowCount === 0) return reply.status(404).send({ error: 'post not found' })
        const row = res.rows[0]
        post = { id: row.id, user_id: row.user_id, username: row.username, content: row.content, created_at: row.created_at, parent_id: row.parent_id }
        // cache it
        await redis.set(`post:${postId}`, JSON.stringify(post))
      }

      // fetch replies list
      let replies: any[] = []
      const replyKey = `post:${postId}:replies`
      const list = await redis.lrange(replyKey, 0, -1)
      if (list && list.length > 0) {
        replies = list.map((r) => JSON.parse(r))
      } else {
        const r = await pool.query('SELECT id, user_id, content, created_at FROM posts WHERE parent_id = $1 ORDER BY created_at ASC', [postId])
        replies = r.rows
        // cache replies
        if (replies.length > 0) {
          const pipeline = redis.pipeline()
          for (const rp of replies) {
            pipeline.rpush(replyKey, JSON.stringify(rp))
          }
          await pipeline.exec()
        }
      }

      return { post, replies }
    } catch (err) {
      fastify.log.error(err)
      return reply.status(500).send({ error: 'failed to fetch post' })
    }
  })
}
