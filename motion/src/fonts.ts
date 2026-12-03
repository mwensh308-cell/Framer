import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';
import {theme} from './theme';

let loaded: Promise<unknown> | null = null;
// Remotion font loading API: blocks rendering until every weight is ready.
export const loadThemeFonts = () => {
  if (!loaded) {
    loaded = Promise.all(
      theme.font.files.map((f) =>
        loadFont({family: theme.font.family, url: staticFile(f.file), weight: f.weight, format: 'truetype'}),
      ),
    );
  }
  return loaded;
};
loadThemeFonts();
export const fontFamily = `'${theme.font.family}', sans-serif`;
