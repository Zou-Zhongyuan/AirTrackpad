import CryptoKit
import Foundation

public struct SecretInputPayload: Equatable, Sendable {
    public let username: String?
    public let text: String
    public let submit: Bool

    public init(username: String? = nil, text: String, submit: Bool = false) {
        let trimmedUser = username?.trimmingCharacters(in: .newlines)
        self.username = (trimmedUser?.isEmpty == false) ? trimmedUser : nil
        self.text = text
        self.submit = submit
    }
}

public enum SecretCipherError: Error, Equatable, Sendable {
    case invalidToken
    case invalidBase64
    case invalidNonceLength
    case invalidTagLength
    case decryptionFailed
    case invalidPayload
    case emptySecret
    case payloadTooLarge
    case replayedNonce
}

public enum SecretCipher {
    public static let aad = Data("airtrackpad-secret-v1".utf8)
    public static let keyDerivationPrefix = "airtrackpad-secret-v1:"
    public static let maxSecretLength = 512

    private struct WirePayload: Codable {
        let username: String?
        let text: String
        let submit: Bool?
    }

    public static func deriveKey(from token: String) throws -> SymmetricKey {
        guard !token.isEmpty else {
            throw SecretCipherError.invalidToken
        }
        let digest = SHA256.hash(data: Data((keyDerivationPrefix + token).utf8))
        return SymmetricKey(data: digest)
    }

    public static func encrypt(
        _ payload: SecretInputPayload,
        token: String,
        nonceData: Data? = nil
    ) throws -> (nonce: String, ciphertext: String, tag: String) {
        guard !payload.text.isEmpty else {
            throw SecretCipherError.emptySecret
        }
        guard payload.text.count <= maxSecretLength,
              (payload.username?.count ?? 0) <= maxSecretLength else {
            throw SecretCipherError.payloadTooLarge
        }

        let key = try deriveKey(from: token)
        let nonce: ChaChaPoly.Nonce
        if let nonceData {
            guard nonceData.count == 12 else {
                throw SecretCipherError.invalidNonceLength
            }
            nonce = try ChaChaPoly.Nonce(data: nonceData)
        } else {
            nonce = ChaChaPoly.Nonce()
        }

        let wire = WirePayload(
            username: payload.username,
            text: payload.text,
            submit: payload.submit
        )
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let plaintext = try encoder.encode(wire)

        let sealed = try ChaChaPoly.seal(plaintext, using: key, nonce: nonce, authenticating: aad)
        return (
            nonce: Data(sealed.nonce).base64EncodedString(),
            ciphertext: sealed.ciphertext.base64EncodedString(),
            tag: sealed.tag.base64EncodedString()
        )
    }

    public static func decrypt(
        nonce: String,
        ciphertext: String,
        tag: String,
        token: String
    ) throws -> SecretInputPayload {
        guard let nonceData = Data(base64Encoded: nonce),
              let ciphertextData = Data(base64Encoded: ciphertext),
              let tagData = Data(base64Encoded: tag) else {
            throw SecretCipherError.invalidBase64
        }

        guard nonceData.count == 12 else {
            throw SecretCipherError.invalidNonceLength
        }
        guard tagData.count == 16 else {
            throw SecretCipherError.invalidTagLength
        }

        let key = try deriveKey(from: token)
        let plaintext: Data
        do {
            let chaNonce = try ChaChaPoly.Nonce(data: nonceData)
            let sealedBox = try ChaChaPoly.SealedBox(
                nonce: chaNonce,
                ciphertext: ciphertextData,
                tag: tagData
            )
            plaintext = try ChaChaPoly.open(sealedBox, using: key, authenticating: aad)
        } catch {
            throw SecretCipherError.decryptionFailed
        }

        let wire: WirePayload
        do {
            wire = try JSONDecoder().decode(WirePayload.self, from: plaintext)
        } catch {
            throw SecretCipherError.invalidPayload
        }

        guard !wire.text.isEmpty else {
            throw SecretCipherError.emptySecret
        }
        guard wire.text.count <= maxSecretLength,
              (wire.username?.count ?? 0) <= maxSecretLength else {
            throw SecretCipherError.payloadTooLarge
        }

        return SecretInputPayload(
            username: wire.username,
            text: wire.text,
            submit: wire.submit ?? false
        )
    }
}

public final class NonceReplayGuard: @unchecked Sendable {
    private let lock = NSLock()
    private let capacity: Int
    private var seen: Set<String> = []
    private var order: [String] = []

    public init(capacity: Int = 2048) {
        self.capacity = max(1, capacity)
    }

    public func registerIfFresh(_ nonce: String) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        guard !seen.contains(nonce) else {
            return false
        }
        seen.insert(nonce)
        order.append(nonce)
        if order.count > capacity {
            let evicted = order.removeFirst()
            seen.remove(evicted)
        }
        return true
    }
}
