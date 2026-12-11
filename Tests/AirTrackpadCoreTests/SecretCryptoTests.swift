import CryptoKit
import Foundation
import Testing
@testable import AirTrackpadCore

@Suite("Secret Crypto and Keyboard Protocol")
struct SecretCryptoTests {
    @Test func secretCipherRoundTripAndErrorCases() throws {
        let token = "0123456789abcdef0123456789abcdef"
        let payload = SecretInputPayload(
            username: "alice@example.com",
            text: "P@ss!w0rd#2026🔐",
            submit: true
        )

        let sealed = try SecretCipher.encrypt(payload, token: token)
        let decrypted = try SecretCipher.decrypt(
            nonce: sealed.nonce,
            ciphertext: sealed.ciphertext,
            tag: sealed.tag,
            token: token
        )
        #expect(decrypted == payload)

        #expect(throws: SecretCipherError.decryptionFailed) {
            try SecretCipher.decrypt(
                nonce: sealed.nonce,
                ciphertext: sealed.ciphertext,
                tag: sealed.tag,
                token: "fedcba9876543210fedcba9876543210"
            )
        }

        // Tamper tag
        var badTag = Data(base64Encoded: sealed.tag)!
        badTag[0] ^= 0xFF
        #expect(throws: SecretCipherError.decryptionFailed) {
            try SecretCipher.decrypt(
                nonce: sealed.nonce,
                ciphertext: sealed.ciphertext,
                tag: badTag.base64EncodedString(),
                token: token
            )
        }

        // Invalid nonce length
        #expect(throws: SecretCipherError.invalidNonceLength) {
            try SecretCipher.decrypt(
                nonce: Data([1, 2, 3]).base64EncodedString(),
                ciphertext: sealed.ciphertext,
                tag: sealed.tag,
                token: token
            )
        }

        // Empty secret rejected
        #expect(throws: SecretCipherError.emptySecret) {
            try SecretCipher.encrypt(SecretInputPayload(text: ""), token: token)
        }
    }

    @Test func crossLanguageChaChaPolyVectorMatchesWebCrypto() throws {
        let token = "0123456789abcdef0123456789abcdef"
        let nonceBytes = Data([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b])
        let payload = SecretInputPayload(username: nil, text: "P@ss!w0rd#2026", submit: true)

        // Exact JSON string produced by JS JSON.stringify({ submit: true, text: "P@ss!w0rd#2026" })
        // and Swift JSONEncoder with .sortedKeys: {"submit":true,"text":"P@ss!w0rd#2026"}
        let sealed = try SecretCipher.encrypt(payload, token: token, nonceData: nonceBytes)
        #expect(sealed.nonce == "AAECAwQFBgcICQoL")

        let key = try SecretCipher.deriveKey(from: token)
        let exactJSJSON = Data(#"{"submit":true,"text":"P@ss!w0rd#2026"}"#.utf8)
        let directSealed = try ChaChaPoly.seal(
            exactJSJSON,
            using: key,
            nonce: try ChaChaPoly.Nonce(data: nonceBytes),
            authenticating: SecretCipher.aad
        )
        #expect(sealed.ciphertext == directSealed.ciphertext.base64EncodedString())
        #expect(sealed.tag == directSealed.tag.base64EncodedString())

        let decrypted = try SecretCipher.decrypt(
            nonce: sealed.nonce,
            ciphertext: sealed.ciphertext,
            tag: sealed.tag,
            token: token
        )
        #expect(decrypted == payload)
    }

    @Test func nonceReplayGuardEvictsAndRejectsDuplicates() {
        let guarder = NonceReplayGuard(capacity: 2)
        #expect(guarder.registerIfFresh("n1"))
        #expect(!guarder.registerIfFresh("n1"))
        #expect(guarder.registerIfFresh("n2"))
        #expect(guarder.registerIfFresh("n3")) // evicts n1
        #expect(guarder.registerIfFresh("n1"))
        #expect(!guarder.registerIfFresh("n3"))
    }

    @Test func protocolDecodingForKeyTypeTextAndTypeSecret() throws {
        let slashMsg = try IncomingMessage.decode(from: Data(#"{"t":"key","key":"slash"}"#.utf8))
        #expect(slashMsg == .key(.slash, modifiers: []))
        #expect(slashMsg.summaryLabel == "按键：/")

        let shiftEnterMsg = try IncomingMessage.decode(
            from: Data(#"{"t":"key","key":"enter","modifiers":["shift","shift"]}"#.utf8)
        )
        #expect(shiftEnterMsg == .key(.enter, modifiers: [.shift]))
        #expect(shiftEnterMsg.summaryLabel == "按键：⇧↵ 换行")

        let textMsg = try IncomingMessage.decode(
            from: Data(#"{"t":"typeText","text":"/plan 优化登录流程","submit":true}"#.utf8)
        )
        #expect(textMsg == .typeText(text: "/plan 优化登录流程", submit: true))
        #expect(textMsg.summaryLabel == "文本输入")

        let secretMsg = try IncomingMessage.decode(
            from: Data(#"{"t":"typeSecret","nonce":"AAECAwQFBgcICQoL","ciphertext":"AQID","tag":"BAUG"}"#.utf8)
        )
        #expect(secretMsg == .typeSecret(nonce: "AAECAwQFBgcICQoL", ciphertext: "AQID", tag: "BAUG"))
        #expect(secretMsg.summaryLabel == "安全密码输入")

        #expect(throws: ProtocolError.invalidValue("key")) {
            try IncomingMessage.decode(from: Data(#"{"t":"key","key":"unknown"}"#.utf8))
        }
        #expect(throws: ProtocolError.invalidValue("text")) {
            try IncomingMessage.decode(from: Data(#"{"t":"typeText","text":""}"#.utf8))
        }
        #expect(throws: ProtocolError.missingField("tag")) {
            try IncomingMessage.decode(from: Data(#"{"t":"typeSecret","nonce":"abc","ciphertext":"def"}"#.utf8))
        }

        let ackJSON = OutgoingMessage.secretAck(ok: true, message: nil).encodeJSON()
        #expect(ackJSON.contains(#""t":"secretAck""#))
        #expect(ackJSON.contains(#""ok":true"#))
    }
}
