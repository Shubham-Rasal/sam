import '@testing-library/jest-dom';

// DockView (and other layout libraries) use ResizeObserver which jsdom lacks.
if (typeof ResizeObserver === 'undefined') {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
