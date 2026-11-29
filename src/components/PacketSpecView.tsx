import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import shrinkGraphicUrl from '../assets/images/intro_scene_shrink_1795947958247.jpg';
import lockGraphicUrl from '../assets/images/intro_scene_lock_1795947958381.jpg';
import hideGraphicUrl from '../assets/images/intro_scene_hide_1795947959780.jpg';
import extractGraphicUrl from '../assets/images/intro_scene_extract_1795947959383.jpg';

export function PacketSpecView() {
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const steps = [
    {
      number: '01',
      title: 'Automatic File Shrinking',
      description:
        'Documents, notes, and spreadsheets are automatically compressed before hiding—and oversized photos are gently resized—so they fit inside smaller photos.',
      imageUrl: shrinkGraphicUrl,
      imageAlt: 'Automatic file shrinking illustration',
      accentColor: 'text-amber-700',
    },
    {
      number: '02',
      title: 'Locked With Your Password',
      description:
        'Your file and its original filename are scrambled with your personal password. Without that exact password, nobody can open or read what is inside.',
      imageUrl: lockGraphicUrl,
      imageAlt: 'Password lockbox illustration',
      accentColor: 'text-sky-700',
    },
    {
      number: '03',
      title: 'Hidden Inside Normal Pixels',
      description:
        'Tiny, invisible adjustments to the photo colors store your locked file across the image. The picture still looks completely normal to the human eye.',
      imageUrl: hideGraphicUrl,
      imageAlt: 'Pixel color hiding illustration',
      accentColor: 'text-indigo-700',
    },
    {
      number: '04',
      title: 'Restored With Original Name',
      description:
        'When you unlock the image with your password, the hidden file is unpacked so you can preview it right away and save it with its original name.',
      imageUrl: extractGraphicUrl,
      imageAlt: 'Unlock and restore illustration',
      accentColor: 'text-emerald-700',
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
            className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
          >
            <div className="h-32 w-full bg-slate-900 overflow-hidden">
              {brokenImages[step.number] ? (
                <div className="flex h-full w-full items-center justify-center bg-slate-800 text-slate-300">
                  <ImageIcon className="h-6 w-6" />
                </div>
              ) : (
                <img
                  src={step.imageUrl}
                  alt={step.imageAlt}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setBrokenImages((prev) => ({ ...prev, [step.number]: true }))
                  }
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="p-5 space-y-2 flex-1">
              <div className={`font-mono text-xs font-semibold tabular-nums ${step.accentColor}`}>
                Step {step.number}
              </div>
              <h3 className="text-base font-semibold text-slate-900">{step.title}</h3>
              <p className="text-sm leading-relaxed text-slate-600">{step.description}</p>
            </div>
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
