package com.stegovault.android

import com.stegovault.android.crypto.StegoCrypto
import com.stegovault.android.crypto.StegoCryptoException
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class StegoCryptoTest {

    @Test
    fun encryptAndDecryptRoundTripRestoresFilenameAndBytes() {
        val originalName = "credentials_export.json"
        val originalData = "{\"token\":\"alpha-987654\"}".toByteArray(Charsets.UTF_8)
        val personalKey = "correct-horse-battery-staple"

        val packet = StegoCrypto.encrypt(originalName, originalData, personalKey)
        assertEquals(
            StegoCrypto.estimatePacketSizeBytes(originalName, originalData.size.toLong()),
            packet.size.toLong()
        )

        val decrypted = StegoCrypto.decrypt(packet, personalKey)
        assertEquals(originalName, decrypted.filename)
        assertArrayEquals(originalData, decrypted.data)
    }

    @Test
    fun decryptWithWrongKeyThrowsStegoCryptoException() {
        val packet = StegoCrypto.encrypt("secret.txt", "classified".toByteArray(), "key-one")
        assertThrows(StegoCryptoException::class.java) {
            StegoCrypto.decrypt(packet, "key-two")
        }
    }
}
