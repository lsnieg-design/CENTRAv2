import React, { useCallback, useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Check, Sparkles } from 'lucide-react';

/** Recorrido contextual: sólo resalta destinos presentes en el DOM. */
export function ProductTour({ steps = [], activeTab, navigate, onClose, primaryColor = '#6d28d9' }) {
  const [index, setIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [targetMissing, setTargetMissing] = useState(false);
  const step = steps[index];
  const targetId = step?.target;

  const locateTarget = useCallback(() => {
    if (!targetId) return;
    const container = document.querySelector(`[data-tour="${targetId}"]`);
    const target = container?.querySelector('h1, h2, [role="heading"]') || container;
    if (!target) {
      setTargetRect(null);
      setTargetMissing(true);
      return;
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    const rect = target.getBoundingClientRect();
    const pad = 7;
    setTargetRect({ top: Math.max(8, rect.top - pad), left: Math.max(8, rect.left - pad), width: Math.min(window.innerWidth - 16, rect.width + pad * 2), height: Math.min(window.innerHeight - 16, rect.height + pad * 2) });
    setTargetMissing(false);
  }, [targetId]);

  useEffect(() => {
    if (!step) return;
    if (step.tab && step.tab !== activeTab) {
      navigate(step.tab);
      return;
    }
    const timer = window.setTimeout(locateTarget, 220);
    return () => window.clearTimeout(timer);
  // navigate se usa sólo al cambiar de sección; las dependencias evitan relocalizar por cada render del padre.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId, step?.tab, activeTab, locateTarget]);

  useEffect(() => {
    const onKeyDown = event => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') setIndex(value => Math.min(steps.length - 1, value + 1));
      if (event.key === 'ArrowLeft') setIndex(value => Math.max(0, value - 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, steps.length]);

  if (!step) return null;
  const next = () => index === steps.length - 1 ? onClose() : setIndex(value => value + 1);

  return (
    <div className="fixed inset-0 z-[9998]" role="dialog" aria-modal="true" aria-labelledby="product-tour-title">
      {targetRect && !targetMissing ? (
        <>
          <div className="absolute left-0 top-0 w-full bg-slate-950/65 backdrop-blur-[2px]" style={{ height: targetRect.top }} />
          <div className="absolute left-0 bg-slate-950/65 backdrop-blur-[2px]" style={{ top: targetRect.top, width: targetRect.left, height: targetRect.height }} />
          <div className="absolute right-0 bg-slate-950/65 backdrop-blur-[2px]" style={{ top: targetRect.top, left: targetRect.left + targetRect.width, height: targetRect.height, width: Math.max(0, window.innerWidth - targetRect.left - targetRect.width) }} />
          <div className="absolute bottom-0 left-0 w-full bg-slate-950/65 backdrop-blur-[2px]" style={{ top: targetRect.top + targetRect.height }} />
          <div aria-hidden="true" className="absolute rounded-2xl pointer-events-none transition-all duration-300" style={{ top: targetRect.top, left: targetRect.left, width: targetRect.width, height: targetRect.height, border: `2px solid ${primaryColor}`, boxShadow: `0 0 0 2px ${primaryColor}35`, zIndex: 1 }} />
        </>
      ) : <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-[2px]" />}
      <section className="absolute z-[2] bottom-4 left-1/2 -translate-x-1/2 w-[min(94vw,440px)] rounded-2xl bg-white shadow-2xl overflow-hidden sm:bottom-8">
        <div className="h-1.5 bg-slate-100"><div className="h-full transition-all" style={{ width: `${((index + 1) / steps.length) * 100}%`, background: primaryColor }} /></div>
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0" style={{ background: primaryColor }}><Sparkles size={17} /></span>
              <div className="min-w-0"><p className="text-[10px] uppercase tracking-wider font-black text-slate-400">Recorrido de CENTRA · {index + 1} de {steps.length}</p><h2 id="product-tour-title" className="text-base font-black text-slate-900 leading-tight">{step.title}</h2></div>
            </div>
            <button type="button" onClick={onClose} aria-label="Cerrar recorrido" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"><X size={18}/></button>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">{step.description}</p>
          {targetMissing && <p className="mt-2 text-[11px] text-amber-700 bg-amber-50 rounded-lg px-3 py-2">Esta parte no está visible en esta pantalla. Podés continuar con el recorrido.</p>}
          <div className="mt-5 flex items-center justify-between gap-2">
            <button type="button" onClick={onClose} className="text-xs font-bold text-slate-500 hover:text-slate-800 px-2 py-2">Salir del recorrido</button>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setIndex(value => Math.max(0, value - 1))} disabled={index === 0} className="p-2 rounded-xl border border-slate-200 text-slate-600 disabled:opacity-30" aria-label="Paso anterior"><ChevronLeft size={17}/></button>
              <button type="button" onClick={next} className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black text-white shadow-sm" style={{ background: primaryColor }}>{index === steps.length - 1 ? <><Check size={15}/> Finalizar</> : <>Siguiente <ChevronRight size={15}/></>}</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
