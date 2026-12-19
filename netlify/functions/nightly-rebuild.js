// Scheduled function (schedule set in netlify.toml): triggers a fresh deploy
// once a day so /stoic-groups picks up Status changes made in Notion.
//
// Setup (one time, in the Netlify UI):
//   1. Site configuration > Build & deploy > Build hooks > Add build hook
//      (name it "Nightly stoa directory", branch: master). Copy its URL.
//   2. Site configuration > Environment variables > add BUILD_HOOK_URL with
//      that URL.
// Without BUILD_HOOK_URL this function does nothing.
//
// The same hook URL can be bookmarked and opened with a POST (or pasted into
// a Notion button / automation) to rebuild on demand.

exports.handler = async function handler() {
  const hook = process.env.BUILD_HOOK_URL
  if (!hook) {
    console.log('nightly-rebuild: BUILD_HOOK_URL not set, skipping')
    return { statusCode: 200 }
  }
  const res = await fetch(`${hook}?trigger_title=${encodeURIComponent('Nightly stoa directory refresh')}`, {
    method: 'POST',
  })
  console.log(`nightly-rebuild: build hook answered ${res.status}`)
  return { statusCode: 200 }
}
