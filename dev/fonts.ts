import '@fontsource/rubik/900.css';
import '@fontsource/rubik/cyrillic-900.css';
export const fontsReady = async (): Promise<void> => {
  await Promise.all([
    document.fonts.load('900 64px Rubik', 'Bahnhof'),
    document.fonts.load('900 64px Rubik', 'Паровоз'),
  ]);
};
