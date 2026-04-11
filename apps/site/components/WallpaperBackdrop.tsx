/** Shared full-viewport background for landing + about. */
export function WallpaperBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 z-0 min-h-full min-w-full" aria-hidden>
      <div
        className="absolute inset-0 min-h-[100dvh] w-full bg-[#080c14] bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url(/sam_wallpaper.png)" }}
      />
      <div className="absolute inset-0 bg-black/50" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_85%_70%_at_50%_38%,rgba(8,12,20,0.55)_0%,transparent_65%)]" />
      <div className="absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-[#080c14] via-[#080c14]/85 to-transparent" />
    </div>
  );
}
