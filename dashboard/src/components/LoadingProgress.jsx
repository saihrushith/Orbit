import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './loadingProgress.css';

export function LoadingBoard({ label = 'Loading workspace', onVisible }) {
  const [value, setValue] = useState(1);
  useLayoutEffect(() => { onVisible?.(); }, [onVisible]);
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => {
      const elapsed = performance.now() - start;
      const next = Math.min(95, 1 + Math.round(94 * (1 - Math.exp(-elapsed / 1400))));
      setValue(next);
      if (next === 95) clearInterval(timer);
    }, 90);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="orbit-loading">
      <div className="orbit-loading__info"><span>{label}</span><span aria-hidden="true">{value}%</span></div>
      <div className="orbit-loading__track" role="progressbar" aria-label={label} aria-valuetext="In progress">
        <div className="orbit-loading__fill" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

// Confirm completion only for a load the user actually saw.
function LoadingComplete({ visible }) {
  const [done, setDone] = useState(false);
  useLayoutEffect(() => {
    if (!visible.current) return;
    setDone(true);
    const timer = setTimeout(() => {
      visible.current = false;
      setDone(false);
    }, 400);
    return () => clearTimeout(timer);
  }, [visible]);
  return done && <div className="orbit-loading__done" role="status">Loaded <b>100%</b></div>;
}

export function LoadingProgress({ loading, failed = false, label, children }) {
  const visible = useRef(false);
  const markVisible = useCallback(() => { visible.current = true; }, []);
  if (loading && !failed) return <LoadingBoard label={label} onVisible={markVisible} />;
  return <>{children}{!failed && <LoadingComplete visible={visible} />}</>;
}

export function LoadingBoundary({ label, children }) {
  const visible = useRef(false);
  const markVisible = useCallback(() => { visible.current = true; }, []);
  return (
    <Suspense fallback={<LoadingBoard label={label} onVisible={markVisible} />}>
      {children}
      <LoadingComplete visible={visible} />
    </Suspense>
  );
}
