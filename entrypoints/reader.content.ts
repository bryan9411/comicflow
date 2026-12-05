export default defineContentScript({
  registration: 'runtime',
  main() {
    console.info('[ComicFlow] reader injected')
  },
})
