// A voice print travels as base64 of little-endian float32. DataView fixes the byte order,
// so the result does not depend on the platform.

export function decodePrint(base64: string): number[] {
  const binary = atob(base64);
  if (binary.length % 4 !== 0)
    throw new Error('A voice print must be a whole number of float32 values');
  const view = new DataView(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) view.setUint8(i, binary.charCodeAt(i));
  const values: number[] = [];
  for (let i = 0; i < binary.length; i += 4) values.push(view.getFloat32(i, true));
  return values;
}

export function encodePrint(print: readonly number[]): string {
  const view = new DataView(new ArrayBuffer(print.length * 4));
  print.forEach((value, i) => view.setFloat32(i * 4, value, true));
  let binary = '';
  for (let i = 0; i < view.byteLength; i++) binary += String.fromCharCode(view.getUint8(i));
  return btoa(binary);
}
