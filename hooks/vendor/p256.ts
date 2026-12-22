// ECDSA P-256 signature checking, for answers signed on a device and relayed
// by Eponine. A mod's runtime has no WebCrypto verify, so the curve is done in
// plain code: the audited noble libraries, vendored unchanged but for their
// imports, which name these folders instead of npm packages.
//
//   @noble/curves 2.5.1  noble-curves/  MIT (noble-curves/LICENSE)
//   @noble/hashes 2.5.1  noble-hashes/  MIT (noble-hashes/LICENSE)
//   npm tarball sha256: curves ae2b960f4409ee5d47ea4c3a6168204647f634e294f52f2e586917c31ce0cf72,
//                       hashes 18479df876992847d34781934b9a516afe86288718e34b7b320fbb02a01254ce
//
// Only the files ECDSA over P-256 needs are here. To update: unpack the same
// files from a newer release, make their `@noble/hashes/` imports relative
// again, and run the tests.

import { ecdsa, weierstrass } from './noble-curves/abstract/weierstrass.js'
import { sha256 } from './noble-hashes/sha2.js'

// NIST P-256 (secp256r1), as noble's own nist.js defines it.
const P256_CURVE = {
  p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  h: BigInt(1),
  a: BigInt('0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc'),
  b: BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
  Gx: BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),
  Gy: BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'),
}

// For key fingerprints too. The runtime has crypto.subtle.digest, but that ends
// at a moment of its own; this one is done when it returns.
export { sha256 }

const p256 = ecdsa(weierstrass(P256_CURVE), sha256)

/**
 * Whether `signature` (r||s, 64 bytes, as WebCrypto's sign() makes it) is
 * `publicKey`'s (raw, uncompressed, 65 bytes) over `message`, hashed with
 * SHA-256. WebCrypto doesn't normalise s, so a high s is accepted. Anything
 * malformed is false, never thrown.
 */
export const verifyP256 = (signature: Uint8Array, message: Uint8Array, publicKey: Uint8Array): boolean => {
  try {
    return p256.verify(signature, message, publicKey, { prehash: true, lowS: false, format: 'compact' })
  } catch {
    return false
  }
}

/** A key pair and signer, for tests that need real signatures. Not used by the mod. */
export const p256ForTests = {
  keygen: () => p256.keygen(),
  sign: (message: Uint8Array, secretKey: Uint8Array): Uint8Array =>
    p256.sign(message, secretKey, { prehash: true, lowS: false, format: 'compact' }),
  publicKey: (secretKey: Uint8Array): Uint8Array => p256.getPublicKey(secretKey, false),
}
