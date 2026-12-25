#!/usr/bin/env node
import manifest from '../../package.json'
import { run } from './run'

const answer = run(process.argv.slice(2), manifest.version)
const stream = answer.exitCode === 0 ? process.stdout : process.stderr
stream.write(`${answer.text}\n`)
process.exitCode = answer.exitCode
