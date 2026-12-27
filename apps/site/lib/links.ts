export const SITE_URL = "https://sam.shubhamrasal.com";

/** Built by `pnpm --filter @sam/skills-mcp pack:site`. */
export const MCP_URL = `${SITE_URL}/sam-mcp.tgz`;

/** Mac and Linux: installs the tools and the speech model, then adds Sam to Claude Code and Codex (public/install.sh). */
export const INSTALL_COMMAND = `curl -fsSL ${SITE_URL}/install.sh | bash`;

/** Always the newest release; the file name must stay the same in every release. */
export const DMG_URL = "https://github.com/Shubham-Rasal/sam-releases/releases/latest/download/SAM-arm64.dmg";
export const RELEASES_URL = "https://github.com/Shubham-Rasal/sam-releases/releases";
