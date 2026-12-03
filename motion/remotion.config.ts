import {Config} from '@remotion/cli/config';
import fs from 'fs';
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setOverwriteOutput(true);
// Use a local headless Chrome when Remotion can't download its own (offline/locked-down machines).
// Override with REMOTION_BROWSER=/path/to/chrome-headless-shell.
const candidates = [process.env.REMOTION_BROWSER, '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'];
const found = candidates.find((p) => p && fs.existsSync(p));
if (found) Config.setBrowserExecutable(found);
