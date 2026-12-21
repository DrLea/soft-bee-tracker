'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';

import { LogoMark } from '@/assets/icons/logo-mark';
import { cn } from '@/lib/utils';

interface LiveTrackerFabButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  isTracking?: boolean;
}

export const LiveTrackerFabButton = forwardRef<HTMLButtonElement, LiveTrackerFabButtonProps>(function LiveTrackerFabButton(
  { isTracking = false, className, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type='button'
      data-live-fab=''
      data-tracking={isTracking ? 'true' : 'false'}
      className={cn(
        'bg-brand-black text-electric-green relative grid size-[52px] place-items-center rounded-[16px] shadow-[0_12px_32px_rgb(27_28_35_/_28%),0_0_0_2px_#1b1c23] transition-[transform,box-shadow] select-none',
        'hover:-translate-y-px active:translate-y-0 active:scale-[0.98]',
        'focus-visible:outline-electric-green focus-visible:outline-2 focus-visible:outline-offset-3',
        className
      )}
      {...props}
    >
      <LogoMark className='h-[21px] w-[18px]' aria-hidden />
      <svg
        className='live-fab-arrow text-brand-black absolute -right-1 -bottom-1 overflow-visible'
        width='24'
        height='24'
        viewBox='0 0 24 24'
        fill='none'
        xmlns='http://www.w3.org/2000/svg'
        aria-hidden
      >
        <circle cx='12' cy='12' r='10' fill='#c3ff00' />
        <circle className='live-fab-arrow-ring' cx='12' cy='12' r='11' fill='none' stroke='currentColor' strokeWidth='2' />
        {/* 80° spark: 24° white head + long white→black tail */}
        <g className='live-fab-arrow-spark'>
          <circle cx='12' cy='12' r='11' fill='none' stroke='#1b1c23' strokeWidth='2' strokeLinecap='butt' pathLength='360' strokeDasharray='80 280' />
          <circle cx='12' cy='12' r='11' fill='none' stroke='#4a4b52' strokeWidth='2' strokeLinecap='butt' pathLength='360' strokeDasharray='64 296' strokeDashoffset='-8' />
          <circle cx='12' cy='12' r='11' fill='none' stroke='#6e6f76' strokeWidth='2' strokeLinecap='butt' pathLength='360' strokeDasharray='52 308' strokeDashoffset='-16' />
          <circle cx='12' cy='12' r='11' fill='none' stroke='#9a9ba1' strokeWidth='2' strokeLinecap='butt' pathLength='360' strokeDasharray='40 320' strokeDashoffset='-28' />
          <circle cx='12' cy='12' r='11' fill='none' stroke='#d0d1d5' strokeWidth='2' strokeLinecap='butt' pathLength='360' strokeDasharray='32 328' strokeDashoffset='-40' />
          <circle cx='12' cy='12' r='11' fill='none' stroke='#ffffff' strokeWidth='2' strokeLinecap='round' pathLength='360' strokeDasharray='24 336' strokeDashoffset='-56' />
        </g>
        <path d='M9.4 7.4c0-.65.72-1.05 1.24-.7l5.7 3.85c.5.33.5 1.06 0 1.4l-5.7 3.85c-.52.35-1.24-.05-1.24-.7V7.4Z' fill='#1b1c23' />
      </svg>
    </button>
  );
});
