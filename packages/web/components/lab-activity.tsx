'use client';

import { useEffect, useRef } from 'react';
import type { LabActivity } from '@/lib/labs';
import { drawLabActivity, labSceneSize } from './lab-activity-art';
import styles from './lab-activity.module.css';

const stages = [
  { label: 'Queued', description: 'Waiting for a worker or pod slot', empty: 'Queue empty' },
  { label: 'Pending', description: 'A worker is provisioning the lab pod', empty: 'No pods starting' },
  { label: 'Running', description: 'Lab pod ready to use', empty: 'No labs running' },
] as const;

export function LabActivityPanel({
  activity,
  loading,
}: {
  activity?: LabActivity;
  loading: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const queued = activity?.queue?.queuedLabs ?? null;
  const pending = activity?.queue?.pendingLabs ?? null;
  const running = activity?.running?.runningLabs ?? null;
  const observedAt = activity?.running?.observedAt;

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;

    const counts = [queued, pending, running];
    const canAnimate = (queued ?? 0) > 0 || pending !== null || (running ?? 0) > 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let frame: number | undefined;
    context.scale(2, 2);

    function paint(now: number) {
      if (!context) return;
      const animate = visible && canAnimate && !reducedMotion.matches;
      drawLabActivity(context, counts, now / 1000, animate);
      frame = animate ? requestAnimationFrame(paint) : undefined;
    }

    function repaint() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      paint(performance.now());
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting === true;
      repaint();
    });
    observer.observe(element);
    reducedMotion.addEventListener('change', repaint);
    repaint();

    return () => {
      observer.disconnect();
      reducedMotion.removeEventListener('change', repaint);
      if (frame !== undefined) cancelAnimationFrame(frame);
      context.resetTransform();
    };
  }, [queued, pending, running]);

  const counts = [queued, pending, running];

  return (
    <section
      aria-label="Lab activity"
      className="overflow-hidden rounded-xl border bg-card shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-4 sm:px-6">
        {observedAt && (
          <p className="text-xs text-muted-foreground">
            Running count updated{' '}
            <time dateTime={observedAt} title={new Date(observedAt).toLocaleString()}>
              {new Date(observedAt).toLocaleTimeString()}
            </time>
          </p>
        )}
      </div>
      <div className={styles.scene}>
        <canvas
          ref={canvas}
          width={labSceneSize.width * 2}
          height={labSceneSize.height * 2}
          aria-hidden="true"
          className="relative block h-auto w-full"
        />
      </div>
      <dl className="grid grid-cols-3 divide-x border-t bg-card">
        {stages.map(({ label, description, empty }, index) => {
          const count = counts[index] ?? null;
          const detail = count === null ? (loading ? 'Checking count…' : 'Count unavailable')
            : count === 0 ? empty : description;
          return (
            <div key={label} className="min-w-0 px-3 py-4 sm:px-5">
              <dt className="text-sm font-semibold text-foreground">{label}</dt>
              <dd className="mt-1">
                <span className="block font-mono text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">
                  {count === null ? (
                    <span aria-hidden="true">—</span>
                  ) : (
                    <span key={count} className={styles.count}>
                      {count}
                    </span>
                  )}
                </span>
                <span className="mt-1 block text-xs leading-snug text-muted-foreground">
                  {detail}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
