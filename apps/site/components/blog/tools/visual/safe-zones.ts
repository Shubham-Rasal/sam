/**
 * Approximate areas covered by each app's interface, in pixels on a 1080 x 1920 frame.
 * None of these is an official pixel map for organic posts: they are ad-spec guidance,
 * used as the best public estimate. Checked December 2026.
 */
export type Platform = "tiktok" | "reels" | "shorts";

export const SAFE_ZONES: Record<Platform, {
  name: string;
  top: number;
  bottom: number;
  left: number;
  right: number;
  basis: string;
  sources: { label: string; url: string }[];
}> = {
  tiktok: {
    name: "TikTok",
    top: 192,
    bottom: 538,
    left: 65,
    right: 151,
    basis: "A third-party reading of TikTok's in-feed ad template. TikTok publishes the template as a download, not as numbers.",
    sources: [
      { label: "AdManage safe zone figures", url: "https://admanage.ai/tiktok-safe-zone" },
      { label: "TikTok in-feed ad specs", url: "https://ads.tiktok.com/help/article/tiktok-auction-in-feed-ads?lang=en" },
    ],
  },
  reels: {
    name: "Reels",
    top: 269,
    bottom: 672,
    left: 65,
    right: 65,
    basis: "Meta's ad guidance for Instagram Reels: keep the top 14%, bottom 35% and 6% of each side free.",
    sources: [{ label: "Meta Ads Guide, Instagram Reels", url: "https://www.facebook.com/business/ads-guide/update/video/instagram-reels" }],
  },
  shorts: {
    name: "Shorts",
    top: 288,
    bottom: 672,
    left: 48,
    right: 192,
    basis: "A third-party reading of Google's vertical video ad overlay. Google shows it as an image.",
    sources: [
      { label: "AdKit reading of the overlay", url: "https://adkit.so/tools/safe-zones/youtube" },
      { label: "Google Ads video specs", url: "https://support.google.com/google-ads/answer/13547298?hl=en" },
    ],
  },
};
