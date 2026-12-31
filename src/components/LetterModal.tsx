import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { LetterContent } from '../data/wishes';

interface LetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  content: LetterContent;
}

export function LetterModal({ isOpen, onClose, content }: LetterModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="letter-title"
    >
      {/* Translucent deep-obsidian backdrop */}
      <button
        type="button"
        aria-label="Đóng bức thư"
        onClick={onClose}
        className="animate-backdrop-fade absolute inset-0 bg-black/72 backdrop-blur-md cursor-default"
      />

      {/* Minimalist letter sheet */}
      <article className="animate-modal-reveal relative z-10 w-full max-w-[580px] max-h-[86dvh] flex flex-col bg-[#08080a]/92 border border-white/14 shadow-[0_32px_100px_rgba(0,0,0,0.85)]">
        {/* Top bar */}
        <div className="flex items-center justify-between px-7 sm:px-11 pt-7 sm:pt-9 pb-4">
          <p className="text-[12px] tracking-[0.16em] text-white/70 font-normal">
            {content.eyebrow}
          </p>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Đóng bức thư"
            className="flex h-10 w-10 items-center justify-center text-white/75 hover:text-white transition-colors duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/70 -mr-2 cursor-pointer"
          >
            <X className="h-4 w-4 stroke-[1.6]" />
          </button>
        </div>

        {/* Hairline divider */}
        <div className="mx-7 sm:mx-11 h-px bg-white/14" />

        {/* Scrollable letter body */}
        <div className="letter-scroll overflow-y-auto px-7 sm:px-11 py-8 sm:py-10">
          <h2
            id="letter-title"
            className="font-refined text-[24px] sm:text-[28px] font-medium tracking-[-0.01em] text-white leading-[1.3] mb-6"
          >
            {content.title}
          </h2>

          <p className="font-refined text-[17px] sm:text-[18px] font-medium text-white mb-5">
            {content.salutation}
          </p>

          <div className="space-y-5 text-[15px] sm:text-[16px] font-normal leading-[1.85] text-white/88 tracking-[0.01em]">
            {content.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>

          <div className="mt-9 pt-6 border-t border-white/14 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div>
              <p className="font-refined text-[17px] sm:text-[18px] font-medium text-white leading-snug">
                {content.closing}
              </p>
              <p className="mt-2 text-[14px] font-normal tracking-[0.03em] text-white/78">
                {content.signature}
              </p>
            </div>
            <p className="text-[12px] font-normal tracking-[0.14em] text-white/60 whitespace-nowrap shrink-0">
              {content.dateLabel}
            </p>
          </div>
        </div>
      </article>
    </div>
  );
}
