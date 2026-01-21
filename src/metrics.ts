import client from 'prom-client'

// Collect default metrics
client.collectDefaultMetrics({ prefix: 'vibe_' })

export const register = client.register

import { FastifyReply, FastifyRequest } from 'fastify'

export async function metricHandler(req: FastifyRequest, reply: FastifyReply) {
  reply.type(register.contentType)
  const metrics = await register.metrics()
  reply.send(metrics)
}
