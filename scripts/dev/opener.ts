import { createServer, type Server } from 'node:http'

interface Target {
  /** Where VS Code's server listens. */
  port: number
  /** What that server asks for before it answers. */
  key: string
}

/** VS Code's page reads this from its address, and its server has no option for it. */
const NO_WELCOME = encodeURIComponent('[["skipWelcome","true"]]')

const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/i

/**
 * The page a link can point at, since it holds the key and the link does not.
 * A website can aim its own name at this machine and read the answer, so only
 * a request by a local name gets one.
 */
export function createOpener({ port, key }: Target): Server {
  return createServer((request, response) => {
    const name = LOCAL_HOST.exec(request.headers.host ?? '')?.[1]
    if (!name) {
      response.writeHead(403).end()
      return
    }
    response
      .writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        // The key changes every run, so a kept copy would open nothing
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "frame-ancestors 'none'",
      })
      .end(
        `<!doctype html><title>Lobby</title><meta http-equiv="refresh" content="0;url=http://${name}:${port}/?tkn=${key}&amp;payload=${NO_WELCOME}"><p>Opening Lobby.</p>`,
      )
  })
}
