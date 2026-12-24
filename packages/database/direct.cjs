// Neon transaction pooling cannot hold a session lock across multiple requests.
function directUrl(value) {
  const url = new URL(value)
  if (!url.hostname.endsWith('.neon.tech')) return value
  url.hostname = url.hostname.replace('-pooler.', '.')
  return url.href
}
module.exports = { directUrl }
