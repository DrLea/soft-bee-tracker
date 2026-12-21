import { useEffect, useState } from 'react';

export function useNow(isEnabled: boolean): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!isEnabled) {
      return;
    }

    setNow(new Date());
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [isEnabled]);

  return now;
}
