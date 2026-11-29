package com.stegovault.android

import com.stegovault.android.crypto.StegoCrypto
import com.stegovault.android.crypto.StegoCryptoException
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class StegoCryptoTest {

    @Test
    fun encryptAndDecryptRoundTripCompressesTextAndRestoresBytes() {
        val originalName = "credentials_export.json"
        val originalData = "{\"token\":\"alpha-987654\",\"repeat\":\"hello_world_repeat_test\"}".repeat(10)
            .toByteArray(Charsets.UTF_8)
        val personalKey = "correct-horse-battery-staple"

        val prepared = StegoCrypto.compressIfSmaller(originalData)
        assertTrue(prepared.isCompressed)
        assertTrue(prepared.bytes.size < originalData.size)

        val packet = StegoCrypto.encryptPrepared(originalName, prepared, personalKey)
        assertEquals(
            StegoCrypto.estimatePacketSizeBytes(originalName, prepared.bytes.size.toLong()),
            packet.size.toLong()
        )

        val decrypted = StegoCrypto.decrypt(packet, personalKey)
        assertEquals(originalName, decrypted.filename)
        assertTrue(decrypted.wasCompressed)
        assertArrayEquals(originalData, decrypted.data)
    }

    @Test
    fun tinyOrIncompressibleInputStaysUncompressed() {
        val tinyData = "hi".toByteArray(Charsets.UTF_8)
        val prepared = StegoCrypto.compressIfSmaller(tinyData)
        assertFalse(prepared.isCompressed)
        assertArrayEquals(tinyData, prepared.bytes)

        val packet = StegoCrypto.encryptPrepared("tiny.txt", prepared, "key")
        val decrypted = StegoCrypto.decrypt(packet, "key")
        assertFalse(decrypted.wasCompressed)
        assertArrayEquals(tinyData, decrypted.data)
    }

    @Test
    fun decryptWithWrongKeyThrowsStegoCryptoException() {
        val packet = StegoCrypto.encrypt("secret.txt", "classified".toByteArray(), "key-one")
        assertThrows(StegoCryptoException::class.java) {
            StegoCrypto.decrypt(packet, "key-two")
        }
    }
}
