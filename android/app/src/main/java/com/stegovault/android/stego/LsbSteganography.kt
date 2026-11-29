package com.stegovault.android.stego

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import com.stegovault.android.crypto.StegoCrypto
import java.io.InputStream
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

class StegoEncodingException(message: String) : Exception(message)

object LsbSteganography {

    fun calculateCapacityBytes(width: Int, height: Int): Long {
        if (width <= 0 || height <= 0) return 0L
        return (width.toLong() * height.toLong() * 3L) / 8L
    }

    /**
     * Decodes a cover or stego image without alpha premultiplication so RGB channel LSBs
     * remain intact across load and save cycles.
     */
    fun decodeBitmapUnpremultiplied(inputStream: InputStream): Bitmap {
        val options = BitmapFactory.Options().apply {
            inPremultiplied = false
            inPreferredConfig = Bitmap.Config.ARGB_8888
            inMutable = true
        }
        val decoded = BitmapFactory.decodeStream(inputStream, null, options)
            ?: throw StegoEncodingException("Unable to decode the selected image.")

        if (decoded.config == Bitmap.Config.ARGB_8888 && decoded.isMutable) {
            return decoded
        }

        val mutableCopy = decoded.copy(Bitmap.Config.ARGB_8888, true)
        decoded.recycle()
        return mutableCopy ?: throw StegoEncodingException("Failed to allocate ARGB_8888 bitmap.")
    }

    /**
     * Embeds 3 bits per pixel sequentially into the LSB of Red, Green, and Blue channels only.
     * The Alpha channel is left completely untouched. Writes lossless PNG at quality 100.
     */
    fun embed(coverBitmap: Bitmap, packet: ByteArray, outputStream: OutputStream) {
        val width = coverBitmap.width
        val height = coverBitmap.height
        val capacityBytes = calculateCapacityBytes(width, height)

        if (packet.size.toLong() > capacityBytes) {
            throw StegoEncodingException(
                "Payload (${packet.size} bytes) exceeds cover image capacity ($capacityBytes bytes)."
            )
        }

        val pixelCount = width * height
        val pixels = IntArray(pixelCount)
        coverBitmap.getPixels(pixels, 0, width, 0, 0, width, height)

        val totalBits = packet.size * 8
        var bitCursor = 0
        var pixelIndex = 0

        while (bitCursor < totalBits && pixelIndex < pixelCount) {
            val pixel = pixels[pixelIndex]
            val alpha = pixel and 0xFF000000.toInt()
            var r = (pixel ushr 16) and 0xFF
            var g = (pixel ushr 8) and 0xFF
            var b = pixel and 0xFF

            if (bitCursor < totalBits) {
                val bit = getBit(packet, bitCursor++)
                r = (r and 0xFE) or bit
            }
            if (bitCursor < totalBits) {
                val bit = getBit(packet, bitCursor++)
                g = (g and 0xFE) or bit
            }
            if (bitCursor < totalBits) {
                val bit = getBit(packet, bitCursor++)
                b = (b and 0xFE) or bit
            }

            pixels[pixelIndex] = alpha or (r shl 16) or (g shl 8) or b
            pixelIndex++
        }

        val outputBitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        outputBitmap.isPremultiplied = false
        outputBitmap.setPixels(pixels, 0, width, 0, 0, width, height)

        val compressed = outputBitmap.compress(Bitmap.CompressFormat.PNG, 100, outputStream)
        outputBitmap.recycle()

        if (!compressed) {
            throw StegoEncodingException("Failed to write lossless PNG output.")
        }
    }

    /**
     * Extracts the encrypted binary packet from the LSBs of Red, Green, and Blue channels.
     */
    fun extract(stegoBitmap: Bitmap): ByteArray {
        val width = stegoBitmap.width
        val height = stegoBitmap.height
        val maxCapacityBytes = calculateCapacityBytes(width, height)

        if (maxCapacityBytes < StegoCrypto.HEADER_BYTES) {
            throw StegoEncodingException("Image is too small to contain a hidden payload.")
        }

        val pixelCount = width * height
        val pixels = IntArray(pixelCount)
        stegoBitmap.getPixels(pixels, 0, width, 0, 0, width, height)

        // First read the 32-byte header: [16-byte salt] + [12-byte IV] + [4-byte ciphertext length]
        val header = ByteArray(StegoCrypto.HEADER_BYTES)
        val headerBits = StegoCrypto.HEADER_BYTES * 8
        extractBits(pixels, startBit = 0, bitCount = headerBits, target = header)

        val ciphertextLength = ByteBuffer.wrap(header, StegoCrypto.SALT_BYTES + StegoCrypto.IV_BYTES, Int.SIZE_BYTES)
            .order(ByteOrder.BIG_ENDIAN)
            .int

        if (ciphertextLength <= 0 || StegoCrypto.HEADER_BYTES.toLong() + ciphertextLength.toLong() > maxCapacityBytes) {
            throw StegoEncodingException("No hidden file found in this image.")
        }

        val fullPacket = ByteArray(StegoCrypto.HEADER_BYTES + ciphertextLength)
        header.copyInto(fullPacket)

        extractBits(
            pixels = pixels,
            startBit = headerBits,
            bitCount = ciphertextLength * 8,
            target = fullPacket,
            targetByteOffset = StegoCrypto.HEADER_BYTES
        )

        return fullPacket
    }

    private fun getBit(data: ByteArray, bitIndex: Int): Int {
        val byteIndex = bitIndex ushr 3
        val bitInByte = 7 - (bitIndex and 7)
        return (data[byteIndex].toInt() ushr bitInByte) and 1
    }

    private fun extractBits(
        pixels: IntArray,
        startBit: Int,
        bitCount: Int,
        target: ByteArray,
        targetByteOffset: Int = 0
    ) {
        for (i in 0 until bitCount) {
            val globalBit = startBit + i
            val pixelIndex = globalBit / 3
            val channel = globalBit % 3
            val pixel = pixels[pixelIndex]

            val bit = when (channel) {
                0 -> (pixel ushr 16) and 1 // Red LSB
                1 -> (pixel ushr 8) and 1  // Green LSB
                else -> pixel and 1        // Blue LSB
            }

            if (bit == 1) {
                val byteIndex = targetByteOffset + (i ushr 3)
                val bitInByte = 7 - (i and 7)
                target[byteIndex] = (target[byteIndex].toInt() or (1 shl bitInByte)).toByte()
            }
        }
    }
}
