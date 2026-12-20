// Used by the Remotion CLI (`npm run preview`, `npx remotion render`).
// scripts/render-reel.mjs uses the Node APIs and passes the same settings explicitly.
import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setCodec('h264');
Config.setPixelFormat('yuv420p');
Config.setCrf(18);
