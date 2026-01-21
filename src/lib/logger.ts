import pino from 'pino'
import fs from 'fs'
import path from 'path'

const jsonPath = path.resolve(process.cwd(), 'server.log.json')
const mdPath = path.resolve(process.cwd(), 'server.log.md')

// pino writes structured JSON NDJSON to server.log.json
const dest = pino.destination({ dest: jsonPath, sync: false })
const base = pino({ level: process.env.LOG_LEVEL || 'info' }, dest)

export function createDualStreamLogger() {
  // Return the raw pino instance to be used by Fastify or other frameworks
  return base
}

async function appendMd(str: string) {
  try {
    await fs.promises.appendFile(mdPath, str)
  } catch (err) {
    // Best-effort; do not crash the app on logging failure
    // eslint-disable-next-line no-console
    console.error('failed to write md log', err)
  }
}

function toMarkdown(level: string, msg: string | undefined, obj: Record<string, any> | undefined) {
  const ts = new Date().toISOString()
  const service = process.env.SERVICE_NAME || 'timeline-api'
  let md = `### ${msg || level} (${ts})\n`
  md += `- Service: \`${service}\`\n`
  md += `- Level: \`${level}\`\n`
  if (obj && Object.keys(obj).length) {
    const safe = JSON.stringify(obj, null, 2)
    md += `- Data:\n\`\`\`json\n${safe}\n\`\`\`\n`
  }
  md += '\n'
  return md
}

export const logger = {
  info(obj?: Record<string, any>, msg?: string) {
    base.info(obj || {}, msg)
    const md = toMarkdown('info', msg, obj)
    void appendMd(md)
  },
  error(obj?: Record<string, any>, msg?: string) {
    base.error(obj || {}, msg)
    const md = toMarkdown('error', msg, obj)
    void appendMd(md)
  },
  warn(obj?: Record<string, any>, msg?: string) {
    base.warn(obj || {}, msg)
    const md = toMarkdown('warn', msg, obj)
    void appendMd(md)
  },
  debug(obj?: Record<string, any>, msg?: string) {
    base.debug(obj || {}, msg)
    const md = toMarkdown('debug', msg, obj)
    void appendMd(md)
  }
}
