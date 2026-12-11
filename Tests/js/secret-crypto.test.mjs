import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  bytesToBase64,
  hexToBytes,
  sha256,
  chacha20Poly1305Encrypt,
  encryptSecretPayload
} from '../../Web/secret-crypto.js';

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

test('RFC 8439 Section 2.8.2 ChaCha20-Poly1305 official AEAD test vector', () => {
  const key = hexToBytes(
    '808182838485868788898a8b8c8d8e8f' +
    '909192939495969798999a9b9c9d9e9f'
  );
  const nonce = hexToBytes('070000004041424344454647');
  const aad = hexToBytes('50515253c0c1c2c3c4c5c6c7');
  const plaintext = new TextEncoder().encode(
    "Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it."
  );

  const { ciphertext, tag } = chacha20Poly1305Encrypt(key, nonce, plaintext, aad);

  const expectedCiphertextHex =
    'd31a8d34648e60db7b86afbc53ef7ec2' +
    'a4aded51296e08fea9e2b5a736ee62d6' +
    '3dbea45e8ca9671282fafb69da92728b' +
    '1a71de0a9e060b2905d6a5b67ecd3b36' +
    '92ddbd7f2d778b8c9803aee328091b58' +
    'fab324e4fad675945585808b4831d7bc' +
    '3ff4def08e4b7a9de576d26586cec64b' +
    '6116';
  const expectedTagHex = '1ae10b594f09e26a7e902ecbd0600691';

  assert.equal(bytesToHex(ciphertext), expectedCiphertextHex);
  assert.equal(bytesToHex(tag), expectedTagHex);
});

test('encryptSecretPayload matches Node CryptoKit-compatible ChaCha20-Poly1305 and SHA-256 KDF', () => {
  const token = '0123456789abcdef0123456789abcdef';
  const nonce = hexToBytes('000102030405060708090a0b');

  // Verify sha256 matches Node crypto
  const kdfInput = new TextEncoder().encode(`airtrackpad-secret-v1:${token}`);
  const jsHash = sha256(kdfInput);
  const nodeHash = new Uint8Array(crypto.createHash('sha256').update(kdfInput).digest());
  assert.equal(bytesToHex(jsHash), bytesToHex(nodeHash));

  const envelope = encryptSecretPayload(
    { username: '', text: 'P@ss!w0rd#2026', submit: true },
    token,
    nonce
  );

  assert.equal(envelope.t, 'typeSecret');
  assert.equal(envelope.nonce, bytesToBase64(nonce));

  // Cross-check encryption directly against Node native chacha20-poly1305
  const cipher = crypto.createCipheriv('chacha20-poly1305', nodeHash, nonce, {
    authTagLength: 16
  });
  cipher.setAAD(Buffer.from('airtrackpad-secret-v1', 'utf8'));
  const expectedCt = Buffer.concat([
    cipher.update(Buffer.from('{"submit":true,"text":"P@ss!w0rd#2026"}', 'utf8')),
    cipher.final()
  ]);
  const expectedTag = cipher.getAuthTag();

  assert.equal(envelope.ciphertext, expectedCt.toString('base64'));
  assert.equal(envelope.tag, expectedTag.toString('base64'));
});
