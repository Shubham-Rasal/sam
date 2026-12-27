import { Config } from "@remotion/cli/config";
Config.setBrowserExecutable(process.env.REMOTION_BROWSER ?? null);
Config.setCachingEnabled(false);
Config.setOverwriteOutput(true);
