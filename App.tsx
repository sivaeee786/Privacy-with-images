import { useState } from 'react';
import { AndroidSourceView } from './components/AndroidSourceView';
import { PacketSpecView } from './components/PacketSpecView';
import { WorkbenchView } from './components/WorkbenchView';

type ActiveSection = 'workbench' | 'android' | 'spec';

export default function App() {
  const [section, setSection] = useState<ActiveSection>('workbench');

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8F9] text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setSection('workbench');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            StegoVault
          </a>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto">
            <button
              type="button"
              onClick={() => setSection('workbench')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                section === 'workbench'
                  ? 'text-slate-900 border-b-2 border-[#0F4C5C]'
                  : 'hover:text-slate-900'
              }`}
            >
              Hide &amp; Extract
            </button>
            <button
              type="button"
              onClick={() => setSection('spec')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                section === 'spec'
                  ? 'text-slate-900 border-b-2 border-[#0F4C5C]'
                  : 'hover:text-slate-900'
              }`}
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => setSection('android')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                section === 'android'
                  ? 'text-slate-900 border-b-2 border-[#0F4C5C]'
                  : 'hover:text-slate-900'
              }`}
            >
              Android Code
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">
        {section === 'android' && <AndroidSourceView />}
        {section === 'workbench' && <WorkbenchView />}
        {section === 'spec' && <PacketSpecView />}
      </main>
    </div>
  );
}
