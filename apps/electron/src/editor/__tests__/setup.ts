import '@testing-library/jest-dom';

// DockView (and other layout libraries) use ResizeObserver which jsdom lacks.
if (typeof ResizeObserver === 'undefined') {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom has no canvas; components already handle a missing context.
if (typeof HTMLCanvasElement !== 'undefined') HTMLCanvasElement.prototype.getContext = () => null;
