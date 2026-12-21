import { useEffect, useState } from 'react';

import { loadFabVisible, saveFabVisible, subscribeFabVisible } from '../shared/fab-visibility';

interface FabVisibility {
  visible: boolean | null;
  setFabVisible: (visible: boolean) => void;
}

export function useFabVisible(): FabVisibility {
  const [visible, setVisible] = useState<boolean | null>(null);

  useEffect(() => {
    let isCurrent = true;

    void loadFabVisible().then((next) => {
      if (isCurrent) {
        setVisible(next);
      }
    });

    const unsubscribe = subscribeFabVisible((next) => {
      if (isCurrent) {
        setVisible(next);
      }
    });

    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, []);

  function setFabVisible(next: boolean) {
    const previous = visible;
    setVisible(next);

    void saveFabVisible(next).catch(() => {
      setVisible(previous);
    });
  }

  return { visible, setFabVisible };
}
