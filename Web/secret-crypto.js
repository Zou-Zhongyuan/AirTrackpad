const textEncoder = new TextEncoder();

const SECRET_KEY_PREFIX = 'airtrackpad-secret-v1:';
const SECRET_AAD = textEncoder.encode('airtrackpad-secret-v1');

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function rotr32(v, n) {
  return (v >>> n) | (v << (32 - n));
}

function rotl32(v, n) {
  return ((v << n) | (v >>> (32 - n))) >>> 0;
}

function readU32LE(bytes, offset) {
  return (
    (bytes[offset]) |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0;
}

function writeU32LE(out, offset, value) {
  out[offset] = value & 0xff;
  out[offset + 1] = (value >>> 8) & 0xff;
  out[offset + 2] = (value >>> 16) & 0xff;
  out[offset + 3] = (value >>> 24) & 0xff;
}

export function bytesToBase64(bytes) {
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += table[b0 >> 2];
    out += table[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += hasB1 ? table[((b1 & 0x0f) << 2) | (b2 >> 6)] : '=';
    out += hasB2 ? table[b2 & 0x3f] : '=';
  }
  return out;
}

export function hexToBytes(hex) {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length % 2 !== 0) {
    throw new Error('Invalid hex string length');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function sha256(inputBytes) {
  const msg = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
  const bitLen = msg.length * 8;
  const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg, 0);
  padded[msg.length] = 0x80;

  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, hiBits, false);
  dv.setUint32(paddedLen - 4, loBits, false);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
  const W = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      W[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr32(W[i - 15], 7) ^ rotr32(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr32(W[i - 2], 17) ^ rotr32(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) {
    outView.setUint32(i * 4, H[i], false);
  }
  return out;
}

function quarterRound(state, a, b, c, d) {
  state[a] = (state[a] + state[b]) >>> 0;
  state[d] = rotl32(state[d] ^ state[a], 16);
  state[c] = (state[c] + state[d]) >>> 0;
  state[b] = rotl32(state[b] ^ state[c], 12);
  state[a] = (state[a] + state[b]) >>> 0;
  state[d] = rotl32(state[d] ^ state[a], 8);
  state[c] = (state[c] + state[d]) >>> 0;
  state[b] = rotl32(state[b] ^ state[c], 7);
}

export function chacha20Block(key, counter, nonce) {
  if (key.length !== 32) throw new Error('Key must be 32 bytes');
  if (nonce.length !== 12) throw new Error('Nonce must be 12 bytes');

  const initial = new Uint32Array(16);
  initial[0] = 0x61707865;
  initial[1] = 0x3320646e;
  initial[2] = 0x79622d32;
  initial[3] = 0x6b206574;
  for (let i = 0; i < 8; i += 1) {
    initial[4 + i] = readU32LE(key, i * 4);
  }
  initial[12] = counter >>> 0;
  for (let i = 0; i < 3; i += 1) {
    initial[13 + i] = readU32LE(nonce, i * 4);
  }

  const working = new Uint32Array(initial);
  for (let round = 0; round < 10; round += 1) {
    quarterRound(working, 0, 4, 8, 12);
    quarterRound(working, 1, 5, 9, 13);
    quarterRound(working, 2, 6, 10, 14);
    quarterRound(working, 3, 7, 11, 15);
    quarterRound(working, 0, 5, 10, 15);
    quarterRound(working, 1, 6, 11, 12);
    quarterRound(working, 2, 7, 8, 13);
    quarterRound(working, 3, 4, 9, 14);
  }

  const block = new Uint8Array(64);
  for (let i = 0; i < 16; i += 1) {
    writeU32LE(block, i * 4, (working[i] + initial[i]) >>> 0);
  }
  return block;
}

export function chacha20Xor(key, counter, nonce, data) {
  const out = new Uint8Array(data.length);
  for (let offset = 0, blockIdx = 0; offset < data.length; offset += 64, blockIdx += 1) {
    const keystream = chacha20Block(key, (counter + blockIdx) >>> 0, nonce);
    const chunkLen = Math.min(64, data.length - offset);
    for (let i = 0; i < chunkLen; i += 1) {
      out[offset + i] = data[offset + i] ^ keystream[i];
    }
  }
  return out;
}

function bytesLEToBigInt(bytes) {
  let acc = 0n;
  for (let i = bytes.length - 1; i >= 0; i -= 1) {
    acc = (acc << 8n) | BigInt(bytes[i]);
  }
  return acc;
}

function bigIntTo16BytesLE(n) {
  const out = new Uint8Array(16);
  let cur = n;
  for (let i = 0; i < 16; i += 1) {
    out[i] = Number(cur & 0xffn);
    cur >>= 8n;
  }
  return out;
}

function writeU64LE(buf, offset, value) {
  let v = BigInt(value);
  for (let i = 0; i < 8; i += 1) {
    buf[offset + i] = Number(v & 0xffn);
    v >>= 8n;
  }
}

export function poly1305Mac(oneTimeKey, message) {
  if (oneTimeKey.length !== 32) {
    throw new Error('Poly1305 key must be 32 bytes');
  }
  const rBytes = new Uint8Array(oneTimeKey.subarray(0, 16));
  rBytes[3] &= 15;
  rBytes[7] &= 15;
  rBytes[11] &= 15;
  rBytes[15] &= 15;
  rBytes[4] &= 252;
  rBytes[8] &= 252;
  rBytes[12] &= 252;

  const r = bytesLEToBigInt(rBytes);
  const s = bytesLEToBigInt(oneTimeKey.subarray(16, 32));
  const prime = (1n << 130n) - 5n;

  let acc = 0n;
  for (let offset = 0; offset < message.length; offset += 16) {
    const chunk = message.subarray(offset, Math.min(offset + 16, message.length));
    const n = bytesLEToBigInt(chunk) | (1n << BigInt(chunk.length * 8));
    acc = ((acc + n) * r) % prime;
  }

  const mask128 = (1n << 128n) - 1n;
  return bigIntTo16BytesLE((acc + s) & mask128);
}

function pad16Len(len) {
  const rem = len % 16;
  return rem === 0 ? 0 : 16 - rem;
}

export function chacha20Poly1305Encrypt(key, nonce, plaintext, aad = new Uint8Array(0)) {
  const otk = chacha20Block(key, 0, nonce).subarray(0, 32);
  const ciphertext = chacha20Xor(key, 1, nonce, plaintext);

  const macLen =
    aad.length +
    pad16Len(aad.length) +
    ciphertext.length +
    pad16Len(ciphertext.length) +
    16;
  const macData = new Uint8Array(macLen);
  let cursor = 0;
  macData.set(aad, cursor);
  cursor += aad.length + pad16Len(aad.length);
  macData.set(ciphertext, cursor);
  cursor += ciphertext.length + pad16Len(ciphertext.length);
  writeU64LE(macData, cursor, aad.length);
  writeU64LE(macData, cursor + 8, ciphertext.length);

  const tag = poly1305Mac(otk, macData);
  return { ciphertext, tag };
}

export function deriveSecretKey(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing pairing token');
  }
  return sha256(textEncoder.encode(`${SECRET_KEY_PREFIX}${token}`));
}

export function encryptSecretPayload({ username = '', text, submit = true }, token, optionalNonce = null) {
  if (!text || typeof text !== 'string') {
    throw new Error('Password text cannot be empty');
  }
  const cleanUser = typeof username === 'string' ? username.trim() : '';
  const payloadObj = cleanUser
    ? { submit: Boolean(submit), text, username: cleanUser }
    : { submit: Boolean(submit), text };
  const plaintext = textEncoder.encode(JSON.stringify(payloadObj));

  let nonce;
  if (optionalNonce) {
    if (optionalNonce.length !== 12) {
      throw new Error('Nonce must be 12 bytes');
    }
    nonce = new Uint8Array(optionalNonce);
  } else {
    nonce = new Uint8Array(12);
    globalThis.crypto.getRandomValues(nonce);
  }

  const key = deriveSecretKey(token);
  const { ciphertext, tag } = chacha20Poly1305Encrypt(key, nonce, plaintext, SECRET_AAD);

  return {
    t: 'typeSecret',
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
    tag: bytesToBase64(tag)
  };
}
