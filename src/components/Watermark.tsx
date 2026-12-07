import React from 'react';

export const WATERMARK_TEXT = 'Created by bakwanstudio';

interface WatermarkProps {
  variant?: 'corner' | 'footer';
}

export const Watermark: React.FC<WatermarkProps> = ({ variant = 'corner' }) => {
  if (variant === 'footer') {
    return (
      <footer
        data-testid="app-watermark"
        className="py-3 px-4 text-center text-[11px] font-medium tracking-wide text-slate-400 select-none"
      >
        {WATERMARK_TEXT}
      </footer>
    );
  }

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="app-watermark"
        className="hidden sm:block fixed bottom-2.5 right-3 z-20 pointer-events-none select-none px-2.5 py-1 rounded-md bg-white/80 backdrop-blur-[2px] border border-slate-200/80 text-[11px] font-medium tracking-wide text-slate-500/80"
      >
        {WATERMARK_TEXT}
      </div>
      <footer className="sm:hidden py-3 px-4 text-center text-[11px] font-medium tracking-wide text-slate-400 border-t border-slate-200/70 bg-white/60 select-none">
        {WATERMARK_TEXT}
      </footer>
    </>
  );
};
