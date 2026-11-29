export function PacketSpecView() {
  const steps = [
    {
      number: '01',
      title: 'Automatic File Shrinking',
      description:
        'Documents, notes, and spreadsheets are automatically compressed before hiding so they take up less space and fit inside smaller photos.',
    },
    {
      number: '02',
      title: 'Locked With Your Password',
      description:
        'Your file and its original filename are scrambled with your personal password. Without that exact password, nobody can open or read what is inside.',
    },
    {
      number: '03',
      title: 'Hidden Inside Normal Pixels',
      description:
        'Tiny, invisible adjustments to the photo colors store your locked file across the image. The picture still looks completely normal to the human eye.',
    },
    {
      number: '04',
      title: 'Restored With Original Name',
      description:
        'When you unlock the image with your password, the hidden file is unpacked and restored with its exact original file name and contents.',
    },
  ];

  const tips = [
    {
      title: 'Share as an original file, not as a regular photo',
      detail:
        'Apps like WhatsApp, Messenger, or Instagram automatically resize and compress regular photos, which erases hidden data. Always send the saved PNG as a "Document" or "File", or share via email/cloud drive.',
    },
    {
      title: 'Everything stays on your device',
      detail:
        'Your files, photos, and passwords are never uploaded to any server. All locking and unlocking happens locally right inside your browser.',
    },
    {
      title: 'Larger photos hold larger files',
      detail:
        'If a file is too large for a photo, pick a higher-resolution photo. Standard camera photos can easily hold several hundred kilobytes of hidden data.',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
          How StegoVault Works
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Keep private documents, notes, or files safely hidden inside everyday photos.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {steps.map((step) => (
          <section
            key={step.number}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5"
          >
            <div className="font-mono text-xs font-semibold text-[#0F4C5C] tabular-nums">
              Step {step.number}
            </div>
            <h3 className="text-base font-semibold text-slate-900">{step.title}</h3>
            <p className="text-sm leading-relaxed text-slate-600">{step.description}</p>
          </section>
        ))}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <h3 className="text-base font-semibold text-slate-900">Tips for Best Results</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {tips.map((tip) => (
            <div key={tip.title} className="space-y-1.5">
              <h4 className="text-sm font-semibold text-slate-900">{tip.title}</h4>
              <p className="text-xs leading-relaxed text-slate-600">{tip.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
