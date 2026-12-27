/** Where SAM's editor tools listen. Another port is only for running a second copy next to the first, as in tests. */
export const BRIDGE_PORT = Number(process.env.SAM_BRIDGE_PORT) || 7824;
