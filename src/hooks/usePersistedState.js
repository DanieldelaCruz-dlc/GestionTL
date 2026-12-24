import { useState, useEffect, useRef } from 'react';

export function usePersistedState(key, defaultValue) {
  const readValue = (storageKey) => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved !== null) return JSON.parse(saved);
    } catch {
      // Ignorar errores de lectura o JSON inválido
    }
    return typeof defaultValue === 'function' ? defaultValue() : defaultValue;
  };

  const [state, setState] = useState(() => readValue(key));
  const prevKeyRef = useRef(key);

  useEffect(() => {
    if (prevKeyRef.current !== key) {
      prevKeyRef.current = key;
      setState(readValue(key));
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Ignorar errores de cuota
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state]);

  return [state, setState];
}
