'use client';

import { useEffect, useRef } from 'react';
import { startValley } from '@/lib/valleyScene';

/** The valley illustration behind the sign-in card, softened by a frosted layer. */
export default function ValleyBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => startValley(ref.current!), []);
  return (
    <>
      <canvas ref={ref} className="auth-scene" aria-hidden="true" />
      <div className="auth-frost" aria-hidden="true" />
    </>
  );
}
