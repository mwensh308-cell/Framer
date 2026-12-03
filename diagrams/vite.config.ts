import {defineConfig} from 'vite';
import motionCanvasPlugin from '@motion-canvas/vite-plugin';
// the plugin is CommonJS; under "type": "module" its default export arrives wrapped
const motionCanvas = ((motionCanvasPlugin as any).default ?? motionCanvasPlugin) as typeof motionCanvasPlugin;
export default defineConfig({
  plugins: [motionCanvas({project: ['./src/timeline.ts', './src/chain.ts', './src/relations.ts']})],
  server: {port: 9000, strictPort: false},
});
