import { expect, test } from 'claude-code/testing'
import { fingerprintOf } from './server/devices'
import { p256ForTests, verifyP256 } from './vendor/p256'

const hex = (value: string): Uint8Array =>
  Uint8Array.from((value.match(/../g) ?? []).map(byte => parseInt(byte, 16)))
const text = (value: string): Uint8Array => new TextEncoder().encode(value)

// RFC 6979, appendix A.2.5: P-256 with SHA-256, the message "sample".
const RFC_KEY = hex(
  '04' +
    '60FED4BA255A9D31C961EB74C6356D68C049B8923B61FA6CE669622E60F29FB6' +
    '7903FE1008B8BC99A41AE9E95628BC64F2F1B20C2D7E9F5177A3C294D4462299',
)
const RFC_SIGNATURE = hex(
  'EFD48B2AACB6A8FD1140DD9CD45E81D69D2C877B56AAF991C34D0EA84EAF3716' +
    'F7CB1C942D657C41D436C7A1B6E29F65F3E900DBB9AFF4064DC4AB2F843ACDA8',
)

test('a published P-256 signature checks, and a changed message does not', () => {
  expect(verifyP256(RFC_SIGNATURE, text('sample'), RFC_KEY)).toBe(true)
  expect(verifyP256(RFC_SIGNATURE, text('samples'), RFC_KEY)).toBe(false)
})

test('a fingerprint is the first 80 bits of the SHA-256 that WebCrypto gives', async () => {
  for (let i = 0; i < 20; i += 1) {
    const publicKey = p256ForTests.publicKey(p256ForTests.keygen().secretKey)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', publicKey.slice()))
    const expected = [...digest.slice(0, 10)].map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
    expect(fingerprintOf(publicKey)).toMatch(/^([0-9A-F]{4}-){4}[0-9A-F]{4}$/)
    expect(fingerprintOf(publicKey).replaceAll('-', '')).toBe(expected)
  }
})

test('signatures with a high s, as WebCrypto makes them, are accepted', () => {
  const { secretKey } = p256ForTests.keygen()
  const publicKey = p256ForTests.publicKey(secretKey)
  const half = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551') / 2n
  let highS = 0

  for (let i = 0; i < 40; i += 1) {
    const message = text(`answer ${i}`)
    const signature = p256ForTests.sign(message, secretKey)
    const s = BigInt(`0x${[...signature.slice(32)].map(b => b.toString(16).padStart(2, '0')).join('')}`)
    highS += s > half ? 1 : 0
    expect(verifyP256(signature, message, publicKey)).toBe(true)
  }

  // Forty signatures with no high s among them would be about one in a trillion.
  expect(highS).toBeGreaterThan(0)
})

test('the wrong key, a damaged signature, or bytes of the wrong length are false, not thrown', () => {
  const one = p256ForTests.keygen()
  const other = p256ForTests.keygen()
  const message = text('{"action":"answer"}')
  const signature = p256ForTests.sign(message, one.secretKey)

  expect(verifyP256(signature, message, p256ForTests.publicKey(other.secretKey))).toBe(false)
  const damaged = signature.slice()
  damaged[10] = (damaged[10] ?? 0) ^ 1
  expect(verifyP256(damaged, message, p256ForTests.publicKey(one.secretKey))).toBe(false)
  expect(verifyP256(signature.slice(0, 63), message, p256ForTests.publicKey(one.secretKey))).toBe(false)
  expect(verifyP256(signature, message, new Uint8Array(65))).toBe(false)
  expect(verifyP256(new Uint8Array(0), message, new Uint8Array(0))).toBe(false)
})
