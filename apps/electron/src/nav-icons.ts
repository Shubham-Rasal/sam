/**
 * Inline SVG strings for the main app navbar (used in renderer.ts).
 * 18px, stroke 2, currentColor for consistency with editor.
 */
const svg = (path: string, viewBox = '0 0 24 24') =>
  `<svg class="nav-icon" viewBox="${viewBox}" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

export const navIcons = {
  home: svg('<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>'),
};
