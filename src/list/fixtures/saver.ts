import { addProject } from '../projects'
import { createStore } from '../store'

// A program of its own, given as <folder> <name> <count>. It adds that many
// projects one save at a time, or with `crash` ends in the middle of a save.
const [folder = '', name = '', count = ''] = process.argv.slice(2)
const store = createStore(folder)

if (count === 'crash') await store.change(() => process.exit(0))

for (let n = 0; n < Number(count); n += 1) {
  await store.change((list) =>
    addProject(list, `/made-up/${name}-${n}`, `${name}-${n}`, (path) => path),
  )
}
