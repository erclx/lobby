import { listenAsWindow } from '../socket'

// A window of its own, given as <folder> <pid>. It is held up for a second once
// it hears a line, and prints whether anybody still waits for its answer.
const [folder = '', pid = ''] = process.argv.slice(2)
await listenAsWindow(
  folder,
  {
    async close(isAwaited) {
      console.log(`awaited: ${await isAwaited()}`)
    },
  },
  Number(pid),
)
process.stdin.once('data', () => {
  console.log('held up')
  // Printing can be late, so nothing is held up before it is out
  setImmediate(() => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000)
  })
})
console.log('listening')
