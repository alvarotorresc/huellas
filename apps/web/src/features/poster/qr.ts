import qrcode from 'qrcode-generator';

export interface Modules {
  /** Cells on each side. */
  size: number;
  /** One SVG path with every dark cell. */
  path: string;
}

export function qrModules(text: string): Modules {
  // Medium correction: a poster gets wet, torn and written on.
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();

  const size = code.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (code.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`;
    }
  }
  return { size, path };
}
