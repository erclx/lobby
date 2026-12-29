import { request } from 'node:http'
import type { AddressInfo, Server } from 'node:net'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createOpener } from './opener'

const KEY = 'made-up-key'

interface Answer {
  status: number | undefined
  body: string
}

describe('opening page', () => {
  let opener: Server

  beforeEach(async () => {
    opener = createOpener({ port: 9001, key: KEY })
    await new Promise<void>((done) => opener.listen(0, '127.0.0.1', done))
  })

  afterEach(() => new Promise((done) => opener.close(done)))

  function ask(host: string): Promise<Answer> {
    const { port } = opener.address() as AddressInfo
    return new Promise((resolve, reject) => {
      request({ port, host: '127.0.0.1', headers: { host } }, (response) => {
        let body = ''
        response.setEncoding('utf8')
        response.on('data', (part: string) => (body += part))
        response.on('end', () => resolve({ status: response.statusCode, body }))
      })
        .on('error', reject)
        .end()
    })
  }

  it.each(['localhost', '127.0.0.1'])(
    'forwards %s to VS Code with the key, on the name it was asked by',
    async (name) => {
      const answer = await ask(`${name}:8420`)

      expect(answer.status).toBe(200)
      expect(answer.body).toContain(`url=http://${name}:9001/?tkn=${KEY}`)
    },
  )

  it('asks VS Code for no Welcome page', async () => {
    const { body } = await ask('localhost:8420')

    const url = /url=([^"]+)"/.exec(body)?.[1]?.replaceAll('&amp;', '&') ?? ''
    expect(new URL(url).searchParams.get('payload')).toBe(
      '[["skipWelcome","true"]]',
    )
  })

  it.each([
    ['another website', 'evil.example:8420'],
    ['a website starting like localhost', 'localhost.evil.example'],
    ['a website ending like localhost', 'evil-localhost:8420'],
  ])('refuses %s and says nothing', async (_name, host) => {
    expect(await ask(host)).toEqual({ status: 403, body: '' })
  })
})
