import Fastify, { FastifyReply, FastifyRequest } from 'fastify'
import { logger, createDualStreamLogger } from './lib/logger'
import fastifyJwt from '@fastify/jwt'
import fastifyStatic from '@fastify/static'
import path from 'path'
import authRoutes from './api/auth'
import postsRoutes from './api/posts'
import likesRoutes from './api/likes'

const fastify = Fastify({ logger: false })

// serve public/ at root
fastify.register(fastifyStatic, {
  root: path.join(__dirname, '..', 'public'),
  prefix: '/',
})

// register JWT plugin
fastify.register(fastifyJwt, { secret: process.env.JWT_SECRET || 'dev-secret' })

import { metricHandler } from './metrics'

async function healthHandler(request: FastifyRequest, reply: FastifyReply) {
  const payload = { status: 'ok', timestamp: new Date() }
  logger.info({ route: '/health', status: payload.status }, 'health check')
  return payload
}

fastify.get('/health', healthHandler)
fastify.get('/v1/health', healthHandler)
fastify.get('/v1/metrics', metricHandler)

// auth routes
fastify.register(authRoutes, { prefix: '/auth' })

// posts routes
fastify.register(postsRoutes, { prefix: '/v1' })

// likes routes
fastify.register(likesRoutes, { prefix: '/v1' })

// replies routes
import repliesRoutes from './api/replies'
fastify.register(repliesRoutes, { prefix: '/v1' })

// users routes
import usersRoutes from './api/users'
fastify.register(usersRoutes, { prefix: '/v1' })

export const start = async (port = 3000) => {
  try {
    await fastify.listen({ port })
    // fastify.log is pino instance passed via createDualStreamLogger
    fastify.log.info({ port }, 'server started')
    logger.info({ port }, 'server started')
  } catch (err) {
    logger.error({ err }, 'failed to start server')
    process.exit(1)
  }
}

// only start server when run directly
if (require.main === module) {
  start()
}

export { fastify }
