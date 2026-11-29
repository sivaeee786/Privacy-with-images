export function PacketSpecView() {
  const outerPacketFields = [
    {
      offset: '0x00 .. 0x0F',
      size: '16 bytes',
      name: 'PBKDF2 Salt',
      detail: 'Cryptographically random salt generated per encode via SecureRandom.',
    },
    {
      offset: '0x10 .. 0x1B',
      size: '12 bytes',
      name: 'AES-GCM IV',
      detail: 'Random 96-bit initialization vector for AES/GCM/NoPadding.',
    },
    {
      offset: '0x1C .. 0x1F',
      size: '4 bytes',
      name: 'Ciphertext Length',
      detail: 'Big-endian 32-bit unsigned length of encrypted payload + 16-byte GCM tag.',
    },
    {
      offset: '0x20 .. N',
      size: 'Variable',
      name: 'Ciphertext + Tag',
      detail: 'AES-256-GCM encrypted inner frame followed by 128-bit authentication tag.',
    },
  ];

  const innerPlaintextFields = [
    {
      offset: '0x00 .. 0x03',
      size: '4 bytes',
      name: 'Magic Signature',
      detail: 'ASCII "STEG" (0x53 0x54 0x45 0x47) verified immediately after GCM decryption.',
    },
    {
      offset: '0x04 .. 0x05',
      size: '2 bytes',
      name: 'Filename Length',
      detail: 'Big-endian 16-bit length of UTF-8 encoded original filename.',
    },
    {
      offset: '0x06 .. L',
      size: 'Filename bytes',
      name: 'Original Filename',
      detail: 'UTF-8 original filename restored automatically on the Decode tab.',
    },
    {
      offset: 'L+1 .. L+4',
      size: '4 bytes',
      name: 'File Size',
      detail: 'Big-endian 32-bit raw input file byte length.',
    },
    {
      offset: 'L+5 .. End',
      size: 'File bytes',
      name: 'Raw File Payload',
      detail: 'Exact original bytes of any MIME type.',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
          Cryptographic Framing &amp; Pixel Bit Layout
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Both the native Android engine (StegoCrypto.kt + LsbSteganography.kt) and the live browser workbench produce identical binary packets.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h3 className="text-sm font-semibold text-slate-900">
              Outer Binary Packet (Embedded in RGB LSBs)
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Total overhead: 58 bytes + UTF-8 filename length
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Offset</th>
                  <th className="py-2.5 px-4 font-medium">Field</th>
                  <th className="py-2.5 px-4 font-medium text-right">Length</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {outerPacketFields.map((row) => (
                  <tr key={row.name} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {row.offset}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{row.name}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{row.detail}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 text-right tabular-nums whitespace-nowrap">
                      {row.size}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h3 className="text-sm font-semibold text-slate-900">
              Inner Plaintext Frame (Encrypted with AES-256-GCM)
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Key derived via PBKDF2WithHmacSHA256 at 100,000 iterations
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Offset</th>
                  <th className="py-2.5 px-4 font-medium">Field</th>
                  <th className="py-2.5 px-4 font-medium text-right">Length</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {innerPlaintextFields.map((row) => (
                  <tr key={row.name} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {row.offset}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{row.name}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{row.detail}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 text-right tabular-nums whitespace-nowrap">
                      {row.size}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Sequential 3-Bit RGB Channel Allocation per ARGB_8888 Pixel
            </h3>
            <p className="text-sm text-slate-600 mt-0.5">
              Decoded with <span className="font-mono text-xs text-slate-800">inPremultiplied = false</span> and written via lossless <span className="font-mono text-xs text-slate-800">Bitmap.CompressFormat.PNG</span> at quality 100.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-700 tabular-nums">
            Capacity = (width × height × 3) / 8 bytes
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="text-xs font-medium text-slate-500">Bits 31..24 · Alpha</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900">Untouched</div>
            <p className="mt-1 text-xs text-slate-600">
              Original transparency bits remain strictly preserved across every pixel.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Bits 23..16 · Red</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900">Bit 0 ← Packet[3n]</div>
            <p className="mt-1 text-xs text-slate-600">
              Bitwise <span className="font-mono">(r &amp; 0xFE) | bit</span> embeds first bit of triplet.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Bits 15..8 · Green</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900">Bit 0 ← Packet[3n+1]</div>
            <p className="mt-1 text-xs text-slate-600">
              Bitwise <span className="font-mono">(g &amp; 0xFE) | bit</span> embeds second bit of triplet.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs font-medium text-slate-500">Bits 7..0 · Blue</div>
            <div className="mt-1 font-mono text-sm font-semibold text-slate-900">Bit 0 ← Packet[3n+2]</div>
            <p className="mt-1 text-xs text-slate-600">
              Bitwise <span className="font-mono">(b &amp; 0xFE) | bit</span> embeds third bit of triplet.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
