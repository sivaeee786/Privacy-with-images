package com.stegovault.android.crypto

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.SecureRandom
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

data class DecryptedFile(
    val filename: String,
    val data: ByteArray
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is DecryptedFile) return false
        return filename == other.filename && data.contentEquals(other.data)
    }

    override fun hashCode(): Int {
        var result = filename.hashCode()
        result = 31 * result + data.contentHashCode()
        return result
    }
}

class StegoCryptoException(message: String, cause: Throwable? = null) : Exception(message, cause)

object StegoCrypto {

    private const val PBKDF2_ALGORITHM = "PBKDF2WithHmacSHA256"
    private const val CIPHER_TRANSFORMATION = "AES/GCM/NoPadding"
    private const val PBKDF2_ITERATIONS = 100_000
    private const val AES_KEY_BITS = 256
    private const val GCM_TAG_BITS = 128
    private const val GCM_TAG_BYTES = GCM_TAG_BITS / 8

    const val SALT_BYTES = 16
    const val IV_BYTES = 12
    const val HEADER_BYTES = SALT_BYTES + IV_BYTES + Int.SIZE_BYTES // 32 bytes

    private val MAGIC = byteArrayOf(0x53, 0x54, 0x45, 0x47) // "STEG"
    private val secureRandom = SecureRandom()

    /**
     * Exact encrypted packet byte length for capacity pre-checks in the UI:
     * [16B salt] + [12B IV] + [4B ciphertextLen] +
     *   ciphertext([4B magic] + [2B filenameLen] + [UTF-8 filename] + [4B fileSize] + [raw bytes] + [16B GCM tag])
     */
    fun estimatePacketSizeBytes(filename: String, fileSizeBytes: Long): Long {
        val filenameBytes = filename.toByteArray(Charsets.UTF_8).size.toLong()
        val plaintextSize = MAGIC.size.toLong() +
            Short.SIZE_BYTES.toLong() +
            filenameBytes +
            Int.SIZE_BYTES.toLong() +
            fileSizeBytes
        val ciphertextSize = plaintextSize + GCM_TAG_BYTES.toLong()
        return HEADER_BYTES.toLong() + ciphertextSize
    }

    fun encrypt(filename: String, fileBytes: ByteArray, personalKey: String): ByteArray {
        require(personalKey.isNotEmpty()) { "Personal key must not be empty." }

        val cleanFilename = filename.ifBlank { "hidden_file" }
        val filenameBytes = cleanFilename.toByteArray(Charsets.UTF_8)
        if (filenameBytes.size > 0xFFFF) {
            throw StegoCryptoException("Filename exceeds maximum supported length (65535 UTF-8 bytes).")
        }

        // Pack plaintext: [4-byte magic "STEG"] + [2-byte filename length] + [UTF-8 filename] + [4-byte file size] + [raw file bytes]
        val plaintextSize = MAGIC.size + Short.SIZE_BYTES + filenameBytes.size + Int.SIZE_BYTES + fileBytes.size
        val plaintextBuffer = ByteBuffer.allocate(plaintextSize).order(ByteOrder.BIG_ENDIAN).apply {
            put(MAGIC)
            putShort(filenameBytes.size.toShort())
            put(filenameBytes)
            putInt(fileBytes.size)
            put(fileBytes)
        }
        val plaintext = plaintextBuffer.array()

        val salt = ByteArray(SALT_BYTES).also { secureRandom.nextBytes(it) }
        val iv = ByteArray(IV_BYTES).also { secureRandom.nextBytes(it) }

        val keyBytes = deriveAesKey(personalKey.toCharArray(), salt)
        val secretKey = SecretKeySpec(keyBytes, "AES")

        val ciphertext = try {
            val cipher = Cipher.getInstance(CIPHER_TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, secretKey, GCMParameterSpec(GCM_TAG_BITS, iv))
            cipher.doFinal(plaintext)
        } finally {
            keyBytes.fill(0)
            plaintext.fill(0)
        }

        // Prefix packet: [16-byte salt] + [12-byte IV] + [4-byte ciphertext length] + [ciphertext]
        return ByteBuffer.allocate(HEADER_BYTES + ciphertext.size)
            .order(ByteOrder.BIG_ENDIAN)
            .put(salt)
            .put(iv)
            .putInt(ciphertext.size)
            .put(ciphertext)
            .array()
    }

    fun decrypt(packet: ByteArray, personalKey: String): DecryptedFile {
        if (personalKey.isEmpty()) {
            throw StegoCryptoException("Please enter the personal key.")
        }
        if (packet.size < HEADER_BYTES + GCM_TAG_BYTES + MAGIC.size) {
            throw StegoCryptoException("No hidden file found in this image.")
        }

        val packetBuffer = ByteBuffer.wrap(packet).order(ByteOrder.BIG_ENDIAN)
        val salt = ByteArray(SALT_BYTES).also { packetBuffer.get(it) }
        val iv = ByteArray(IV_BYTES).also { packetBuffer.get(it) }
        val ciphertextLength = packetBuffer.int

        if (ciphertextLength <= GCM_TAG_BYTES || ciphertextLength > packetBuffer.remaining()) {
            throw StegoCryptoException("This image does not contain a valid hidden file.")
        }

        val ciphertext = ByteArray(ciphertextLength).also { packetBuffer.get(it) }
        val keyBytes = deriveAesKey(personalKey.toCharArray(), salt)
        val secretKey = SecretKeySpec(keyBytes, "AES")

        val plaintext = try {
            val cipher = Cipher.getInstance(CIPHER_TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, secretKey, GCMParameterSpec(GCM_TAG_BITS, iv))
            cipher.doFinal(ciphertext)
        } catch (e: AEADBadTagException) {
            throw StegoCryptoException(
                "Decryption failed: incorrect personal key or corrupted image data.",
                e
            )
        } catch (e: Exception) {
            throw StegoCryptoException("Failed to decrypt hidden payload: ${e.message}", e)
        } finally {
            keyBytes.fill(0)
        }

        return unpackPlaintext(plaintext)
    }

    private fun unpackPlaintext(plaintext: ByteArray): DecryptedFile {
        if (plaintext.size < MAGIC.size + Short.SIZE_BYTES + Int.SIZE_BYTES) {
            throw StegoCryptoException("Invalid hidden payload structure.")
        }

        val buffer = ByteBuffer.wrap(plaintext).order(ByteOrder.BIG_ENDIAN)
        val magic = ByteArray(MAGIC.size).also { buffer.get(it) }
        if (!magic.contentEquals(MAGIC)) {
            throw StegoCryptoException("No hidden file found: invalid magic signature.")
        }

        val filenameLength = buffer.short.toInt() and 0xFFFF
        if (filenameLength == 0 || filenameLength > buffer.remaining() - Int.SIZE_BYTES) {
            throw StegoCryptoException("Corrupted filename metadata in hidden payload.")
        }

        val filenameBytes = ByteArray(filenameLength).also { buffer.get(it) }
        val filename = String(filenameBytes, Charsets.UTF_8)

        val fileSize = buffer.int
        if (fileSize < 0 || fileSize != buffer.remaining()) {
            throw StegoCryptoException("Corrupted file length in hidden payload.")
        }

        val fileData = ByteArray(fileSize).also { buffer.get(it) }
        return DecryptedFile(filename = filename, data = fileData)
    }

    private fun deriveAesKey(passwordChars: CharArray, salt: ByteArray): ByteArray {
        val factory = SecretKeyFactory.getInstance(PBKDF2_ALGORITHM)
        val spec = PBEKeySpec(passwordChars, salt, PBKDF2_ITERATIONS, AES_KEY_BITS)
        return try {
            factory.generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
            passwordChars.fill('\u0000')
        }
    }
}
