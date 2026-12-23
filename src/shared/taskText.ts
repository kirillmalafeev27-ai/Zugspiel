/** Как показать текст задания генератора: чистые функции, без DOM */

/**
 * Строки задания: переносы из задания сохраняются, а мини-диалог «— Реплика? — Ответ.» в одну
 * строку тоже делится — каждая реплика с новой строки.
 */
export function promptLines(text: string): string[] {
  return text
    .split('\n')
    .flatMap((line) => {
      const t = line.trim();
      const dash = /^([—–-])\s/.exec(t)?.[1];
      return dash ? t.split(new RegExp(`\\s+(?=${dash}\\s)`)) : [t];
    })
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Варианты-предложения встают столбиком во всю ширину: четыре фразы, которые отличаются одной
 * деталью, так легко сравнить. Короткие — сеткой два на два.
 */
export function isLongOptions(options: readonly string[]): boolean {
  return options.some((o) => {
    const words = o.trim().split(/\s+/).length;
    return words >= 4 || (words >= 3 && o.replace(/\u00ad/g, '').length > 24);
  });
}
