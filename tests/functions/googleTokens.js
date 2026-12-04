/**
 * Generates RSA keys and signs ID tokens shaped like Google's so the real
 * verification path (JWKS lookup, RS256 signature, claim checks) is tested
 * without contacting Google.
 */

const encoder = new TextEncoder()

function base64Url(input) {
  const bytes = typeof input === 'string' ? encoder.encode(input) : new Uint8Array(input)
  return Buffer.from(bytes).toString('base64url')
}

/**
 * Creates a signing key pair and a fetch stub serving its public JWKS.
 *
 * @param {string} [kid] The key id.
 * @returns {Promise<{sign: (claims: object, header?: object) => Promise<string>, fetchStub: Function, kid: string}>} Token tools.
 */
export async function createGoogleSigner(kid = 'test-key-1') {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )
  const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid, alg: 'RS256', use: 'sig' }

  const fetchStub = async (url) => {
    if (String(url) !== 'https://www.googleapis.com/oauth2/v3/certs') throw new Error(`Unexpected fetch ${url}`)
    return new Response(JSON.stringify({ keys: [jwk] }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' },
    })
  }

  async function sign(claims, header = {}) {
    const encodedHeader = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid, ...header }))
    const encodedClaims = base64Url(JSON.stringify(claims))
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(`${encodedHeader}.${encodedClaims}`))
    return `${encodedHeader}.${encodedClaims}.${base64Url(signature)}`
  }

  return { sign, fetchStub, kid }
}

/**
 * Builds valid Google ID-token claims for an email.
 *
 * @param {string} email The account email.
 * @param {string} clientId The OAuth client id (audience).
 * @param {object} [overrides] Claim overrides.
 * @returns {object} The claims.
 */
export function googleClaims(email, clientId, overrides = {}) {
  const now = Math.floor(Date.now() / 1000)
  return {
    iss: 'https://accounts.google.com',
    aud: clientId,
    sub: `google-${email}`,
    email,
    email_verified: true,
    name: 'Test Author',
    iat: now,
    exp: now + 3600,
    ...overrides,
  }
}
